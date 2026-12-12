"""Exercise the real Suite authority, optionally through the native Beverage gateway."""
import json
import os
from pathlib import Path
from queue import Queue
import secrets
import socket
import subprocess
from threading import Thread
import time
from unittest.mock import Mock

import httpx
import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session
import uvicorn

from app.industry_sessions import IndustrySessions


INDUSTRY = 'BEVERAGE_WATER_MANUFACTURING'
WORKSPACE = 'beverage-acceptance'
SETUP_ROUTES = {
    'company': ('PUT', 'company'), 'owner': ('PUT', 'owner'),
    'owner-security': ('PUT', 'owner-security'), 'owner-login': ('POST', 'owner-login'),
    'create-branch': ('POST', 'branches'), 'device': ('POST', 'devices'),
    'list-staff': ('GET', 'staff'), 'create-staff': ('POST', 'staff'),
}


@pytest.fixture
def authority(tmp_path, monkeypatch):
    token = secrets.token_hex(32)
    monkeypatch.setenv('APP_ENV', 'testing')
    monkeypatch.setenv('DEVICE_ACTIVATION_REQUIRED', 'true')
    monkeypatch.setenv('YENKASA_DATA_DIR', str(tmp_path))
    monkeypatch.setenv('YENKASA_WORKSPACE_INDUSTRY', INDUSTRY)
    monkeypatch.setenv('YENKASA_WORKSPACE_ID', WORKSPACE)
    monkeypatch.setenv('YENKASA_IDENTITY_AUTHORITY_TOKEN', token)

    from app import main

    assert main.engine.url.database == str(tmp_path / 'yenkasa-local.db')
    clock = [0]
    monkeypatch.setattr(main, 'industry_sessions', IndustrySessions(ttl=10, clock=lambda: clock[0]))
    with socket.socket() as listener:
        listener.bind(('127.0.0.1', 0))
        port = listener.getsockname()[1]
        monkeypatch.setenv('LOCAL_API_PORT', str(port))
        server = uvicorn.Server(uvicorn.Config(main.app, log_level='error', loop='asyncio'))
        thread = Thread(target=server.run, kwargs={'sockets': [listener]}, daemon=True)
        thread.start()
        try:
            _wait(lambda: server.started, 15, 'Suite authority readiness')
            yield main, port, token, clock
        finally:
            server.should_exit = True
            thread.join(15)
            assert not thread.is_alive()
            main.engine.dispose()


def _wait(predicate, timeout, label):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if predicate():
            return
        time.sleep(0.1)
    raise AssertionError(f'Timed out waiting for {label}')


@pytest.fixture
def gateway(tmp_path, authority):
    _, authority_port, authority_token, _ = authority
    native = os.getenv('BEVERAGE_RUNTIME_PATH')
    with httpx.Client(timeout=15, trust_env=False) as client:
        if not native:
            yield client, authority_port, authority_token, False
            return
        token = secrets.token_hex(32)
        env = dict(os.environ, YENKASA_IDENTITY_AUTHORITY_TOKEN=authority_token,
                   YENKASA_IDENTITY_AUTHORITY_PORT=str(authority_port), YENKASA_INTERNAL_TOKEN=token)
        with (tmp_path / 'runtime.log').open('w+', encoding='utf-8') as log:
            process = subprocess.Popen([str(Path(native).resolve(strict=True))], cwd=tmp_path, env=env,
                                       stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=log, text=True)
            ports = Queue()
            Thread(target=lambda: ports.put(process.stdout.readline()), daemon=True).start()
            try:
                line = ports.get(timeout=180)
                assert line, 'Beverage runtime exited before announcing readiness'
                port = json.loads(line)['port']

                def ready():
                    try:
                        result = client.get(f'http://127.0.0.1:{port}/health', headers={'Authorization': 'Bearer ' + token})
                        return result.status_code == 200 and result.json()['workspaceId'] == WORKSPACE
                    except httpx.TransportError:
                        return False

                _wait(ready, 30, 'Beverage runtime readiness')
                yield client, port, token, True
            finally:
                process.stdin.close()
                try:
                    process.wait(timeout=120)
                except subprocess.TimeoutExpired:
                    process.kill()
                    process.wait()
                    raise
                finally:
                    process.stdout.close()
                if process.returncode:
                    log.seek(0)
                    pytest.fail(f'Beverage runtime exited with {process.returncode}\n{log.read()}')


