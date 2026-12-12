import base64
import binascii
import json
import os
from uuid import UUID
from typing import Literal, Optional
from urllib.parse import urlsplit

import httpx
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from app.beverage_entitlement import read_beverage_entitlement


MAX_EVIDENCE_BYTES = 5 * 1024 * 1024
EVIDENCE_SIGNATURES = {
    'image/jpeg': b'\xff\xd8\xff',
    'image/png': b'\x89PNG\r\n\x1a\n',
    'application/pdf': b'%PDF-',
}


class BillingPayload(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True, str_strip_whitespace=True)


class QuotePayload(BillingPayload):
    plan: Literal['Starter', 'Pro', 'Business']
    months: Literal[1, 3, 6, 12]
    method: Literal['bank_transfer', 'mobile_money']


class DonationQuotePayload(BillingPayload):
    donorName: str = Field(min_length=1, max_length=120)
    amountPesewas: int = Field(gt=0, le=9_007_199_254_740_991)
    method: Literal['bank_transfer', 'mobile_money']
    message: Optional[str] = Field(default=None, max_length=500)


class EvidenceFile(BillingPayload):
    type: Literal['image/jpeg', 'image/png', 'application/pdf']
    content: str


class EvidencePayload(BillingPayload):
    reference: str = Field(min_length=1, max_length=120)
    transactionReference: str = Field(min_length=1, max_length=120)
    senderPhone: Optional[str] = Field(default=None, max_length=22)
    evidence: EvidenceFile


async def read_payload(request: Request, schema: type[BillingPayload], limit: int):
    raw = bytearray()
    async for chunk in request.stream():
        if len(raw) + len(chunk) > limit:
            raise HTTPException(413, 'Payment request is too large')
        raw.extend(chunk)
    try:
        return schema.model_validate_json(raw)
    except ValidationError:
        raise HTTPException(422, 'Check the payment details and attachment') from None


async def forward_billing(operation: str, payload: Optional[BillingPayload] = None, *, industry: str = 'school-management'):
    if industry not in {'school-management', 'beverage-water-manufacturing'}:
        raise HTTPException(503, 'Unsupported billing industry')
    base_url = os.getenv('YENKASA_BILLING_URL', '').rstrip('/')
    token = os.getenv('YENKASA_BILLING_ORGANIZATION_TOKEN', '')
    endpoint = urlsplit(base_url)
    if (
        not token or endpoint.scheme != 'https' or not endpoint.hostname
        or endpoint.username or endpoint.password or endpoint.query or endpoint.fragment
    ):
        raise HTTPException(503, 'Subscription billing is unavailable. Try again when billing is connected.')
    try:
        async with httpx.AsyncClient(timeout=20, follow_redirects=False) as client:
            response = await client.request(
                'POST' if payload else 'GET',
                f'{base_url}/api/v1/billing/{industry}/{operation}',
                headers={'Authorization': f'Bearer {token}', 'Accept': 'application/json'},
                json=payload.model_dump(exclude_none=True) if payload else None,
            )
        if response.status_code == 404 and operation.startswith('donations/'):
            raise HTTPException(404, 'Donation record not found')
        if response.status_code == 409:
            raise HTTPException(409, 'This payment reference or transaction is already in use.')
        if response.status_code in {400, 413, 415, 422}:
            raise HTTPException(422, 'The billing service rejected the payment details or attachment.')
        response.raise_for_status()
        return response.json()
    except (httpx.HTTPError, json.JSONDecodeError):
        raise HTTPException(503, 'Could not reach Yenkasa billing. Check your connection and try again.') from None


def validate_evidence(evidence: EvidenceFile):
    try:
        content = base64.b64decode(evidence.content, validate=True)
    except (ValueError, binascii.Error):
        raise HTTPException(422, 'Payment evidence could not be decoded') from None
    if len(content) > MAX_EVIDENCE_BYTES:
        raise HTTPException(413, 'Payment evidence must be at most 5 MB')
    if not content.startswith(EVIDENCE_SIGNATURES[evidence.type]):
        raise HTTPException(415, 'Payment evidence does not match its declared file type')


