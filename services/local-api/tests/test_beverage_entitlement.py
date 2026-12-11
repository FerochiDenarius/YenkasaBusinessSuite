import asyncio
from datetime import datetime, timedelta, timezone
import json

from fastapi import HTTPException
import httpx
import pytest

from app.beverage_entitlement import EnrolledDevice, read_beverage_entitlement


@pytest.fixture
def enrollment(monkeypatch):
    binding = {'workspaceId': 'beverage', 'installationId': 'local-installation', 'localBranchId': 'local-branch',
               'deviceId': 'cc-device', 'companyId': 'cc-company', 'branchId': 'cc-branch', 'credential': 'a' * 64}
    monkeypatch.setenv('YENKASA_BEVERAGE_LICENSE_BINDING', json.dumps(binding))
    monkeypatch.setenv('YENKASA_CONTROL_CENTER_URL', 'https://licensing.test')
    return EnrolledDevice('beverage', 'local-installation', 'local-branch')


def entitlement_record(**changes):
    return {'productCode': 'beverage-water-manufacturing', 'deviceId': 'cc-device', 'companyId': 'cc-company',
            'branchId': 'cc-branch', 'status': 'TRIAL', 'planCode': 'BASIC', 'valid': True,
            'expiresAt': (datetime.now(timezone.utc) + timedelta(days=1)).isoformat(), **changes}


def test_entitlement_uses_existing_device_scoped_contract(enrollment):
    def control_center(request):
        assert request.url == 'https://licensing.test/api/v1/entitlements/beverage-water-manufacturing'
        assert request.headers['authorization'] == 'Bearer ' + 'a' * 64
        assert request.headers['x-device-id'] == 'cc-device'
        return httpx.Response(200, json=entitlement_record())

    result = asyncio.run(read_beverage_entitlement(enrollment, transport=httpx.MockTransport(control_center)))
    assert set(result) == {'valid', 'status', 'expiresAt', 'planCode'}
    assert result['valid'] is True


@pytest.mark.parametrize('changes, code', [
    ({'branchId': 'other-tenant'}, 503), ({'productCode': 'school-management'}, 503),
    ({'valid': 'true'}, 503), ({'expiresAt': '2099-01-01T00:00:00'}, 503),
    ({'expiresAt': '2000-01-01T00:00:00Z'}, None), ({'status': 'SUSPENDED'}, None),
    ({'valid': False}, None),
])
def test_unusable_entitlement_is_never_verified(enrollment, changes, code):
    transport = httpx.MockTransport(lambda _request: httpx.Response(200, json=entitlement_record(**changes)))
    if code:
        with pytest.raises(HTTPException) as error:
            asyncio.run(read_beverage_entitlement(enrollment, transport=transport))
        assert error.value.status_code == code
    else:
        assert asyncio.run(read_beverage_entitlement(enrollment, transport=transport))['valid'] is False


def test_does_not_send_credentials_for_another_installation_or_follow_redirects(enrollment):
    calls = []

    def redirected(request):
        calls.append(str(request.url))
        return httpx.Response(302, headers={'Location': 'https://redirect.test/'})

    transport = httpx.MockTransport(redirected)
    with pytest.raises(HTTPException):
        asyncio.run(read_beverage_entitlement(EnrolledDevice('other', 'local-installation', 'local-branch'), transport=transport))
    assert calls == []
    with pytest.raises(HTTPException) as error:
        asyncio.run(read_beverage_entitlement(enrollment, transport=transport))
    assert error.value.status_code == 503
    assert calls == ['https://licensing.test/api/v1/entitlements/beverage-water-manufacturing']
