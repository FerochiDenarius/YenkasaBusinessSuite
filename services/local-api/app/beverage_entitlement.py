"""Read the Control Center entitlement for the currently enrolled Beverage device."""
import asyncio
from dataclasses import dataclass, field
from datetime import datetime, timezone
import json
import os
import sqlite3
from urllib.parse import urlsplit

import httpx
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field, ValidationError


PRODUCT = 'beverage-water-manufacturing'
PRODUCTION = 'https://yenkasa-license-server.enkasa-ontrol-enter.workers.dev'
STAGING = 'https://yenkasa-license-server-staging.enkasa-ontrol-enter.workers.dev'
_exchange_locks = tuple(asyncio.Lock() for _ in range(32))
VALID_STATES = frozenset({'TRIAL', 'ACTIVE', 'GRACE_PERIOD', 'COMPLIMENTARY'})
KNOWN_STATES = VALID_STATES | {'SUSPENDED', 'EXPIRED', 'CANCELLED'}


@dataclass(frozen=True)
class EnrolledDevice:
    workspace_id: str
    installation_id: str
    branch_id: str
    licensing_store: object = field(default=None, repr=False, compare=False)
    installation_key: str = field(default='', repr=False, compare=False)
    source_company_id: str = ''
    source_branch_id: str | None = None


class LicensingBinding(BaseModel):
    model_config = ConfigDict(extra='forbid', strict=True, hide_input_in_errors=True)

    workspaceId: str = Field(min_length=1, max_length=128)
    installationId: str = Field(min_length=1, max_length=36)
    localBranchId: str = Field(min_length=1, max_length=36)
    companyId: str = Field(min_length=1, max_length=128)
    branchId: str | None = Field(min_length=1, max_length=128)
    deviceId: str = Field(pattern=r'^[A-Za-z0-9-]{1,128}$')
    credential: str = Field(pattern=r'^[a-f0-9]{64}$', repr=False)


def control_center_url():
    default = STAGING if os.getenv('APP_ENV') == 'development' else PRODUCTION
    try:
        endpoint = urlsplit(os.getenv('YENKASA_CONTROL_CENTER_URL', default).strip())
        if (endpoint.scheme != 'https' or not endpoint.hostname or endpoint.username or endpoint.password
                or endpoint.query or endpoint.fragment or endpoint.path not in ('', '/')):
            raise ValueError('Invalid Control Center URL')
        return endpoint.geturl().rstrip('/')
    except ValueError:
        raise HTTPException(503, 'Control Center licensing configuration is invalid.') from None


def _binding(raw: str, device: EnrolledDevice, scope_branch: str):
    binding = LicensingBinding.model_validate_json(raw)
    if (binding.workspaceId, binding.installationId, binding.localBranchId) != (
        device.workspace_id, device.installation_id, scope_branch,
    ):
        raise ValueError('Unmatched enrollment')
    return binding


def _remote_error(response: httpx.Response):
    if response.status_code in (401, 403):
        raise HTTPException(403, 'Developer Console did not authorize this installation for Beverage.')
    if response.status_code == 409:
        raise HTTPException(409, 'Control Center could not provision Beverage licensing for this organization. Contact support.')
    if response.status_code in (429, 502, 503, 504):
        raise HTTPException(503, 'Control Center verification is temporarily unavailable. Try again shortly.')
    response.raise_for_status()


def _matches_scope(record: dict, device: EnrolledDevice):
    return (record.get('workspaceCompanyId'), record.get('installationId'), record.get('sourceBranchId'),
            record.get('scope'), record.get('branchId') is None) == (
        device.source_company_id, device.installation_id, device.source_branch_id,
        'BRANCH' if device.source_branch_id else 'HEADQUARTERS', device.source_branch_id is None,
    )


async def read_beverage_entitlement(device: EnrolledDevice, *, transport=None):
    endpoint = control_center_url()
    legacy = os.getenv('YENKASA_BEVERAGE_LICENSE_BINDING', '')
    try:
        async with httpx.AsyncClient(timeout=8, follow_redirects=False, trust_env=False, transport=transport) as client:
            async def lookup(binding):
                headers = {'Authorization': 'Bearer ' + binding.credential, 'X-Device-Id': binding.deviceId}
                if not legacy:
                    headers.update({'X-Installation-Id': device.installation_id,
                                    'X-Installation-Authorization': 'Bearer ' + device.installation_key})
                return await client.get(endpoint + '/api/v1/entitlements/' + PRODUCT, headers=headers)

            if legacy:
                binding = _binding(legacy, device, device.branch_id)
                response = await lookup(binding)
            else:
                if not device.installation_key:
                    raise HTTPException(403, 'The registered installation credential is unavailable. Contact support.')
                if not device.source_company_id:
                    raise ValueError('Missing enrolled company identity')
                if device.licensing_store is None:
                    raise HTTPException(503, 'The operating system credential store is unavailable. Unlock it and restart Business Suite.')
                scope_branch = device.source_branch_id or 'HEADQUARTERS'
                scope = json.dumps([endpoint, PRODUCT, device.workspace_id, device.source_company_id,
                                    device.installation_id, scope_branch], separators=(',', ':'))
                async with _exchange_locks[hash(scope) % len(_exchange_locks)]:
                    raw = device.licensing_store.get(scope)
                    binding = None
                    if raw:
                        try:
                            binding = _binding(raw, device, scope_branch)
                        except ValueError:
                            pass
                    response = await lookup(binding) if binding else None
                    if response is None or response.status_code in (401, 403):
                        exchanged = await client.post(endpoint + '/api/v1/licensing/exchange', headers={
                            'Authorization': 'Bearer ' + device.installation_key,
                            'X-Installation-Id': device.installation_id,
                            'X-Workspace-Company-Id': device.source_company_id,
                            **({'X-Source-Branch-Id': device.source_branch_id} if device.source_branch_id else {}),
                        })
                        _remote_error(exchanged)
                        record = exchanged.json()
                        if record.get('productCode') != PRODUCT or not _matches_scope(record, device):
                            raise ValueError('Unmatched exchange')
                        binding = LicensingBinding(workspaceId=device.workspace_id, installationId=device.installation_id,
                            localBranchId=scope_branch, companyId=record['companyId'], branchId=record['branchId'],
                            deviceId=record['deviceId'], credential=record['credential'])
                        device.licensing_store.set(scope, binding.model_dump_json())
                        response = await lookup(binding)
            _remote_error(response)
            record = response.json()
        if not isinstance(record, dict) or tuple(record.get(key) for key in (
            'productCode', 'deviceId', 'companyId', 'branchId',
        )) != (PRODUCT, binding.deviceId, binding.companyId, binding.branchId):
            raise ValueError('Unmatched entitlement')
        if not legacy and (not _matches_scope(record, device) or not all(
                isinstance(record.get(key), str) and record[key] for key in ('subscriptionId', 'checkedAt'))):
            raise ValueError('Invalid entitlement scope or subscription')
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
    except (httpx.TimeoutException, httpx.TransportError):
        raise HTTPException(503, 'Could not reach Control Center. Check your internet connection and try again.') from None
    except (sqlite3.Error, OSError):
        raise HTTPException(503, 'The protected licensing cache is unavailable. Restart Business Suite and try again.') from None
    except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError):
        raise HTTPException(503, 'Control Center returned an invalid Beverage entitlement. Contact support.') from None