def school_billing_router(require_owner):
    router = APIRouter(prefix='/api/school/subscription')

    @router.get('/history')
    async def billing_history(request: Request):
        require_owner(request)
        return await forward_billing('history')

    @router.post('/quote')
    async def billing_quote(request: Request):
        require_owner(request)
        payload = await read_payload(request, QuotePayload, 4096)
        return await forward_billing('quote', payload)

    @router.post('/evidence')
    async def billing_evidence(request: Request):
        require_owner(request)
        payload = await read_payload(request, EvidencePayload, 4 * ((MAX_EVIDENCE_BYTES + 2) // 3) + 4096)
        validate_evidence(payload.evidence)
        return await forward_billing('evidence', payload)

    @router.get('/donations/settings')
    async def donation_settings(request: Request):
        require_owner(request)
        return await forward_billing('donations/settings')

    @router.get('/donations/history')
    async def donation_history(request: Request):
        require_owner(request)
        return await forward_billing('donations/history')

    @router.post('/donations/quote')
    async def donation_quote(request: Request):
        require_owner(request)
        payload = await read_payload(request, DonationQuotePayload, 8192)
        return await forward_billing('donations/quote', payload)

    @router.post('/donations/evidence')
    async def donation_evidence(request: Request):
        require_owner(request)
        payload = await read_payload(request, EvidencePayload, 4 * ((MAX_EVIDENCE_BYTES + 2) // 3) + 4096)
        validate_evidence(payload.evidence)
        return await forward_billing('donations/evidence', payload)

    @router.get('/donations/receipts/{reference}')
    async def donation_receipt(request: Request, reference: str):
        require_owner(request)
        try:
            if not reference.startswith('YK-DON-'):
                raise ValueError()
            donation_uuid = UUID(reference.removeprefix('YK-DON-'))
        except ValueError:
            raise HTTPException(404, 'Donation receipt not found') from None
        return await forward_billing(f'donations/receipts/YK-DON-{donation_uuid}')

    return router


class BeverageQuotePayload(BillingPayload):
    plan: str = Field(min_length=1, max_length=80)
    months: Literal[1, 3, 6, 12]
    method: Literal['bank_transfer', 'mobile_money']


async def beverage_catalog():
    endpoint = urlsplit(os.getenv('YENKASA_CONTROL_CENTER_URL', 'https://yenkasa-license-server.enkasa-ontrol-enter.workers.dev').rstrip('/'))
    if endpoint.scheme != 'https' or not endpoint.hostname or endpoint.username or endpoint.password or endpoint.query or endpoint.fragment:
        raise HTTPException(503, 'Control Center configuration invalid')
    try:
        async with httpx.AsyncClient(timeout=20, follow_redirects=False, trust_env=False) as client:
            response = await client.get(endpoint.geturl() + '/api/v1/plans')
            response.raise_for_status()
            result = response.json()
        if not isinstance(result, dict) or not isinstance(result.get('plans'), list):
            raise ValueError('Invalid plans response')
        return result
    except (httpx.HTTPError, ValueError):
        raise HTTPException(503, 'Control Center plans unavailable') from None


def beverage_billing_router(require_owner, require_entitlement_device=None):
    router = APIRouter(prefix='/internal/industry/subscription')

    @router.get('/history')
    async def history(request: Request):
        require_owner(request)
        raise HTTPException(503, 'Control Center payment history is not available yet')

    @router.get('/plans')
    async def plans(request: Request):
        require_owner(request)
        return await beverage_catalog()

    @router.get('/entitlement')
    async def entitlement(request: Request):
        device = (require_entitlement_device or require_owner)(request)
        return {**await read_beverage_entitlement(device), 'branchId': device.branch_id}

    @router.post('/quote')
    async def quote(request: Request):
        require_owner(request)
        payload = await read_payload(request, BeverageQuotePayload, 4096)
        raise HTTPException(503, 'Control Center payment quotations are not available yet')

    @router.post('/evidence')
    async def evidence(request: Request):
        require_owner(request)
        payload = await read_payload(request, EvidencePayload, 4 * ((MAX_EVIDENCE_BYTES + 2) // 3) + 4096)
        validate_evidence(payload.evidence)
        raise HTTPException(503, 'Control Center payment evidence is not available yet')

    return router