def test_beverage_account_and_device_scope(authority, gateway, monkeypatch):
    main, authority_port, authority_token, clock = authority
    client, port, token, native = gateway

    def call(group, operation, payload, *, expected=200, owner='', industry_session='', credential=token):
        headers = {'Authorization': 'Bearer ' + credential, 'X-Owner-Session': owner,
                   'X-Industry-Session': industry_session}
        if native:
            method, path = 'POST', f'/internal/{group}/{operation}'
        elif group == 'auth':
            method, path = 'POST', f'/internal/industry/identity/{operation}'
        elif operation == 'device' and payload.get('deviceScope', 'BRANCH') == 'BRANCH':
            method, path = 'POST', '/api/devices'
        else:
            method, endpoint = SETUP_ROUTES[operation]
            path = '/internal/industry/setup/' + endpoint
        result = client.request(method, f'http://127.0.0.1:{port}{path}', headers=headers, json=payload)
        assert result.status_code == expected, (group, operation, result.status_code, result.text)
        return result.json()

    def legacy_branch_device(payload, *, owner, expected=200):
        result = client.post(f'http://127.0.0.1:{authority_port}/api/devices', json=payload,
                             headers={'Authorization': 'Bearer ' + authority_token, 'X-Owner-Session': owner})
        assert result.status_code == expected, result.text
        return result.json()

    password = secrets.token_urlsafe(18)
    profile = {'registeredName': 'Acceptance Beverage', 'tradingName': 'Acceptance Beverage',
               'category': 'Drinks', 'phone': '0200000000', 'country': 'Ghana', 'address': 'Test site',
               'currency': 'GHS', 'timezone': 'Africa/Accra', 'brandColor': '#123456',
               'email': 'owner@example.org', 'industryProfile': INDUSTRY}
    owner_credentials = {'username': 'owner', 'password': password}
    assert client.get(f'http://127.0.0.1:{authority_port}/internal/industry/identity/health').status_code == 401
    call('auth', 'owner-login', owner_credentials, expected=401, credential='wrong')
    call('auth', 'login', {'username': 'worker'}, expected=422)
    call('setup', 'company', {**profile, 'industryProfile': 'SCHOOL_MANAGEMENT'}, expected=409)
    call('setup', 'company', profile)
    call('setup', 'owner', {'fullName': 'Test Owner', 'role': 'Owner', 'phone': profile['phone'], 'email': profile['email']})
    recovery = call('setup', 'owner-security', {**owner_credentials, 'email': profile['email']})
    assert recovery['recoveryCodes']
    setup = call('setup', 'owner-login', owner_credentials)['token']
    branch_details = {'name': 'Plant', 'location': 'Test site', 'code': 'PLANT', 'manager': 'Test Staff'}
    branch = call('setup', 'create-branch', {**branch_details, 'managerUsername': 'worker', 'managerPassword': password}, owner=setup)
    other = call('setup', 'create-branch', {**branch_details, 'code': 'OTHER'}, owner=setup)
    call('setup', 'create-branch', branch_details, owner=setup, expected=409)
    # Company setup registers a branchless Headquarters workstation first.
    with monkeypatch.context() as context:
        context.delenv('PYTEST_CURRENT_TEST', raising=False)
        context.setattr(main, 'sync_installation_to_developer_console', lambda *_: True)
        hq_device = call('setup', 'device', {'branchId': '', 'deviceScope': 'HEADQUARTERS',
            'deviceRole': 'Headquarters Workstation', 'validity': 'Permanent',
            'enrollmentToken': 'synthetic-hq-enrollment-token'}, owner=setup)
    assert hq_device['deviceScope'] == 'HEADQUARTERS' and hq_device['branchId'] == ''
    hq_staff = call('setup', 'create-staff', {'branchId': '', 'username': 'hq-cashier',
        'password': password, 'fullName': 'Headquarters Cashier', 'role': 'CASHIER'}, owner=setup)
    assert hq_staff['branchId'] == '' and hq_staff['branchName'] == 'Headquarters'
    hq_login = call('auth', 'login', {'username': 'hq-cashier', 'password': password})
    assert hq_login['activationRequired'] is True and hq_login['deviceScope'] == 'HEADQUARTERS'
    hq_status = call('auth', 'activation-status', {'token': hq_login['token']})
    assert hq_status['deviceScope'] == 'HEADQUARTERS' and hq_status['branchId'] == ''
    with monkeypatch.context() as context:
        context.delenv('PYTEST_CURRENT_TEST', raising=False)
        context.setattr(main, 'sync_installation_to_developer_console', lambda *_: True)
        hq_activation = call('auth', 'activate-device', {'token': hq_login['token'],
            'enrollmentToken': 'synthetic-hq-staff-token'})
    assert hq_activation['dashboardAllowed'] is True and hq_activation['deviceScope'] == 'HEADQUARTERS'
    assert {branch['id'], other['id']} == {item['id'] for item in hq_status['authorizedBranches']}
    hq_owner_session = call('auth', 'owner-login', owner_credentials)
    assert call('auth', 'introspect', {'token': hq_owner_session['token']})['installation_id'] == hq_status['installationId']
    async def entitled_branch(device):
        assert device.workspace_id == WORKSPACE and device.branch_id == branch['id']
        return {'valid': True}
    with monkeypatch.context() as context:
        context.setattr(main, 'read_beverage_entitlement', entitled_branch)
        hq_operation = call('auth', 'operation-session', {'token': hq_activation['token'], 'branchId': branch['id']})
        assert hq_operation['branch_ids'] == [branch['id']]
        call('auth', 'operation-session', {'token': hq_activation['token'], 'branchId': 'unknown'}, expected=403)
    async def setup_entitlement(device):
        assert device.source_branch_id is None and device.source_company_id == WORKSPACE + ':1'
        return {'valid': setup_entitlement.active, 'status': 'TRIAL'}
    setup_entitlement.active = False
    with monkeypatch.context() as context:
        context.setattr(main, 'read_beverage_entitlement', setup_entitlement)
        def finish(session):
            path = '/internal/subscription/complete-setup' if native else '/internal/industry/subscription/complete-setup'
            return client.post(f'http://127.0.0.1:{port}{path}', json={'branchId': branch['id']},
                               headers={'Authorization': 'Bearer ' + token, 'X-Industry-Session': session,
                                        'X-Branch-Id': branch['id']})
        assert finish(hq_owner_session['token']).status_code == 403
        setup_entitlement.active = True
        assert finish(hq_activation['token']).status_code == 403
        assert finish(hq_owner_session['token']).status_code == 200
        assert finish(hq_owner_session['token']).status_code == 200
        # Continue checks device status with the operational owner token.
        owner_status = call('auth', 'activation-status', {'token': hq_owner_session['token']})
        assert owner_status['dashboardAllowed'] is True
        assert owner_status['deviceScope'] == 'HEADQUARTERS' and owner_status['role'] == 'OWNER'
        assert {item['id'] for item in owner_status['authorizedBranches']} == {branch['id'], other['id']}
        assert call('auth', 'operation-session', {
            'token': hq_owner_session['token'], 'branchId': branch['id'],
        })['branch_ids'] == [branch['id']]
        call('auth', 'operation-session', {'token': hq_owner_session['token'], 'branchId': 'unknown'}, expected=403)
        call('auth', 'activate-device', {'token': hq_owner_session['token']}, expected=401)
    with Session(main.engine) as session:
        assert len(session.scalars(select(main.AuditLog).where(main.AuditLog.action == 'beverage_setup_completed')).all()) == 1
    with Session(main.engine) as session, session.begin():
        hq = session.scalar(select(main.DeviceActivation))
        assert hq.device_scope == 'HEADQUARTERS' and hq.branch_id == ''
        assert main._industry_device_account_allowed(session, 1, hq.installation_id, 'OWNER:1', '')
        session.delete(session.get(main.IndustryDeviceAccount, (1, hq.installation_id, 'OWNER:1', INDUSTRY)))
        session.delete(session.get(main.IndustryDeviceAccount, (1, hq.installation_id, hq_staff['id'], INDUSTRY)))
        # Preserve the confirmed headquarters on a separate installation.
        hq.installation_id = '11111111-1111-4111-8111-111111111111'
        session.delete(session.get(main.UserAccount, hq_staff['id']))
    cashier_details = {'username': 'beverage-cashier', 'password': password, 'branchId': branch['id'],
                       'fullName': 'Acceptance Cashier', 'role': 'CASHIER'}
    call('setup', 'list-staff', {}, expected=403)
    call('setup', 'create-staff', {**cashier_details, 'role': 'TEACHER'}, owner=setup, expected=422)
    call('setup', 'create-staff', {**cashier_details, 'permissions': ['students_view']}, owner=setup, expected=422)
    call('setup', 'create-staff', {**cashier_details, 'branchId': 'unknown'}, owner=setup, expected=422)
    cashier = call('setup', 'create-staff', cashier_details, owner=setup)
    assert cashier['branchId'] == branch['id'] and cashier['branchName'] == branch['name']
    assert 'payments' in cashier['permissions'] and 'password' not in cashier
    assert cashier in call('setup', 'list-staff', {}, owner=setup)
    call('setup', 'create-staff', cashier_details, owner=setup, expected=409)
    staff = {'username': 'worker', 'password': password}
    call('setup', 'device', {'branchId': branch['id']}, owner=setup, expected=422)
    call('setup', 'device', {'branchId': branch['id'], 'enrollmentToken': ''}, owner=setup, expected=422)
    if native:
        call('setup', 'device', {'branchId': branch['id'], 'enrollmentToken': 'synthetic-test-enrollment-token'},
             owner=setup, expected=422)
    pending_device = legacy_branch_device({'branchId': branch['id'], 'enrollmentToken': 'synthetic-test-enrollment-token'}, owner=setup)
    assert pending_device['registrationStatus'] == 'PENDING'
    call('auth', 'owner-login', owner_credentials, expected=403)
    pending_staff = call('auth', 'login', staff)
    assert pending_staff['activationRequired'] is True and pending_staff['branchId'] == branch['id']
    activation_status = call('auth', 'activation-status', {'token': pending_staff['token']})
    assert activation_status['branchId'] == branch['id'] and activation_status['deviceScope'] == 'BRANCH'
    from yenkasa_telemetry.exceptions import TelemetryPermanentError
    with monkeypatch.context() as context:
        context.delenv('PYTEST_CURRENT_TEST', raising=False)
        context.setattr(main, 'sync_installation_to_developer_console',
                        Mock(side_effect=TelemetryPermanentError('Invalid enrollment token')))
        call('auth', 'activate-device', {'token': pending_staff['token'],
            'enrollmentToken': 'invalid-branch-token'}, expected=422)
    with monkeypatch.context() as context:
        context.delenv('PYTEST_CURRENT_TEST', raising=False)
        context.setattr(main, 'sync_installation_to_developer_console', lambda *_: True)
        activated_staff = call('auth', 'activate-device', {'token': pending_staff['token'],
            'enrollmentToken': 'synthetic-branch-enrollment-token'})
    assert activated_staff['dashboardAllowed'] is True and activated_staff['branchId'] == branch['id']
    call('auth', 'login', {**staff, 'branchId': other['id']}, expected=422)
    call('auth', 'introspect', {'token': ''}, expected=422)
    assert call('auth', 'introspect', {'token': setup}) is None

    # Rejected enrollment must never grant access or create a second device.
    rejected = Mock()
    rejected.config.api_base_url = 'https://developer-console.test'
    rejected.config.enrollment_token = 'invalid-test-token'
    rejected.installation_key = None
    from yenkasa_telemetry.exceptions import TelemetryPermanentError
    rejected.enroll.side_effect = TelemetryPermanentError('Enrollment rejected')
    with monkeypatch.context() as context:
        context.delenv('PYTEST_CURRENT_TEST', raising=False)
        context.setattr(main, 'telemetry_feedback_client', lambda *_: rejected)
        for rejected_token in ('invalid-test-token', 'expired-test-token'):
            legacy_branch_device({'branchId': branch['id'], 'enrollmentToken': rejected_token}, owner=setup, expected=422)
            call('auth', 'owner-login', owner_credentials, expected=403)
        assert rejected.enroll.call_count == 2
    with Session(main.engine) as session:
        devices = session.scalars(select(main.DeviceActivation).where(main.DeviceActivation.installation_id == main.get_installation_id(session))).all()
        assert len(devices) == 1 and devices[0].registration_status == 'REGISTERED'

    sdk = Mock()
    sdk.config.api_base_url = 'https://developer-console.test'
    sdk.installation_key = 'synthetic-enrolled-device'
    with Session(main.engine) as session, session.begin():
        device = session.scalar(select(main.DeviceActivation).where(main.DeviceActivation.installation_id == main.get_installation_id(session)))
        assert device.registration_status == 'REGISTERED'
        # Exercise a later interrupted registration retry on this isolated device.
        device.registration_status = 'PENDING'
        sdk.installation_id = device.installation_id
    with monkeypatch.context() as context:
        context.delenv('PYTEST_CURRENT_TEST', raising=False)
        context.setattr(main, 'telemetry_feedback_client', lambda *_: sdk)
        legacy_branch_device({'branchId': branch['id'], 'enrollmentToken': ''}, owner=setup)
        sdk.event_status.return_value = 'PENDING'
        legacy_branch_device({'branchId': branch['id'], 'enrollmentToken': 'synthetic-test-enrollment-token'}, owner=setup)
        call('auth', 'owner-login', owner_credentials, expected=403)
        sdk.event_status.return_value = 'SENT'
        legacy_branch_device({'branchId': branch['id'], 'enrollmentToken': 'synthetic-test-enrollment-token'}, owner=setup)
    with monkeypatch.context() as context:
        context.setattr(main, 'sync_installation_to_developer_console', Mock(return_value=True))
        legacy_branch_device({'branchId': branch['id'], 'enrollmentToken': 'synthetic-test-enrollment-token'}, owner=setup)
        context_target = main.sync_installation_to_developer_console
        context_target.assert_called_once()
    with Session(main.engine) as session, session.begin():
        assert session.scalar(select(main.DeviceActivation).where(main.DeviceActivation.installation_id == main.get_installation_id(session))).registration_status == 'REGISTERED'
        registration = session.scalar(select(main.DeviceActivation).where(main.DeviceActivation.installation_id == main.get_installation_id(session)))
        assert registration.installation_id == main.get_installation_id(session)
        assert registration.branch_id == branch['id']
        registration_id = registration.installation_id
        account = session.scalar(select(main.UserAccount).where(main.UserAccount.username == 'worker'))
        # A branch-manager's role resolves permissions from the branch.
        session.get(main.Branch, branch['id']).permissions_json = json.dumps({
            'inventory_view': True, 'school_setup_manage': True, 'students_view': True, 'block_release': True,
        })
        account_id = account.id

    status_response = client.get(
        f'http://127.0.0.1:{authority_port}/internal/industry/setup/status',
        headers={'Authorization': f'Bearer {authority_token}'},
    )
    assert status_response.status_code == 200
    activation_status = status_response.json()
    assert activation_status['deviceActivated'] is False
    assert activation_status['deviceRegistrationStatus'] == 'REGISTERED'
    assert activation_status['activatedBranchId'] == branch['id']
    assert activation_status['deviceInformation']['installation_id'] == registration_id
    assert activation_status['deviceInformation']['architecture']

    call('auth', 'owner-login', owner_credentials, expected=403)
    cashier_credentials = {key: cashier_details[key] for key in ('username', 'password')}
    cashier_session = call('auth', 'login', cashier_credentials)
    assert cashier_session['activationRequired'] is True
    with monkeypatch.context() as context:
        context.delenv('PYTEST_CURRENT_TEST', raising=False)
        context.setattr(main, 'sync_installation_to_developer_console', lambda *_: True)
        cashier_activation = call('auth', 'activate-device', {'token': cashier_session['token'],
            'enrollmentToken': 'synthetic-cashier-enrollment-token'})
    cashier_session = {**cashier_session, 'token': cashier_activation['token'],
                       'permissions': cashier_activation['permissions'], 'activationRequired': False}
    assert 'payments' in cashier_session['permissions'] and 'stock_adjustments' not in cashier_session['permissions']
    call('setup', 'list-staff', {}, owner=cashier_session['token'], expected=403)
    staff_result = call('auth', 'login', staff)
    assert set(staff_result['permissions']) == {'inventory_view', 'staff_management'}
    staff_token = staff_result['token']
    staff_scope = call('auth', 'introspect', {'token': staff_token})
    assert staff_scope['branch_ids'] == [branch['id']]
    assert staff_scope['company_id'] == '1' and staff_scope['workspace_id'] == WORKSPACE
    assert staff_scope['industry'] == INDUSTRY and staff_scope['installation_id']

    with monkeypatch.context() as context:
        async def entitlement(device):
            assert device.workspace_id == WORKSPACE and device.branch_id == branch['id']
            return {'valid': enabled[0]}

        enabled = [False]
        context.setattr(main, 'read_beverage_entitlement', entitlement)
        if native:
            item = {'branchId': branch['id'], 'payload': {'name': 'Fixture Water', 'category': 'Water',
                    'size': '500 ml', 'unit': 'Bottle', 'price': 1.25}}
            call('catalog', 'create-product', item, industry_session=staff_token, expected=403)
            enabled[0] = True
            call('catalog', 'create-product', item, industry_session=staff_token, expected=403)
            catalog_items = call('catalog', 'list-products', {'branchId': branch['id'], 'payload': {}},
                                 industry_session=staff_token)
            assert isinstance(catalog_items, list)
            call('catalog', 'list-products', {'branchId': other['id'], 'payload': {}},
                 industry_session=staff_token, expected=403)
        else:
            enabled[0] = True
            assert call('auth', 'operation-session', {'token': staff_token}) == staff_scope

    with monkeypatch.context() as context:
        context.setenv('YENKASA_WORKSPACE_ID', 'another-workspace')
        assert call('auth', 'introspect', {'token': staff_token}) is None
    assert call('auth', 'introspect', {'token': staff_token}) == staff_scope
    call('auth', 'logout', {'token': staff_token})
    assert call('auth', 'introspect', {'token': staff_token}) is None
    clock[0] += 10

    staff_token = call('auth', 'login', staff)['token']
    with Session(main.engine) as session, session.begin():
        session.get(main.UserAccount, account_id).company_id = 2
    assert call('auth', 'introspect', {'token': staff_token}) is None
    call('auth', 'login', staff, expected=401)
    with Session(main.engine) as session, session.begin():
        account = session.get(main.UserAccount, account_id)
        account.company_id = 1
        account.role = 'TEACHER'
    call('auth', 'login', staff, expected=403)
    assert call('auth', 'introspect', {'token': staff_token}) is None

    call('auth', 'owner-login', owner_credentials, expected=403)
    with Session(main.engine) as session, session.begin():
        session.scalar(select(main.DeviceActivation).where(main.DeviceActivation.installation_id == main.get_installation_id(session))).active = False
    assert call('auth', 'introspect', {'token': staff_token}) is None
    call('auth', 'login', staff, expected=403)
    assert client.post(f'http://127.0.0.1:{authority_port}/api/owner/login', json=owner_credentials).status_code == 401
    assert client.post(f'http://127.0.0.1:{authority_port}/internal/industry/identity/login',
                       headers={'Authorization': 'Bearer ' + authority_token}, json=staff).status_code == 403
