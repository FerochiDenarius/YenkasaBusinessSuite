import asyncio
import base64
from datetime import datetime, timedelta, timezone
from dataclasses import replace
import json
from secrets import token_bytes

from fastapi import HTTPException
import httpx
import pytest

from app.beverage_entitlement import EnrolledDevice, read_beverage_entitlement
from app.licensing_store import LicensingStore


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


def test_headquarters_license_survives_restart_and_never_shares_workspace_credentials(tmp_path, monkeypatch):
    monkeypatch.delenv('YENKASA_BEVERAGE_LICENSE_BINDING', raising=False)
    monkeypatch.setenv('APP_ENV', 'development')
    key = base64.b64encode(token_bytes(32)).decode()
    client_credential = 'b' * 64
    device = EnrolledDevice('beverage', 'local-installation', 'first-authorized-branch',
                            LicensingStore(tmp_path, key), 'test-installation-secret', 'beverage:1')
    identity = {'workspaceCompanyId': device.source_company_id, 'installationId': device.installation_id,
                'sourceBranchId': None, 'scope': 'HEADQUARTERS', 'branchId': None}
    calls = []

    def control_center(request):
        assert request.url.host == 'yenkasa-license-server-staging.enkasa-ontrol-enter.workers.dev'
        calls.append(request.method)
        if request.method == 'POST':
            if request.headers['x-workspace-company-id'] != device.source_company_id:
                return httpx.Response(401)
            return httpx.Response(201, json=entitlement_record(**identity, credential=client_credential))
        assert request.headers['authorization'] == 'Bearer ' + client_credential
        assert request.headers['x-installation-authorization'] == 'Bearer ' + device.installation_key
        return httpx.Response(200, json=entitlement_record(**identity, subscriptionId='trial',
                                                          checkedAt=datetime.now(timezone.utc).isoformat()))

    transport = httpx.MockTransport(control_center)
    assert asyncio.run(read_beverage_entitlement(device, transport=transport))['valid']
    assert calls == ['POST', 'GET']
    assert client_credential.encode() not in (tmp_path / 'beverage-licensing.sqlite').read_bytes()
    restarted = replace(device, licensing_store=LicensingStore(tmp_path, key), branch_id='another-authorized-branch')
    assert asyncio.run(read_beverage_entitlement(restarted, transport=transport))['valid']
    assert calls == ['POST', 'GET', 'GET']
    another_workspace = replace(restarted, workspace_id='different', source_company_id='different:1')
    with pytest.raises(HTTPException, match='did not authorize'):
        asyncio.run(read_beverage_entitlement(another_workspace, transport=transport))
    assert calls == ['POST', 'GET', 'GET', 'POST']
