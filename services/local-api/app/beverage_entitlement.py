"""Read the Control Center entitlement for the currently enrolled Beverage device."""
from dataclasses import dataclass, field
from datetime import datetime, timezone
import os
from urllib.parse import urlsplit

import httpx
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, ValidationError


PRODUCT = 'beverage-water-manufacturing'
VALID_STATES = frozenset({'TRIAL', 'ACTIVE', 'GRACE_PERIOD', 'COMPLIMENTARY'})
KNOWN_STATES = VALID_STATES | {'SUSPENDED', 'EXPIRED', 'CANCELLED'}


@dataclass(frozen=True)
class EnrolledDevice:
    workspace_id: str
    installation_id: str
    branch_id: str
    licensing_store: object = field(default=None, repr=False, compare=False)
    installation_key: str = field(default='', repr=False, compare=False)


class LicensingBinding(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True, hide_input_in_errors=True)

    workspaceId: str = Field(min_length=1, max_length=128)
    installationId: str = Field(min_length=1, max_length=36)
    localBranchId: str = Field(min_length=1, max_length=36)
    companyId: str = Field(min_length=1, max_length=128)
    branchId: str = Field(min_length=1, max_length=128)
    deviceId: str = Field(pattern=r'^[A-Za-z0-9-]{1,128}$')
    credential: str = Field(pattern=r'^[a-f0-9]{64}$', repr=False)


def configured_binding(device: EnrolledDevice):
    try:
        raw = os.getenv('YENKASA_BEVERAGE_LICENSE_BINDING', '')
        if not raw and device.licensing_store is not None:
            raw = device.licensing_store.get('beverage_license_binding') or ''
        binding = LicensingBinding.model_validate_json(raw)
        if (binding.workspaceId, binding.installationId, binding.localBranchId) != (
            device.workspace_id, device.installation_id, device.branch_id,
        ):
            raise ValueError('Unmatched enrollment')
        endpoint = urlsplit(os.getenv('YENKASA_CONTROL_CENTER_URL', '').rstrip('/'))
        if (endpoint.scheme != 'https' or not endpoint.hostname or endpoint.username or endpoint.password
                or endpoint.query or endpoint.fragment or endpoint.path not in ('', '/')):
            raise ValueError('Invalid Control Center URL')
        return binding, endpoint.geturl().rstrip('/')
    except (ValidationError, ValueError):
        raise HTTPException(503, 'Control Center licensing enrollment is unavailable') from None


async def read_beverage_entitlement(device: EnrolledDevice, *, transport=None):
    try:
        binding, endpoint = configured_binding(device)
    except HTTPException:
        if os.getenv('YENKASA_BEVERAGE_LICENSE_BINDING') or device.licensing_store is None or not device.installation_key:
            raise
        endpoint = os.getenv('YENKASA_CONTROL_CENTER_URL', '').rstrip('/')
        parsed = urlsplit(endpoint)
        if parsed.scheme != 'https' or not parsed.hostname or parsed.username or parsed.password or parsed.query or parsed.fragment or parsed.path:
            raise HTTPException(503, 'Control Center URL is unavailable') from None
        try:
            async with httpx.AsyncClient(timeout=10, follow_redirects=False, trust_env=False, transport=transport) as client:
                response = await client.post(endpoint + '/api/v1/licensing/exchange', headers={
                    'Authorization': 'Bearer ' + device.installation_key,
                    'X-Installation-Id': device.installation_id,
                })
                if response.status_code in (401, 403):
                    raise HTTPException(403, 'Control Center has not authorized this installation')
                response.raise_for_status()
                record = response.json()
                if record.get('productCode') != PRODUCT:
                    raise ValueError('Unmatched product')
                binding = LicensingBinding(workspaceId=device.workspace_id, installationId=device.installation_id,
                    localBranchId=device.branch_id, companyId=record['companyId'], branchId=record['branchId'],
                    deviceId=record['deviceId'], credential=record['credential'])
                device.licensing_store.set('beverage_license_binding', binding.model_dump_json())
        except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError, OSError):
            raise HTTPException(503, 'Control Center licensing exchange failed') from None
    try:
        async with httpx.AsyncClient(timeout=10, follow_redirects=False, trust_env=False, transport=transport) as client:
            response = await client.get(endpoint + '/api/v1/entitlements/' + PRODUCT, headers={
                'Authorization': 'Bearer ' + binding.credential, 'X-Device-Id': binding.deviceId,
                'Accept': 'application/json',
            })
            if response.status_code in (401, 403):
                raise HTTPException(403, 'Control Center did not authorize this installation')
            response.raise_for_status()
            record = response.json()
        if not isinstance(record, dict) or tuple(record.get(key) for key in (
            'productCode', 'deviceId', 'companyId', 'branchId',
        )) != (PRODUCT, binding.deviceId, binding.companyId, binding.branchId):
            raise ValueError('Unmatched entitlement')
        status, expires_at, plan = record.get('status'), record.get('expiresAt'), record.get('planCode')
        if type(record.get('valid')) is not bool or not isinstance(status, str) or status not in KNOWN_STATES:
            raise ValueError('Invalid entitlement state')
        if not isinstance(plan, str) or not plan.strip() or len(plan) > 80:
            raise ValueError('Invalid plan code')
        expiry = datetime.fromisoformat(expires_at) if isinstance(expires_at, str) else None
        if expires_at is not None and (expiry is None or expiry.utcoffset() is None):
            raise ValueError('Invalid expiry')
        valid = record['valid'] and status in VALID_STATES and expiry is not None and expiry > datetime.now(timezone.utc)
        return {'valid': valid, 'status': status, 'expiresAt': expires_at, 'planCode': plan}
    except (httpx.HTTPError, ValueError):
        raise HTTPException(503, 'Beverage entitlement could not be verified') from None
