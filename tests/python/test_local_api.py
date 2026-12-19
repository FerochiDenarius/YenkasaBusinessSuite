import json
import os
import sys
from pathlib import Path
os.environ['LOCAL_DATABASE_URL'] = 'sqlite://'
os.environ['APP_ENV'] = 'testing'
os.environ['DEVICE_ACTIVATION_REQUIRED'] = 'false'
from fastapi.testclient import TestClient
sys.path.insert(0, str(Path(__file__).parents[2] / 'services' / 'local-api'))
from app.main import app, settings, engine, Company, SchoolProfile, SyncOutboxModel, Session
import pytest
from sqlalchemy import create_engine
from sqlalchemy.pool import StaticPool
from app.main import Base

OWNER_SETUP = {
    'username': 'secure.owner', 'email': 'secure@example.com', 'password': 'SecurePass123',
    'twoFactorEnabled': True, 'emailNotifications': True, 'smsNotifications': False,
    'recoveryPhone': '+233 20 111 2222', 'recoveryEmail': 'recovery@example.com',
}

def owner_headers(client):
    status = client.get('/api/owner/status').json()
    if not status['passwordSet']:
        response = client.put('/api/owner/security', headers={'X-Role': 'HQ_ADMIN'}, json=OWNER_SETUP)
        assert response.status_code == 200
    login = client.post('/api/owner/login', json={'username': OWNER_SETUP['username'], 'password': OWNER_SETUP['password']})
    assert login.status_code == 200
    return {'X-Owner-Session': login.json()['token']}
@pytest.fixture
def isolated_school_engine(monkeypatch):
    test_engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    Base.metadata.create_all(test_engine)

    monkeypatch.setattr("app.main.engine", test_engine)
    monkeypatch.setitem(globals(), "engine", test_engine)

    try:
        yield test_engine
    finally:
        test_engine.dispose()

def test_health():
    response = TestClient(app).get('/health')
    assert response.status_code == 200
    assert response.json()['status'] == 'ok'

def test_school_feedback_is_branch_free_queued_and_privacy_sanitized(
    monkeypatch, isolated_school_engine
):
    from types import SimpleNamespace

    with Session(engine) as session:
        company = session.get(Company, 1)
        if company is None:
            company = Company(
                id=1, registered_name='Validation School', trading_name='Validation School', category='Education',
                email='validation@example.invalid', phone='+233 20 000 0000', country='Ghana', address='Accra',
                currency='GHS', timezone='Africa/Accra', brand_color='#123B70',
            )
            session.add(company)
        company.industry_profile = 'SCHOOL_MANAGEMENT'
        session.commit()

    class FakeTelemetryClient:
        def __init__(self):
            self.config = SimpleNamespace(api_base_url='https://developer-console.test', enrollment_token='test-token')
            self.installation_key = 'installation-credential'
            self.events = {}
            self.feedback = []
            self.diagnostics = []
        def submit_feedback(self, event):
            event_id = 'school-feedback-event'
            self.events[event_id] = 'PENDING'
            self.feedback.append(event)
            return event_id
        def report_error(self, event):
            event_id = 'school-diagnostic-event'
            self.events[event_id] = 'PENDING'
            self.diagnostics.append(event)
            return event_id
        def upload_feedback_attachment(self, _attachment): return 'attachment-event'
        def flush_pending_events(self):
            for event_id in self.events: self.events[event_id] = 'SENT'
            return len(self.events)
        def event_status(self, event_id): return self.events.get(event_id)
        def pending_event_count(self): return sum(status != 'SENT' for status in self.events.values())
        def fetch_feedback(self, _actor_id): return {'reports': []}

    fake = FakeTelemetryClient()
    monkeypatch.setattr('app.main.telemetry_feedback_client', lambda _info: fake)
    monkeypatch.setattr('app.main.ensure_developer_console_enrollment', lambda *_args: True)
    monkeypatch.setenv('YENKASA_WORKSPACE_ID', 'school-workspace-test')
    client = TestClient(app)
    headers = owner_headers(client)

    unauthenticated = client.post('/api/school/feedback', json={'subject': 'No auth', 'description': 'Rejected'})
    assert unauthenticated.status_code == 403
    response = client.post('/api/school/feedback', headers=headers, json={
        'category': 'BUG', 'severity': 'HIGH', 'module': 'Academic Year & Terms',
        'subject': 'Next button validation', 'description': 'The Next button did not continue after valid dates.',
    })
    assert response.status_code == 200
    assert response.json()['sent'] is True
    assert response.json()['deliveryStatus'] == 'SENT'
    assert fake.feedback[0].branch_id is None
    assert fake.feedback[0].company_id == 'school-workspace-test:1'
    assert fake.feedback[0].device_metadata['company_id'] == 'school-workspace-test:1'

    diagnostic = client.post('/api/school/diagnostics/report', headers=headers, json={
        'title': 'Renderer failure', 'message': 'token=do-not-send postgresql://user:password@example/db',
        'severity': 'HIGH', 'component': 'School Management renderer',
    })
    assert diagnostic.status_code == 200
    assert diagnostic.json()['sent'] is True
    assert 'do-not-send' not in fake.diagnostics[0].message
    assert 'user:password' not in fake.diagnostics[0].message

def test_initial_cloud_setup_is_available_before_company_registration():
    client = TestClient(app)
    configuration = client.get('/api/cloud/configuration')
    assert configuration.status_code == 200
    response = client.post('/api/cloud/test', json={
        'projectUrl': 'not-a-url', 'projectRef': 'dev-project',
        'databaseHost': 'db.example.com', 'databasePort': 5432,
        'databaseName': 'postgres', 'databaseUser': 'postgres',
        'databasePassword': 'DoNotLeakThisPassword',
    })
    assert response.status_code == 422
    assert 'Owner authentication is required' not in response.text
    assert 'DoNotLeakThisPassword' not in response.text

def test_installation_status_reports_database_configuration_without_owner_auth(monkeypatch):
    monkeypatch.delenv('CLOUD_DATABASE_URL', raising=False)
    response = TestClient(app).get('/api/installation/status')
    assert response.status_code == 200
    assert response.json()['state'] == 'DATABASE_NOT_CONFIGURED'
    assert response.json()['companyFound'] is False

def test_company_and_branding_persist_in_sqlite():
    payload = {
        'registeredName': 'Test Builders Ltd', 'tradingName': 'Test Builders', 'category': 'Building Materials',
        'email': 'test@example.com', 'phone': '+233 20 000 0000', 'country': 'Ghana', 'address': 'Accra',
        'currency': 'GHS', 'timezone': 'Africa/Accra', 'brandColor': '#0B2D6B', 'tagline': 'Test tagline',
        'logoRef': '', 'secondaryColor': '#F7B500', 'accentColor': '#D7263D', 'showLogoReceipts': True,
        'showLogoInvoices': True, 'useBrandColours': True,
    }
    client = TestClient(app)
    saved = client.put('/api/company', json=payload)
    assert saved.status_code == 200
    assert saved.json()['tagline'] == 'Test tagline'
    assert client.get('/api/company').json()['tradingName'] == 'Test Builders'

def test_company_rejects_missing_required_details():
    response = TestClient(app).put('/api/company', json={'registeredName': '', 'tradingName': ''})
    assert response.status_code == 422
    assert 'error' in response.json()

def test_company_persists_logo_data_and_rejects_unsupported_logo():
    client = TestClient(app)
    payload = {
        'registeredName': 'Logo Builders Ltd', 'tradingName': 'Logo Builders', 'category': 'Building Materials',
        'email': 'logo@example.com', 'phone': '+233 20 000 0000', 'country': 'Ghana', 'address': 'Accra',
        'currency': 'GHS', 'timezone': 'Africa/Accra', 'brandColor': '#0B2D6B',
        'logoRef': 'data:image/png;base64,ZmFrZS1sb2dv', 'secondaryColor': '#F7B500',
        'accentColor': '#D7263D', 'showLogoReceipts': True, 'showLogoInvoices': True, 'useBrandColours': True,
    }
    saved = client.put('/api/company', json=payload)
    assert saved.status_code == 200
    assert client.get('/api/company').json()['logoRef'] == payload['logoRef']
    payload['logoRef'] = 'data:image/svg+xml;base64,ZmFrZQ=='
    rejected = client.put('/api/company', json=payload)
    assert rejected.status_code == 422
    assert rejected.json()['error']['message'] == 'Logo must be PNG, JPG or WebP image data'

def test_owner_account_persists_and_validates_photo():
    client = TestClient(app)
    payload = {
        'fullName': 'Validation Owner', 'role': 'Business Owner', 'phone': '+233 24 123 4567',
        'email': 'owner@example.com', 'identificationType': 'Ghana Card', 'idNumber': 'GHA-123',
        'dateOfBirth': '12 Jan 1989', 'gender': 'Male', 'photoRef': 'data:image/png;base64,ZmFrZS1waG90bw==',
    }
    saved = client.put('/api/owner', json=payload)
    assert saved.status_code == 200
    assert client.get('/api/owner').json()['fullName'] == 'Validation Owner'
    payload['photoRef'] = 'data:image/svg+xml;base64,ZmFrZQ=='
    rejected = client.put('/api/owner', json=payload)
    assert rejected.status_code == 422

def test_owner_security_persists_without_plaintext_password_and_activity_is_available_to_hq_only():
    client = TestClient(app)
    assert client.get('/api/owner/security').status_code == 200
    saved = client.put('/api/owner/security', headers={'X-Role': 'HQ_ADMIN'}, json=OWNER_SETUP)
    assert saved.status_code == 200
    assert saved.json()['username'] == 'secure.owner'
    assert saved.json()['passwordSet'] is True
    assert client.get('/api/owner/security', headers={'X-Role': 'HQ_ADMIN'}).status_code == 403
    headers = owner_headers(client)
    persisted = client.get('/api/owner/security', headers=headers)
    assert persisted.status_code == 200
    assert persisted.json()['email'] == 'secure@example.com'
    assert 'SecurePass123' not in persisted.text
    activity = client.get('/api/owner/activity', headers=headers)
    assert activity.status_code == 200
    assert any(row['activityType'] == 'Security' and row['action'] == 'owner_security_updated' for row in activity.json())

def test_owner_setup_is_locked_after_credentials_exist_and_owner_logout_relocks_it():
    client = TestClient(app)
    headers = owner_headers(client)
    branch = client.post('/api/branches', json={
        'name': 'Lock Test Branch', 'code': 'LOCK', 'location': 'Accra',
        'manager': 'Lock Manager', 'managerUsername': 'lock.manager', 'managerPassword': 'LockManager123',
    }, headers=headers)
    assert branch.status_code == 200
    manager = client.post('/api/auth/login', json={
        'branchId': branch.json()['id'], 'username': 'lock.manager',
        'password': 'LockManager123', 'loginRole': 'BRANCH_MANAGER',
    }).json()
    branch_headers = {'X-User-Id': manager['userId'], 'X-Branch-Id': manager['branchId']}
    assert client.get('/api/owner/security', headers=branch_headers).status_code == 403
    assert client.get('/api/owner/security', headers={'X-Role': 'HQ_ADMIN'}).status_code == 403
    assert client.post('/api/owner/logout', headers=headers).json()['ok'] is True
    assert client.get('/api/owner/security', headers=headers).status_code == 403
    manager_after_owner_logout = client.post('/api/auth/login', json={
        'branchId': branch.json()['id'], 'username': 'lock.manager',
        'password': 'LockManager123', 'loginRole': 'BRANCH_MANAGER',
    })
    assert manager_after_owner_logout.status_code == 200
    relogin = client.post('/api/owner/login', json={'username': OWNER_SETUP['username'], 'password': OWNER_SETUP['password']})
    assert relogin.status_code == 200
    assert client.get('/api/owner/security', headers={'X-Owner-Session': relogin.json()['token']}).status_code == 200

def test_cloud_configuration_is_independent_and_rejects_invalid_connection_without_secret_leak():
    client = TestClient(app)
    assert client.get('/api/cloud/configuration').status_code == 200
    response = client.post('/api/cloud/test', json={
        'projectUrl': 'not-a-url', 'projectRef': 'dev-project',
        'databaseHost': 'db.example.com', 'databasePort': 5432,
        'databaseName': 'postgres', 'databaseUser': 'postgres',
        'databasePassword': 'DoNotLeakThisPassword',
    })
    assert response.status_code == 422
    assert 'DoNotLeakThisPassword' not in response.text

    unprotected_read_only_test = client.post('/api/cloud/test', json={
        'projectUrl': 'not-a-url', 'projectRef': 'dev-project',
        'databaseHost': 'db.example.com', 'databasePort': 5432,
        'databaseName': 'postgres', 'databaseUser': 'postgres',
        'databasePassword': 'DoNotLeakThisPassword',
    })
    assert unprotected_read_only_test.status_code == 422

def test_cloud_connection_initializes_schema_without_publishable_key(monkeypatch):
    applied_migrations = set()
    required_tables = [
        'companies', 'school_profiles', 'school_setup_progress', 'academic_years',
        'academic_terms', 'school_records', 'school_account_credentials',
        'school_user_accounts',
        'password_recovery_requests', 'account_recovery_codes',
        'account_security_events', 'staff_id_sequences', 'school_fee_legacy_balances',
        'school_fee_payments', 'school_fee_payment_allocations',
        'school_fee_payment_reversals', 'school_fee_receipt_sequences',
        'school_fee_collection_authorities', 'school_fee_assignment_keys',
    ]

    class Cursor:
        def __enter__(self): return self
        def __exit__(self, *_): return False
        def execute(self, statement, params=None, prepare=None):
            if statement == 'SELECT current_database(), current_user, 1':
                self.row = ('customer_school_db', 'postgres.customer-project', 1)
            elif 'to_regprocedure' in statement:
                self.row = (True,)
            elif 'to_regclass' in statement:
                self.row = (None,)
            elif 'SELECT 1 FROM public.yenkasa_schema_migrations' in statement:
                self.row = (1,) if params[0] in applied_migrations else None
            elif 'INSERT INTO public.yenkasa_schema_migrations' in statement:
                applied_migrations.add(params[0])
            elif statement.startswith('SELECT table_name FROM information_schema.tables'):
                self.rows = [(name,) for name in required_tables]
            elif statement.startswith('SELECT data_type, character_maximum_length, is_nullable'):
                self.row = ('character varying', 12, 'NO')
            elif statement.startswith('CREATE TABLE IF NOT EXISTS public.yenkasa_schema_migrations'):
                self.row = None
            elif prepare is False:
                self.row = None
        def fetchone(self): return getattr(self, 'row', None)
        def fetchall(self): return getattr(self, 'rows', [])
    class Connection:
        def __enter__(self): return self
        def __exit__(self, *_): return False
        def cursor(self): return Cursor()
        def commit(self): pass
    monkeypatch.setattr('psycopg.connect', lambda *_args, **_kwargs: Connection())
    response = TestClient(app).post('/api/cloud/test', json={
        'projectUrl': 'https://school-project.supabase.co', 'projectRef': 'school-project',
        'databaseHost': 'pooler.supabase.com', 'databasePort': 5432,
        'databaseName': 'customer_school_db', 'databaseUser': 'postgres.customer-project',
        'databasePassword': 'NeverReturned',
    })
    assert response.status_code == 200
    assert response.json() == {'ok': True, 'projectRef': 'school-project', 'databaseName': 'customer_school_db', 'databaseUser': 'postgres.customer-project', 'selectOne': 1, 'schemaAction': 'initialized'}
    assert applied_migrations == {
        '0001_school_cloud', '0002_account_recovery',
        '0003_school_profile_abbreviation', '0004_school_fee_ledger',
        '0005_workspace_identity', '0006_workspace_manifest',
        '0007_school_user_accounts',
    }
    assert 'NeverReturned' not in response.text


def test_untracked_school_account_recovery_is_idempotent(isolated_school_engine):
    from uuid import uuid4
    from app.main import UserAccount, queue_untracked_school_accounts

    account_id = str(uuid4())
    with Session(isolated_school_engine) as session:
        session.add(UserAccount(
            id=account_id, company_id=1, branch_id='',
            username='imported.teacher', full_name='Imported Teacher',
            role='TEACHER', password_hash='existing-hash',
            permissions_json='[]', created_at='2026-12-16T10:52:58+00:00',
        ))
        session.commit()
    with Session(isolated_school_engine) as session:
        assert queue_untracked_school_accounts(session, 1) == 1
        session.commit()
        assert queue_untracked_school_accounts(session, 1) == 0
        entries = session.query(SyncOutboxModel).filter_by(
            entity_type='school_user_account', entity_id=account_id,
        ).all()
        assert len(entries) == 1
        assert entries[0].operation == 'RECOVER_MISSING'
        assert 'existing-hash' not in entries[0].payload_json

def test_branches_require_headquarters_role_and_persist():
    client = TestClient(app)
    payload = {'name': 'Validation Branch', 'code': 'VB', 'location': 'Accra', 'phone': '+233 20 000 0000', 'manager': 'Validation Manager'}
    forbidden = client.post('/api/branches', json=payload)
    assert forbidden.status_code == 403
    created = client.post('/api/branches', json=payload, headers=owner_headers(client))
    assert created.status_code == 200
    assert created.json()['code'] == 'VB'
    assert any(branch['code'] == 'VB' for branch in client.get('/api/branches', headers=owner_headers(client)).json())
    duplicate = client.post('/api/branches', json=payload, headers=owner_headers(client))
    assert duplicate.status_code == 409

def test_owner_can_edit_suspend_reactivate_and_delete_unused_branch():
    client = TestClient(app)
    payload = {
        'name': 'Branch Controls', 'code': 'BCTRL', 'location': 'Accra', 'manager': 'Controls Manager',
        'managerUsername': 'controls.manager', 'managerPassword': 'ControlsPass123',
    }
    forbidden = client.patch('/api/branches/not-authorized', json={
        'name': 'No Auth', 'code': 'NOAUTH', 'location': 'Accra', 'manager': 'No Auth', 'status': 'Active',
    })
    assert forbidden.status_code == 403
    created = client.post('/api/branches', json=payload, headers=owner_headers(client))
    assert created.status_code == 200
    branch = created.json()
    updated = client.patch(f"/api/branches/{branch['id']}", headers=owner_headers(client), json={
        'name': 'Branch Controls Updated', 'code': 'BCTRL2', 'location': 'Tema', 'manager': 'Updated Manager',
        'status': 'Suspended', 'branchType': 'Warehouse Only', 'phone': '+233 20 000 0000',
        'email': 'controls@example.com', 'managerContact': '+233 24 000 0000',
        'managerUsername': 'controls.updated', 'managerPassword': 'NewControlsPass123',
    })
    assert updated.status_code == 200
    assert updated.json()['status'] == 'Suspended'
    assert updated.json()['managerUsername'] == 'controls.updated'
    blocked_login = client.post('/api/auth/login', json={'branchId': branch['id'], 'username': 'controls.manager', 'password': 'ControlsPass123', 'loginRole': 'BRANCH_MANAGER'})
    assert blocked_login.status_code == 401
    reactivated = client.patch(f"/api/branches/{branch['id']}", headers=owner_headers(client), json={
        'name': 'Branch Controls Updated', 'code': 'BCTRL2', 'location': 'Tema', 'manager': 'Updated Manager',
        'status': 'Active', 'branchType': 'Warehouse Only', 'managerUsername': 'controls.updated',
    })
    assert reactivated.status_code == 200
    new_login = client.post('/api/auth/login', json={'branchId': branch['id'], 'username': 'controls.updated', 'password': 'NewControlsPass123', 'loginRole': 'BRANCH_MANAGER'})
    assert new_login.status_code == 200
    deleted = client.delete(f"/api/branches/{branch['id']}", headers=owner_headers(client))
    assert deleted.status_code == 200
    assert all(item['id'] != branch['id'] for item in client.get('/api/branches', headers=owner_headers(client)).json())

def test_company_theme_and_scale_settings_persist():
    client = TestClient(app)
    company = client.get('/api/company').json()
    company.update({'uiTheme': 'dark', 'uiFontScale': 1.1, 'uiIconScale': 0.9, 'uiControlScale': 1.15})
    saved = client.put('/api/company', headers=owner_headers(client), json=company)
    assert saved.status_code == 200
    persisted = client.get('/api/company').json()
    assert persisted['uiTheme'] == 'dark'
    assert persisted['uiFontScale'] == 1.1
    assert persisted['uiIconScale'] == 0.9
    assert persisted['uiControlScale'] == 1.15

def test_branch_authentication_enforces_role_and_branch_manager_staff_scope():
    client = TestClient(app)
    payload = {
        'name': 'Auth Branch', 'code': 'AUTH', 'location': 'Oyarifa', 'manager': 'Auth Manager',
        'managerUsername': 'auth.manager', 'managerPassword': 'ManagerPass123', 'managerRole': 'BRANCH_MANAGER',
        'deviceName': 'AUTH-PC-01', 'activateDevice': True,
    }
    created = client.post('/api/branches', json=payload, headers=owner_headers(client))
    assert created.status_code == 200
    branch_id = created.json()['id']
    assert any(branch['id'] == branch_id for branch in client.get('/api/activated-branches').json())
    wrong_password = client.post('/api/auth/login', json={'branchId': branch_id, 'username': 'auth.manager', 'password': 'wrong-pass', 'loginRole': 'BRANCH_MANAGER'})
    assert wrong_password.status_code == 401
    mismatch = client.post('/api/auth/login', json={'branchId': branch_id, 'username': 'auth.manager', 'password': 'ManagerPass123', 'loginRole': 'SALES_CASHIER'})
    assert mismatch.status_code == 403
    manager_login = client.post('/api/auth/login', json={'branchId': branch_id, 'username': 'auth.manager', 'password': 'ManagerPass123', 'loginRole': 'BRANCH_MANAGER'})
    assert manager_login.status_code == 200
    manager = manager_login.json()
    assert manager['role'] == 'BRANCH_MANAGER'
    assert 'password' not in manager
    staff = client.post('/api/staff', json={'branchId': branch_id, 'username': 'stock.auth', 'fullName': 'Stock Auth', 'email': 'stock@example.com', 'role': 'STOCK_MANAGER', 'password': 'StockPass123'}, headers={'X-User-Id': manager['userId'], 'X-Branch-Id': branch_id})
    assert staff.status_code == 200
    assert 'password' not in staff.json()
    staff_id = staff.json()['id']
    staff_elevate = client.post('/api/staff', json={'branchId': branch_id, 'username': 'owner.try', 'fullName': 'Owner Try', 'role': 'BRANCH_MANAGER', 'password': 'OwnerPass123'}, headers={'X-User-Id': manager['userId'], 'X-Branch-Id': branch_id})
    assert staff_elevate.status_code == 403
    stock_login = client.post('/api/auth/login', json={'branchId': branch_id, 'username': 'stock.auth', 'password': 'StockPass123', 'loginRole': 'STOCK_MANAGER'})
    assert stock_login.status_code == 200
    stock = stock_login.json()
    assert client.post('/api/branch-actions/purchases', headers={'X-User-Id': stock['userId'], 'X-Branch-Id': branch_id}).status_code == 200
    assert client.post('/api/branch-actions/staff_management', headers={'X-User-Id': stock['userId'], 'X-Branch-Id': branch_id}).status_code == 403
    assert client.get('/api/company-users').status_code == 403
    company_users = client.get('/api/company-users', headers=owner_headers(client))
    assert company_users.status_code == 200
    assert any(user['username'] == 'stock.auth' and user['branchName'] == 'Auth Branch' for user in company_users.json())
    assert client.patch(f'/api/staff/{staff_id}', json={'active': False}, headers={'X-User-Id': manager['userId'], 'X-Branch-Id': branch_id}).status_code == 200
    deactivated = client.post('/api/auth/login', json={'branchId': branch_id, 'username': 'stock.auth', 'password': 'StockPass123', 'loginRole': 'STOCK_MANAGER'})
    assert deactivated.status_code == 401

def test_cross_branch_staff_access_is_rejected():
    client = TestClient(app)
    first = client.post('/api/branches', json={'name': 'Isolation One', 'code': 'ISO1', 'location': 'Accra', 'manager': 'Iso One', 'managerUsername': 'iso.one', 'managerPassword': 'IsoPass123'}, headers=owner_headers(client)).json()
    second = client.post('/api/branches', json={'name': 'Isolation Two', 'code': 'ISO2', 'location': 'Tema', 'manager': 'Iso Two', 'managerUsername': 'iso.two', 'managerPassword': 'IsoPass123'}, headers=owner_headers(client)).json()
    manager = client.post('/api/auth/login', json={'branchId': first['id'], 'username': 'iso.one', 'password': 'IsoPass123', 'loginRole': 'BRANCH_MANAGER'}).json()
    cross_branch = client.post('/api/staff', json={'branchId': second['id'], 'username': 'cross.try', 'fullName': 'Cross Try', 'role': 'SALES_CASHIER', 'password': 'CrossPass123'}, headers={'X-User-Id': manager['userId'], 'X-Branch-Id': second['id']})
    assert cross_branch.status_code == 403

def test_device_activation_requires_hq_and_persists_status():
    client = TestClient(app)
    branch = client.post('/api/branches', json={'name': 'Device Branch', 'code': 'DEV1', 'location': 'Accra', 'manager': 'Device Manager', 'managerUsername': 'device.manager', 'managerPassword': 'DevicePass123'}, headers=owner_headers(client)).json()
    assert client.get('/api/devices').status_code == 403
    created = client.post('/api/devices', json={'branchId': branch['id'], 'deviceName': 'DEV-PC-02', 'deviceType': 'macOS', 'validity': 'Permanent'}, headers=owner_headers(client))
    assert created.status_code == 200
    assert created.json()['activationCode'].startswith('YK-')
    revoked = client.patch(f"/api/devices/{created.json()['id']}", json={'active': False}, headers=owner_headers(client))
    assert revoked.status_code == 200
    assert revoked.json()['active'] is False

def test_unactivated_device_bypass_is_development_only_and_audited(monkeypatch):
    client = TestClient(app)
    monkeypatch.setattr(settings, 'app_env', 'development')
    monkeypatch.setattr(settings, 'device_activation_required', False)
    branch = client.post('/api/branches', json={
        'name': 'Development Bypass Branch', 'code': 'DEVBYP', 'location': 'Accra',
        'manager': 'Development Manager', 'managerUsername': 'development.manager',
        'managerPassword': 'DevelopmentPass123',
    }, headers=owner_headers(client)).json()

    selectable = client.get('/api/activated-branches')
    assert selectable.status_code == 200
    selected = next(item for item in selectable.json() if item['id'] == branch['id'])
    assert not selected['deviceId']
    assert selected['deviceActivationRequired'] is False

    bad_login = client.post('/api/auth/login', json={
        'branchId': branch['id'], 'username': 'development.manager',
        'password': 'incorrect', 'loginRole': 'BRANCH_MANAGER',
    })
    assert bad_login.status_code == 401

    for cloud_url in (None, 'postgresql://configured-online-mode'):
        if cloud_url:
            monkeypatch.setenv('CLOUD_DATABASE_URL', cloud_url)
        else:
            monkeypatch.delenv('CLOUD_DATABASE_URL', raising=False)
        login = client.post('/api/auth/login', json={
            'branchId': branch['id'], 'username': 'development.manager',
            'password': 'DevelopmentPass123', 'loginRole': 'BRANCH_MANAGER',
        })
        assert login.status_code == 200
        assert login.json()['deviceActivationBypassed'] is True
        assert 'Development mode' in login.json()['deviceActivationWarning']

    devices = client.get('/api/devices', headers=owner_headers(client)).json()
    assert all(item['branchId'] != branch['id'] for item in devices)
    activity = client.get('/api/owner/activity', headers=owner_headers(client)).json()
    assert any(item['action'] == 'device_activation_bypassed' for item in activity)

def test_production_always_enforces_device_activation_even_if_flag_is_false(monkeypatch):
    client = TestClient(app)
    # Keep this test independent from earlier device-activation tests. The
    # production rule intentionally rejects reusing one installation on a
    # different branch, so the test must use its own stable installation ID.
    monkeypatch.setattr(
        'app.main.get_installation_id',
        lambda _session: 'production-device-activation-test-installation',
    )
    monkeypatch.setattr(settings, 'app_env', 'production')
    monkeypatch.setattr(settings, 'device_activation_required', False)
    branch = client.post('/api/branches', json={
        'name': 'Production Activation Branch', 'code': 'PRODACT', 'location': 'Accra',
        'manager': 'Production Manager', 'managerUsername': 'production.manager',
        'managerPassword': 'ProductionPass123',
    }, headers=owner_headers(client)).json()

    assert all(item['id'] != branch['id'] for item in client.get('/api/activated-branches').json())
    blocked = client.post('/api/auth/login', json={
        'branchId': branch['id'], 'username': 'production.manager',
        'password': 'ProductionPass123', 'loginRole': 'BRANCH_MANAGER',
    })
    assert blocked.status_code == 403

    device = client.post('/api/devices', json={
        'branchId': branch['id'], 'deviceName': 'PROD-PC-01',
        'deviceType': 'Windows', 'validity': 'Permanent',
    }, headers=owner_headers(client)).json()
    wrong_device = client.post('/api/auth/login', json={
        'branchId': branch['id'], 'username': 'production.manager',
        'password': 'ProductionPass123', 'loginRole': 'BRANCH_MANAGER',
        'deviceId': 'not-an-activated-device',
    })
    assert wrong_device.status_code == 403
    allowed = client.post('/api/auth/login', json={
        'branchId': branch['id'], 'username': 'production.manager',
        'password': 'ProductionPass123', 'loginRole': 'BRANCH_MANAGER',
        'deviceId': device['id'],
    })
    assert allowed.status_code == 200
    assert allowed.json()['deviceActivationBypassed'] is False

def test_sales_uses_branch_catalogue_prices_and_company_invoice_template_snapshot():
    client = TestClient(app)
    company = client.get('/api/company').json()
    company['documentTemplates'] = {
        'templateId': 'invoice-test-template', 'templateName': 'Test Company Invoice', 'version': 7,
        'selectedDocument': 'Invoice Template', 'layoutStyle': 'Classic', 'pageSize': 'A4 (210 x 297 mm)',
        'showCompanyLogo': True, 'showCompanyDetails': True, 'showBranchInformation': True,
        'showFooterMessage': True, 'footerMessage': 'Test footer', 'content': {
            'companyName': 'Test Builders', 'branchName': 'Test Branch', 'companyPhone': '', 'companyEmail': '',
            'invoiceNumber': 'TEST-1', 'date': '23 Nov 2026', 'dueDate': '', 'billToName': 'Customer',
            'billToAddress': '', 'billToPhone': '', 'paymentTerms': 'Cash', 'notes': '', 'items': [],
            'discountPercent': '0', 'vatPercent': '15', 'amountPaid': '0',
        }, 'styles': {'headingFontFamily': 'Arial', 'headingFontSize': '20', 'headingColor': '#0B7E34', 'headingBold': True, 'logoWidth': '170', 'logoHeight': '88', 'logoOffsetX': '0', 'logoOffsetY': '0'},
    }
    assert client.put('/api/company', json=company, headers=owner_headers(client)).status_code == 200
    branch = client.post('/api/branches', json={'name': 'Sales Catalog Branch', 'code': 'SALCAT', 'location': 'Accra', 'manager': 'Sales Catalog Manager', 'managerUsername': 'sales.catalog.manager', 'managerPassword': 'SalesCatalogPass123'}, headers=owner_headers(client)).json()
    branch_id = branch['id']
    manager = client.post('/api/auth/login', json={'branchId': branch_id, 'username': 'sales.catalog.manager', 'password': 'SalesCatalogPass123', 'loginRole': 'BRANCH_MANAGER'}).json()
    products = client.get(f'/api/products?branchId={branch_id}', headers={'X-User-Id': manager['userId'], 'X-Branch-Id': branch_id})
    assert products.status_code == 200
    ghacem = next(item for item in products.json() if item['brand'] == 'Ghacem' and item['productType'] == 'Rapid Strength Cement')
    invoice = client.post('/api/sales', headers={'X-User-Id': manager['userId'], 'X-Branch-Id': branch_id}, json={'branchId': branch_id, 'documentType': 'INVOICE', 'customerName': 'Catalog Customer', 'vatPercent': 15, 'items': [{'sku': ghacem['sku'], 'name': 'tampered name', 'quantity': 1, 'unit': 'tampered', 'unitPrice': 1, 'discountPercent': 0}]})
    assert invoice.status_code == 200
    assert invoice.json()['items'][0]['name'] == ghacem['name']
    assert invoice.json()['items'][0]['unitPrice'] == ghacem['price']
    assert invoice.json()['templateId'] == 'invoice-test-template'
    assert invoice.json()['templateVersion'] == 7
    assert client.post('/api/sales', json={'branchId': branch_id, 'documentType': 'INVOICE', 'customerName': 'No Auth', 'items': []}).status_code == 401

def test_sales_rejects_legacy_fallback_sku_and_accepts_real_branch_catalogue_sku():
    client = TestClient(app)
    branch = client.post('/api/branches', headers=owner_headers(client), json={
        'name': 'Catalogue Identifier Branch', 'code': 'CATID', 'location': 'Accra',
        'manager': 'Catalogue Manager', 'managerUsername': 'catalogue.manager',
        'managerPassword': 'CatalogueManager123',
    }).json()
    branch_id = branch['id']
    manager = client.post('/api/auth/login', json={
        'branchId': branch_id, 'username': 'catalogue.manager',
        'password': 'CatalogueManager123', 'loginRole': 'BRANCH_MANAGER',
    }).json()
    headers = {'X-User-Id': manager['userId'], 'X-Branch-Id': branch_id}
    catalogue = client.get(f'/api/products?branchId={branch_id}', headers=headers)
    assert catalogue.status_code == 200
    skus = {item['sku'] for item in catalogue.json()}
    assert 'BLO-HOL-006' in skus
    assert 'BLO-006' not in skus
    valid = client.post('/api/sales', headers=headers, json={
        'branchId': branch_id, 'documentType': 'INVOICE', 'customerName': 'Block Customer',
        'vatPercent': 0, 'items': [{'sku': 'BLO-HOL-006', 'name': 'Hollow Block', 'quantity': 1, 'unit': 'Piece', 'unitPrice': 1, 'discountPercent': 0}],
    })
    assert valid.status_code == 200
    legacy = client.post('/api/sales', headers=headers, json={
        'branchId': branch_id, 'documentType': 'INVOICE', 'customerName': 'Legacy SKU Customer',
        'vatPercent': 0, 'items': [{'sku': 'BLO-006', 'name': 'Hollow Block', 'quantity': 1, 'unit': 'Piece', 'unitPrice': 1, 'discountPercent': 0}],
    })
    assert legacy.status_code == 422
    assert 'not available in this branch catalogue' in legacy.text

def test_separate_branch_roles_receive_only_authorized_permissions():
    client = TestClient(app)
    branch = client.post('/api/branches', json={'name': 'Role Separation Branch', 'code': 'ROLESEP', 'location': 'Accra', 'manager': 'Role Manager', 'managerUsername': 'role.manager', 'managerPassword': 'RoleManagerPass123'}, headers=owner_headers(client)).json()
    branch_id = branch['id']
    manager = client.post('/api/auth/login', json={'branchId': branch_id, 'username': 'role.manager', 'password': 'RoleManagerPass123', 'loginRole': 'BRANCH_MANAGER'}).json()
    created = {}
    for role, username, password in [('SALES_OFFICER', 'role.sales', 'RoleSalesPass123'), ('CASHIER', 'role.cashier', 'RoleCashierPass123'), ('STOCK_MANAGER', 'role.stock', 'RoleStockPass123')]:
        response = client.post('/api/staff', headers={'X-User-Id': manager['userId'], 'X-Branch-Id': branch_id}, json={'branchId': branch_id, 'username': username, 'fullName': username, 'role': role, 'password': password})
        assert response.status_code == 200
        created[role] = client.post('/api/auth/login', json={'branchId': branch_id, 'username': username, 'password': password, 'loginRole': role}).json()
    assert 'sales' in created['SALES_OFFICER']['permissions'] and 'payments' not in created['SALES_OFFICER']['permissions']
    assert 'payments' in created['CASHIER']['permissions'] and 'sales' not in created['CASHIER']['permissions']
    assert 'material_release' in created['STOCK_MANAGER']['permissions'] and 'payments' not in created['STOCK_MANAGER']['permissions']
    assert client.post('/api/branch-actions/payments', headers={'X-User-Id': created['SALES_OFFICER']['userId'], 'X-Branch-Id': branch_id}).status_code == 403
    assert client.post('/api/branch-actions/sales', headers={'X-User-Id': created['CASHIER']['userId'], 'X-Branch-Id': branch_id}).status_code == 403
    assert client.post('/api/branch-actions/material_release', headers={'X-User-Id': created['STOCK_MANAGER']['userId'], 'X-Branch-Id': branch_id}).status_code == 200
    assert client.post('/api/branch-actions/payments', headers={'X-User-Id': created['STOCK_MANAGER']['userId'], 'X-Branch-Id': branch_id}).status_code == 403

def test_branch_manager_can_assign_cashier_and_report_permissions_with_audit_safe_reports():
    client = TestClient(app)
    branch = client.post('/api/branches', json={
        'name': 'Reports Validation Branch', 'code': 'RPTV', 'location': 'Accra',
        'manager': 'Reports Manager', 'managerUsername': 'reports.manager',
        'managerPassword': 'ReportsManagerPass123',
    }, headers=owner_headers(client)).json()
    branch_id = branch['id']
    manager = client.post('/api/auth/login', json={
        'branchId': branch_id, 'username': 'reports.manager',
        'password': 'ReportsManagerPass123', 'loginRole': 'BRANCH_MANAGER',
    }).json()
    manager_headers = {'X-User-Id': manager['userId'], 'X-Branch-Id': branch_id}
    cashier = client.post('/api/staff', headers=manager_headers, json={
        'branchId': branch_id, 'username': 'reports.cashier', 'fullName': 'Reports Cashier',
        'role': 'CASHIER', 'password': 'ReportsCashierPass123',
        'permissions': ['payments', 'receipts', 'payment_reports'],
    })
    assert cashier.status_code == 200
    cashier_id = cashier.json()['id']
    granted = client.patch(f'/api/staff/{cashier_id}', headers=manager_headers, json={
        'role': 'SALES_CASHIER',
        'permissions': ['sales', 'quotations', 'invoices', 'payments', 'receipts', 'payment_reports'],
    })
    assert granted.status_code == 200
    cashier_login = client.post('/api/auth/login', json={
        'branchId': branch_id, 'username': 'reports.cashier',
        'password': 'ReportsCashierPass123', 'loginRole': 'SALES_CASHIER',
    }).json()
    assert 'sales' in cashier_login['permissions']
    assert client.post('/api/branch-actions/sales', headers={'X-User-Id': cashier_id, 'X-Branch-Id': branch_id}).status_code == 200
    sales_only = client.post('/api/staff', headers=manager_headers, json={
        'branchId': branch_id, 'username': 'reports.sales.only', 'fullName': 'Reports Sales Only',
        'role': 'SALES_OFFICER', 'password': 'ReportsSalesOnly123',
    })
    assert sales_only.status_code == 200
    assert client.get(f'/api/reports/cashier-summary?branchId={branch_id}&startDate=2000-01-01&endDate=2999-12-31', headers={'X-User-Id': sales_only.json()['id'], 'X-Branch-Id': branch_id}).status_code == 403

    product = client.get(f'/api/products?branchId={branch_id}', headers=manager_headers).json()[0]
    invoice = client.post('/api/sales', headers=manager_headers, json={
        'branchId': branch_id, 'documentType': 'INVOICE', 'customerName': 'Reports Customer',
        'vatPercent': 0, 'items': [{'sku': product['sku'], 'name': product['name'], 'quantity': 1,
        'unit': product['unit'], 'unitPrice': product['price'], 'discountPercent': 0}],
    }).json()
    payment = client.post('/api/payments', headers={'X-User-Id': cashier_id, 'X-Branch-Id': branch_id}, json={
        'branchId': branch_id, 'saleId': invoice['id'], 'amount': invoice['total'],
        'method': 'CASH', 'idempotencyKey': 'reports-validation-payment',
    })
    assert payment.status_code == 200
    summary = client.get(f'/api/reports/cashier-summary?branchId={branch_id}&startDate=2000-01-01&endDate=2999-12-31', headers={'X-User-Id': manager['userId'], 'X-Branch-Id': branch_id})
    assert summary.status_code == 200
    assert summary.json()['totalTransactions'] >= 1
    day = payment.json()['payment']['createdAt'][:10]
    transactions = client.get(f'/api/reports/cashier-transactions?branchId={branch_id}&date={day}', headers={'X-User-Id': manager['userId'], 'X-Branch-Id': branch_id})
    assert transactions.status_code == 200
    row = next(item for item in transactions.json()['transactions'] if item['id'] == payment.json()['payment']['id'])
    details = client.get(f"/api/reports/transactions/{row['id']}?branchId={branch_id}", headers=manager_headers)
    assert details.status_code == 200
    assert details.json()['invoice']['customerName'] == 'Reports Customer'
    assert details.json()['invoice']['items'][0]['name'] == product['name']

def test_customers_are_branch_scoped_and_available_to_cashier_not_sales_officer():
    client = TestClient(app)
    branch = client.post('/api/branches', json={
        'name': 'Customer Validation Branch', 'code': 'CUSTV', 'location': 'Accra',
        'manager': 'Customer Manager', 'managerUsername': 'customer.manager',
        'managerPassword': 'CustomerManagerPass123',
    }, headers=owner_headers(client)).json()
    branch_id = branch['id']
    manager = client.post('/api/auth/login', json={
        'branchId': branch_id, 'username': 'customer.manager',
        'password': 'CustomerManagerPass123', 'loginRole': 'BRANCH_MANAGER',
    }).json()
    manager_headers = {'X-User-Id': manager['userId'], 'X-Branch-Id': branch_id}
    cashier = client.post('/api/staff', headers=manager_headers, json={
        'branchId': branch_id, 'username': 'customer.cashier', 'fullName': 'Customer Cashier',
        'role': 'CASHIER', 'password': 'CustomerCashierPass123',
    }).json()
    sales = client.post('/api/staff', headers=manager_headers, json={
        'branchId': branch_id, 'username': 'customer.sales', 'fullName': 'Customer Sales',
        'role': 'SALES_OFFICER', 'password': 'CustomerSalesPass123',
    }).json()
    customer = client.post('/api/customers', headers=manager_headers, json={
        'branchId': branch_id, 'name': 'Customer Validation Ltd', 'phone': '+233 20 000 0000',
        'email': 'customer.validation@example.com', 'customerType': 'Business', 'creditLimit': 1000,
    })
    assert customer.status_code == 200
    cashier_headers = {'X-User-Id': cashier['id'], 'X-Branch-Id': branch_id}
    assert client.get(f'/api/customers?branchId={branch_id}', headers=cashier_headers).status_code == 200
    assert client.patch(f"/api/customers/{customer.json()['id']}", headers=cashier_headers, json={**customer.json(), 'branchId': branch_id, 'name': 'Customer Validation Updated'}).status_code == 200
    sales_headers = {'X-User-Id': sales['id'], 'X-Branch-Id': branch_id}
    assert client.get(f'/api/customers?branchId={branch_id}', headers=sales_headers).status_code == 403
    deactivated = client.delete(f"/api/customers/{customer.json()['id']}?branchId={branch_id}", headers=cashier_headers)
    assert deactivated.status_code == 200

def test_owner_can_manage_individual_permissions_and_custom_roles():
    client = TestClient(app)
    owner = owner_headers(client)
    branch = client.post('/api/branches', headers=owner, json={
        'name': 'Owner Permissions Branch', 'code': 'OPERM', 'location': 'Accra',
        'manager': 'Owner Permissions Manager', 'managerUsername': 'owner.permissions.manager',
        'managerPassword': 'OwnerPermissions123',
    }).json()
    created = client.post('/api/company-users', headers=owner, json={
        'branchId': branch['id'], 'username': 'owner.permissions.cashier', 'fullName': 'Owner Permissions Cashier',
        'email': 'permissions.cashier@example.com', 'role': 'CASHIER', 'password': 'CashierPermissions123',
        'permissions': ['invoice_view', 'payments', 'receipts'],
    })
    assert created.status_code == 200
    user = created.json()
    assert user['branchName'] == 'Owner Permissions Branch'
    changed = client.patch(f"/api/company-users/{user['id']}", headers=owner, json={
        'permissions': ['invoice_view'], 'active': True,
    })
    assert changed.status_code == 200
    assert changed.json()['permissions'] == ['invoice_view']
    login = client.post('/api/auth/login', json={
        'branchId': branch['id'], 'username': 'owner.permissions.cashier',
        'password': 'CashierPermissions123', 'loginRole': 'CASHIER',
    })
    assert login.status_code == 200
    assert login.json()['permissions'] == ['invoice_view']
    assert client.post('/api/branch-actions/payments', headers={'X-User-Id': user['id'], 'X-Branch-Id': branch['id']}).status_code == 403
    custom = client.post('/api/roles', headers=owner, json={
        'name': 'Read Only Cashier', 'description': 'Can view invoices without collecting payments',
        'permissions': ['invoice_view'],
    })
    assert custom.status_code == 200
    assert custom.json()['name'] == 'Read Only Cashier'
    assert any(role['name'] == 'Read Only Cashier' for role in client.get('/api/roles', headers=owner).json())
    deactivated = client.patch(f"/api/company-users/{user['id']}", headers=owner, json={'active': False})
    assert deactivated.status_code == 200
    assert client.post('/api/auth/login', json={
        'branchId': branch['id'], 'username': 'owner.permissions.cashier',
        'password': 'CashierPermissions123', 'loginRole': 'CASHIER',
    }).status_code == 401
    assert client.get('/api/company-audit-log', headers=owner).json()
    assert deactivated.json()['active'] is False

def test_permission_registry_grant_and_revoke_matrix_and_manager_delegation_boundary():
    from app.main import ASSIGNABLE_PERMISSIONS

    client = TestClient(app)
    owner = owner_headers(client)
    branch = client.post('/api/branches', headers=owner, json={
        'name': 'Permission Matrix Branch', 'code': 'PMAT', 'location': 'Accra',
        'manager': 'Permission Matrix Manager', 'managerUsername': 'permission.matrix.manager',
        'managerPassword': 'PermissionMatrixManager123',
    }).json()
    manager = client.post('/api/auth/login', json={
        'branchId': branch['id'], 'username': 'permission.matrix.manager',
        'password': 'PermissionMatrixManager123', 'loginRole': 'BRANCH_MANAGER',
    }).json()
    manager_headers = {'X-User-Id': manager['userId'], 'X-Branch-Id': branch['id']}
    restricted = client.post('/api/staff', headers=manager_headers, json={
        'branchId': branch['id'], 'username': 'permission.matrix.cashier', 'fullName': 'Permission Matrix Cashier',
        'role': 'CASHIER', 'password': 'PermissionMatrixCashier123', 'permissions': ['system_settings'],
    })
    assert restricted.status_code == 422
    user = client.post('/api/company-users', headers=owner, json={
        'branchId': branch['id'], 'username': 'permission.matrix.user', 'fullName': 'Permission Matrix User',
        'role': 'SALES_CASHIER', 'password': 'PermissionMatrixUser123', 'permissions': sorted(ASSIGNABLE_PERMISSIONS),
    }).json()
    login = client.post('/api/auth/login', json={
        'branchId': branch['id'], 'username': 'permission.matrix.user',
        'password': 'PermissionMatrixUser123', 'loginRole': 'SALES_CASHIER',
    }).json()
    assert set(login['permissions']) == ASSIGNABLE_PERMISSIONS
    for permission in sorted(ASSIGNABLE_PERMISSIONS):
        assert client.post(f'/api/branch-actions/{permission}', headers={'X-User-Id': user['id'], 'X-Branch-Id': branch['id']}).status_code == 200
    revoked = client.patch(f"/api/company-users/{user['id']}", headers=owner, json={'permissions': []})
    assert revoked.status_code == 200
    relogin = client.post('/api/auth/login', json={
        'branchId': branch['id'], 'username': 'permission.matrix.user',
        'password': 'PermissionMatrixUser123', 'loginRole': 'SALES_CASHIER',
    }).json()
    assert relogin['permissions'] == []
    for permission in sorted(ASSIGNABLE_PERMISSIONS):
        assert client.post(f'/api/branch-actions/{permission}', headers={'X-User-Id': user['id'], 'X-Branch-Id': branch['id']}).status_code == 403

def test_branch_manager_controls_sync_settings_and_owner_sees_branch_status(monkeypatch):
    monkeypatch.delenv('DATABASE_URL', raising=False)
    monkeypatch.delenv('SYNC_BACKEND_URL', raising=False)
    client = TestClient(app)
    branch = client.post('/api/branches', json={
        'name': 'Sync Validation Branch', 'code': 'SYNCV', 'location': 'Accra',
        'manager': 'Sync Manager', 'managerUsername': 'sync.manager',
        'managerPassword': 'SyncManagerPass123',
    }, headers=owner_headers(client)).json()
    branch_id = branch['id']
    manager = client.post('/api/auth/login', json={
        'branchId': branch_id, 'username': 'sync.manager',
        'password': 'SyncManagerPass123', 'loginRole': 'BRANCH_MANAGER',
    }).json()
    headers = {'X-User-Id': manager['userId'], 'X-Branch-Id': branch_id}

    initial = client.get(f'/api/sync/status?branchId={branch_id}', headers=headers)
    assert initial.status_code == 200
    assert initial.json()['syncState'] == 'NEVER_SYNCED'
    disabled = client.put('/api/sync/settings', headers=headers, json={
        'branchId': branch_id, 'onlineEnabled': False,
        'autoSyncEnabled': False, 'intervalMinutes': 30,
    })
    assert disabled.status_code == 200
    assert disabled.json()['onlineEnabled'] is False
    offline_run = client.post('/api/sync/run', headers=headers, json={'branchId': branch_id})
    assert offline_run.status_code == 200
    assert offline_run.json()['syncState'] == 'OFFLINE'
    assert offline_run.json()['synced'] is False

    enabled = client.put('/api/sync/settings', headers=headers, json={
        'branchId': branch_id, 'onlineEnabled': True,
        'autoSyncEnabled': True, 'intervalMinutes': 15,
    })
    assert enabled.status_code == 200
    cloud_run = client.post('/api/sync/run', headers=headers, json={'branchId': branch_id})
    assert cloud_run.status_code == 200
    assert cloud_run.json()['syncState'] == 'CLOUD_NOT_CONFIGURED'

    sales_staff = client.post('/api/staff', headers=headers, json={
        'branchId': branch_id, 'username': 'sync.sales', 'fullName': 'Sync Sales',
        'role': 'SALES_OFFICER', 'password': 'SyncSalesPass123',
    }).json()
    denied = client.get(f'/api/sync/status?branchId={branch_id}', headers={
        'X-User-Id': sales_staff['id'], 'X-Branch-Id': branch_id,
    })
    assert denied.status_code == 403

    activity = client.get('/api/owner/activity', headers=owner_headers(client))
    assert activity.status_code == 200
    sync_rows = [row for row in activity.json() if row['activityType'] == 'Branch Sync' and branch['name'] in row['details']]
    assert sync_rows
    assert 'Cloud Not Configured' in sync_rows[0]['details']

def test_configured_cloud_database_is_reflected_in_sync_status(monkeypatch):
    monkeypatch.setenv('CLOUD_DATABASE_URL', 'postgresql://configured-cloud.example/postgres')
    client = TestClient(app)
    branch = client.post('/api/branches', json={
        'name': 'Configured Cloud Branch', 'code': 'CLOUDV', 'location': 'Accra',
        'manager': 'Cloud Manager', 'managerUsername': 'cloud.manager',
        'managerPassword': 'CloudManagerPass123',
    }, headers=owner_headers(client)).json()
    manager = client.post('/api/auth/login', json={
        'branchId': branch['id'], 'username': 'cloud.manager',
        'password': 'CloudManagerPass123', 'loginRole': 'BRANCH_MANAGER',
    }).json()
    headers = {'X-User-Id': manager['userId'], 'X-Branch-Id': branch['id']}
    result = client.post('/api/sync/run', headers=headers, json={'branchId': branch['id']})
    assert result.status_code == 200
    assert result.json()['syncState'] == 'CLOUD_READY'
    assert 'CLOUD_NOT_CONFIGURED' not in result.text

def test_cashier_payment_workflow_is_branch_scoped_and_idempotent():
    client = TestClient(app)
    branch = client.post('/api/branches', json={
        'name': 'Cashier Workflow Branch', 'code': 'CASHWF', 'location': 'Accra',
        'manager': 'Cashier Workflow Manager', 'managerUsername': 'cash.workflow.manager',
        'managerPassword': 'CashWorkflowManager123',
    }, headers=owner_headers(client)).json()
    branch_id = branch['id']
    manager = client.post('/api/auth/login', json={
        'branchId': branch_id, 'username': 'cash.workflow.manager',
        'password': 'CashWorkflowManager123', 'loginRole': 'BRANCH_MANAGER',
    }).json()
    cashier = client.post('/api/staff', headers={
        'X-User-Id': manager['userId'], 'X-Branch-Id': branch_id,
    }, json={
        'branchId': branch_id, 'username': 'cash.workflow.cashier',
        'fullName': 'Cash Workflow Cashier', 'role': 'CASHIER',
        'password': 'CashWorkflowCashier123',
    }).json()
    cashier_login = client.post('/api/auth/login', json={
        'branchId': branch_id, 'username': 'cash.workflow.cashier',
        'password': 'CashWorkflowCashier123', 'loginRole': 'CASHIER',
    }).json()
    products = client.get(f'/api/products?branchId={branch_id}', headers={
        'X-User-Id': manager['userId'], 'X-Branch-Id': branch_id,
    }).json()
    product = products[0]
    invoice = client.post('/api/sales', headers={
        'X-User-Id': manager['userId'], 'X-Branch-Id': branch_id,
    }, json={
        'branchId': branch_id, 'documentType': 'INVOICE',
        'customerName': 'Cash Workflow Customer', 'vatPercent': 0,
        'items': [{'sku': product['sku'], 'name': product['name'], 'quantity': 1,
                   'unit': product['unit'], 'unitPrice': product['price'], 'discountPercent': 0}],
    })
    assert invoice.status_code == 200
    invoice_data = invoice.json()
    assert invoice_data['paymentStatus'] == 'UNPAID'
    assert invoice_data['fulfilmentStatus'] == 'AWAITING_PAYMENT'
    assert client.get(f'/api/cashier/invoices?branchId={branch_id}', headers={
        'X-User-Id': cashier_login['userId'], 'X-Branch-Id': branch_id,
    }).status_code == 200
    assert client.get(f'/api/sales?branchId={branch_id}', headers={
        'X-User-Id': cashier_login['userId'], 'X-Branch-Id': branch_id,
    }).status_code == 403

    payment_payload = {
        'branchId': branch_id, 'saleId': invoice_data['id'],
        'amount': invoice_data['total'], 'method': 'CASH',
        'idempotencyKey': 'cash-workflow-payment-1',
    }
    payment = client.post('/api/payments', headers={
        'X-User-Id': cashier_login['userId'], 'X-Branch-Id': branch_id,
    }, json=payment_payload)
    assert payment.status_code == 200
    payment_data = payment.json()
    assert payment_data['payment']['verificationStatus'] == 'VERIFIED'
    assert payment_data['receipt']['receiptNumber'].startswith('CASHWF-RCP-')
    assert payment_data['invoice']['paymentStatus'] == 'PAID'
    assert payment_data['invoice']['fulfilmentStatus'] == 'AWAITING_RELEASE'
    duplicate = client.post('/api/payments', headers={
        'X-User-Id': cashier_login['userId'], 'X-Branch-Id': branch_id,
    }, json=payment_payload)
    assert duplicate.status_code == 200
    assert duplicate.json()['payment']['id'] == payment_data['payment']['id']
    already_paid = client.post('/api/payments', headers={
        'X-User-Id': cashier_login['userId'], 'X-Branch-Id': branch_id,
    }, json={**payment_payload, 'idempotencyKey': 'cash-workflow-paid-again'})
    assert already_paid.status_code == 409
    payment_history = client.get(f'/api/payments/history?branchId={branch_id}', headers={
        'X-User-Id': cashier_login['userId'], 'X-Branch-Id': branch_id,
    })
    assert payment_history.status_code == 200
    history_row = next(row for row in payment_history.json() if row['id'] == payment_data['payment']['id'])
    assert history_row['invoiceNumber'] == invoice_data['saleNumber']
    assert history_row['customerName'] == 'Cash Workflow Customer'
    assert history_row['cashierName'] == 'Cash Workflow Cashier'
    assert client.post('/api/payments', headers={
        'X-User-Id': cashier_login['userId'], 'X-Branch-Id': branch_id,
    }, json={**payment_payload, 'idempotencyKey': 'cash-workflow-overpay', 'amount': 1}).status_code == 409

    sales_officer = client.post('/api/staff', headers={
        'X-User-Id': manager['userId'], 'X-Branch-Id': branch_id,
    }, json={
        'branchId': branch_id, 'username': 'cash.workflow.sales',
        'fullName': 'Cash Workflow Sales', 'role': 'SALES_OFFICER',
        'password': 'CashWorkflowSales123',
    }).json()
    assert client.post('/api/payments', headers={
        'X-User-Id': sales_officer['id'], 'X-Branch-Id': branch_id,
    }, json=payment_payload).status_code == 403

    second_invoice = client.post('/api/sales', headers={
        'X-User-Id': manager['userId'], 'X-Branch-Id': branch_id,
    }, json={
        'branchId': branch_id, 'documentType': 'INVOICE',
        'customerName': 'Electronic Workflow Customer', 'vatPercent': 0,
        'items': [{'sku': product['sku'], 'name': product['name'], 'quantity': 1,
                   'unit': product['unit'], 'unitPrice': product['price'], 'discountPercent': 0}],
    }).json()
    pending = client.post('/api/payments', headers={
        'X-User-Id': cashier_login['userId'], 'X-Branch-Id': branch_id,
    }, json={
        'branchId': branch_id, 'saleId': second_invoice['id'],
        'amount': second_invoice['total'], 'method': 'MOBILE_MONEY',
        'reference': 'MOMO-VALIDATION-001', 'idempotencyKey': 'momo-workflow-payment-1',
    })
    assert pending.status_code == 200
    assert pending.json()['payment']['verificationStatus'] == 'PENDING_VERIFICATION'
    assert pending.json()['invoice']['paymentStatus'] == 'UNPAID'
    verified = client.post(f"/api/payments/{pending.json()['payment']['id']}/verify", headers={
        'X-User-Id': cashier_login['userId'], 'X-Branch-Id': branch_id,
    }, json={'evidenceNote': 'Validation provider confirmation reviewed by cashier'})
    assert verified.status_code == 200
    assert verified.json()['payment']['verificationStatus'] == 'VERIFIED_MANUAL'
    assert verified.json()['invoice']['paymentStatus'] == 'PAID'

    release_candidates = client.get(f'/api/material-release/invoices?branchId={branch_id}', headers={
        'X-User-Id': manager['userId'], 'X-Branch-Id': branch_id,
    })
    assert release_candidates.status_code == 200
    first_release_invoice = next(item for item in release_candidates.json() if item['id'] == invoice_data['id'])
    release = client.post('/api/material-releases', headers={
        'X-User-Id': manager['userId'], 'X-Branch-Id': branch_id,
    }, json={
        'branchId': branch_id, 'saleId': invoice_data['id'],
        'items': [{'sku': product['sku'], 'quantity': 1}],
    })
    assert release.status_code == 200
    assert release.json()['release']['status'] == 'RELEASED'
    assert release.json()['invoice']['fulfilmentStatus'] == 'RELEASED'
    duplicate_release = client.post('/api/material-releases', headers={
        'X-User-Id': manager['userId'], 'X-Branch-Id': branch_id,
    }, json={
        'branchId': branch_id, 'saleId': invoice_data['id'],
        'items': [{'sku': product['sku'], 'quantity': 1}],
    })
    assert duplicate_release.status_code == 409
    assert first_release_invoice['receiptNumber'].startswith('CASHWF-RCP-')

def test_phase1_industry_profile_and_manufacturing_roles_persist_and_enforce():
    client = TestClient(app)
    payload = {
        'registeredName': 'Phase One Block Factory Ltd', 'tradingName': 'Phase One Blocks',
        'category': 'Manufacturing', 'email': 'phase1@example.com', 'phone': '+233 20 555 0101',
        'country': 'Ghana', 'address': 'Accra', 'currency': 'GHS', 'timezone': 'Africa/Accra',
        'brandColor': '#0B2D6B', 'industryProfile': 'BLOCK_FACTORY_MANUFACTURING',
        'logoRef': '', 'secondaryColor': '#F7B500', 'accentColor': '#D7263D',
        'showLogoReceipts': True, 'showLogoInvoices': True, 'useBrandColours': True,
    }
    saved = client.put('/api/company', headers=owner_headers(client), json=payload)
    assert saved.status_code == 200
    assert saved.json()['industryProfile'] == 'BLOCK_FACTORY_MANUFACTURING'
    assert client.get('/api/company').json()['industryProfile'] == 'BLOCK_FACTORY_MANUFACTURING'
    invalid = client.put('/api/company', headers=owner_headers(client), json={**payload, 'industryProfile': 'UNSUPPORTED_PROFILE'})
    assert invalid.status_code == 422
    branch = client.post('/api/branches', headers=owner_headers(client), json={
        'name': 'Phase One Factory Branch', 'code': 'P1FACT', 'location': 'Accra',
        'manager': 'Phase One Manager', 'managerUsername': 'phase1.manager',
        'managerPassword': 'PhaseOneManager123', 'managerRole': 'BRANCH_MANAGER',
    })
    assert branch.status_code == 200
    branch_id = branch.json()['id']
    manager = client.post('/api/auth/login', json={
        'branchId': branch_id, 'username': 'phase1.manager',
        'password': 'PhaseOneManager123', 'loginRole': 'BRANCH_MANAGER',
    }).json()
    production = client.post('/api/staff', headers={'X-User-Id': manager['userId'], 'X-Branch-Id': branch_id}, json={
        'branchId': branch_id, 'username': 'phase1.production', 'fullName': 'Phase One Production',
        'role': 'PRODUCTION_MANAGER', 'password': 'PhaseOneProduction123',
    })
    assert production.status_code == 200
    production_login = client.post('/api/auth/login', json={
        'branchId': branch_id, 'username': 'phase1.production',
        'password': 'PhaseOneProduction123', 'loginRole': 'PRODUCTION_MANAGER',
    })
    assert production_login.status_code == 200
    assert {'production_view', 'formula_manage', 'manufacturing_costs'}.issubset(set(production_login.json()['permissions']))
    roles = client.get('/api/roles', headers=owner_headers(client)).json()
    assert any(role['id'] == 'PRODUCTION_MANAGER' for role in roles)

def test_phase2_inventory_classes_movements_permissions_and_non_sellable_stock():
    client = TestClient(app)
    branch = client.post('/api/branches', headers=owner_headers(client), json={
        'name': 'Phase Two Inventory Branch', 'code': 'P2INV', 'location': 'Accra',
        'manager': 'Phase Two Manager', 'managerUsername': 'phase2.manager',
        'managerPassword': 'PhaseTwoManager123', 'managerRole': 'BRANCH_MANAGER',
    })
    assert branch.status_code == 200
    branch_id = branch.json()['id']
    manager = client.post('/api/auth/login', json={
        'branchId': branch_id, 'username': 'phase2.manager', 'password': 'PhaseTwoManager123', 'loginRole': 'BRANCH_MANAGER',
    }).json()
    headers = {'X-User-Id': manager['userId'], 'X-Branch-Id': branch_id}
    raw = client.post('/api/products', headers=headers, json={
        'branchId': branch_id, 'sku': 'RAW-CEMENT-P2', 'name': 'Phase Two Cement', 'category': 'Raw Materials',
        'unit': 'Bag', 'stock': 10, 'price': 0, 'purchaseCost': 5, 'reorderLevel': 5,
        'inventoryClass': 'RAW_MATERIAL', 'supplier': 'Test Supplier',
    })
    wip = client.post('/api/products', headers=headers, json={
        'branchId': branch_id, 'sku': 'WIP-BLOCK-P2', 'name': 'Blocks Awaiting Curing', 'category': 'Blocks',
        'unit': 'Piece', 'stock': 2, 'price': 0, 'inventoryClass': 'WORK_IN_PROGRESS', 'processingStage': 'CURING',
    })
    finished = client.post('/api/products', headers=headers, json={
        'branchId': branch_id, 'sku': 'FG-BLOCK-P2', 'name': 'Approved 6-inch Blocks', 'category': 'Finished Goods',
        'unit': 'Piece', 'stock': 3, 'price': 8, 'purchaseCost': 4, 'inventoryClass': 'FINISHED_GOOD',
    })
    assert raw.status_code == wip.status_code == finished.status_code == 200
    assert client.get(f'/api/products?branchId={branch_id}&inventoryClass=RAW_MATERIAL', headers=headers).json()[0]['inventoryClass'] == 'RAW_MATERIAL'
    assert client.get(f'/api/products?branchId={branch_id}&inventoryClass=WORK_IN_PROGRESS', headers=headers).json()[0]['inventoryClass'] == 'WORK_IN_PROGRESS'
    received = client.post('/api/purchases', headers=headers, json={
        'branchId': branch_id, 'supplier': 'Test Supplier', 'purchaseDate': '2026-11-26',
        'items': [{'sku': 'RAW-CEMENT-P2', 'name': 'Phase Two Cement', 'quantity': 4, 'unit': 'Bag', 'unitCost': 6}],
    })
    assert received.status_code == 200
    movements = client.get(f'/api/inventory/movements?branchId={branch_id}&sku=RAW-CEMENT-P2', headers=headers)
    assert movements.status_code == 200
    assert any(row['movementType'] == 'PURCHASE_RECEIVING' and row['newBalance'] == 14 for row in movements.json())
    assert client.patch('/api/products/RAW-CEMENT-P2/stock', headers=headers, json={'branchId': branch_id, 'quantity': -20, 'reason': 'Invalid count'}).status_code == 422
    raw_sale = client.post('/api/sales', headers=headers, json={'branchId': branch_id, 'documentType': 'INVOICE', 'customerName': 'Raw Test', 'vatPercent': 0, 'items': [{'sku': 'RAW-CEMENT-P2', 'name': 'Phase Two Cement', 'quantity': 1, 'unit': 'Bag', 'unitPrice': 0, 'discountPercent': 0}]})
    wip_sale = client.post('/api/sales', headers=headers, json={'branchId': branch_id, 'documentType': 'INVOICE', 'customerName': 'WIP Test', 'vatPercent': 0, 'items': [{'sku': 'WIP-BLOCK-P2', 'name': 'Blocks Awaiting Curing', 'quantity': 1, 'unit': 'Piece', 'unitPrice': 0, 'discountPercent': 0}]})
    assert raw_sale.status_code == wip_sale.status_code == 422
    finished_sale = client.post('/api/sales', headers=headers, json={'branchId': branch_id, 'documentType': 'INVOICE', 'customerName': 'Finished Test', 'vatPercent': 0, 'items': [{'sku': 'FG-BLOCK-P2', 'name': 'Approved 6-inch Blocks', 'quantity': 1, 'unit': 'Piece', 'unitPrice': 8, 'discountPercent': 0}]})
    assert finished_sale.status_code == 200
    config = client.post('/api/inventory/configurations', headers=headers, json={'branchId': branch_id, 'configType': 'UNIT', 'name': 'Truckload P2', 'baseUnit': 'Bag', 'conversionFactor': 50})
    assert config.status_code == 200
    assert any(row['name'] == 'Truckload P2' for row in client.get(f'/api/inventory/configurations?branchId={branch_id}', headers=headers).json())

def test_phase3_manufacturing_formula_batch_confirmation_wip_and_reversal_are_atomic():
    client = TestClient(app)
    branch = client.post('/api/branches', headers=owner_headers(client), json={
        'name': 'Phase Three Factory Branch', 'code': 'P3FACT', 'location': 'Accra',
        'manager': 'Phase Three Manager', 'managerUsername': 'phase3.manager',
        'managerPassword': 'PhaseThreeManager123', 'managerRole': 'BRANCH_MANAGER',
    }).json()
    branch_id = branch['id']
    manager = client.post('/api/auth/login', json={
        'branchId': branch_id, 'username': 'phase3.manager', 'password': 'PhaseThreeManager123', 'loginRole': 'BRANCH_MANAGER',
    }).json()
    headers = {'X-User-Id': manager['userId'], 'X-Branch-Id': branch_id}
    catalogue = client.get(f'/api/products?branchId={branch_id}', headers=headers).json()
    output = next(item for item in catalogue if item['sku'] == 'BLO-HOL-006')
    for material in [
        {'sku': 'P3-CEM', 'name': 'Phase 3 Cement', 'unit': 'Bag', 'stock': 100, 'purchaseCost': 10},
        {'sku': 'P3-SAND', 'name': 'Phase 3 Sand', 'unit': 'Cubic metre', 'stock': 20, 'purchaseCost': 25},
    ]:
        created = client.post('/api/products', headers=headers, json={
            'branchId': branch_id, 'sku': material['sku'], 'name': material['name'], 'category': 'Raw Materials',
            'unit': material['unit'], 'stock': material['stock'], 'price': 0, 'purchaseCost': material['purchaseCost'], 'inventoryClass': 'RAW_MATERIAL',
        })
        assert created.status_code == 200
    formula = client.post('/api/production/formulas', headers=headers, json={
        'branchId': branch_id, 'formulaRef': 'P3-FORM-001', 'name': 'Standard 6-inch block mix', 'outputSku': output['sku'],
        'version': 1, 'expectedOutput': 400, 'outputUnit': 'Piece', 'items': [
            {'materialSku': 'P3-CEM', 'quantity': 10, 'unit': 'Bag'}, {'materialSku': 'P3-SAND', 'quantity': 2, 'unit': 'Cubic metre'},
        ], 'active': True,
    })
    assert formula.status_code == 200
    batch = client.post('/api/production/batches', headers=headers, json={
        'branchId': branch_id, 'productionDate': '2026-11-27', 'outputSku': output['sku'], 'formulaId': formula.json()['id'],
        'expectedOutput': 400, 'actualOutput': 390, 'rejectedOutput': 10, 'actualItems': [
            {'materialSku': 'P3-CEM', 'quantity': 10, 'unit': 'Bag'}, {'materialSku': 'P3-SAND', 'quantity': 2, 'unit': 'Cubic metre'},
        ],
    })
    assert batch.status_code == 200 and batch.json()['status'] == 'DRAFT'
    confirmed = client.post(f"/api/production/batches/{batch.json()['id']}/confirm?branchId={branch_id}", headers=headers)
    assert confirmed.status_code == 200 and confirmed.json()['status'] == 'WORK_IN_PROGRESS'
    assert confirmed.json()['wipOutput'] == 380
    raw = client.get(f'/api/products?branchId={branch_id}&inventoryClass=RAW_MATERIAL', headers=headers).json()
    assert next(item for item in raw if item['sku'] == 'P3-CEM')['stock'] == 90
    assert next(item for item in raw if item['sku'] == 'P3-SAND')['stock'] == 18
    wip = client.get(f'/api/products?branchId={branch_id}&inventoryClass=WORK_IN_PROGRESS', headers=headers).json()
    assert next(item for item in wip if item['productionBatchRef'] == confirmed.json()['batchNumber'])['stock'] == 380
    repeated = client.post(f"/api/production/batches/{batch.json()['id']}/confirm?branchId={branch_id}", headers=headers)
    assert repeated.status_code == 200 and repeated.json()['wipOutput'] == 380
    historical_edit = client.patch(f"/api/production/formulas/{formula.json()['id']}", headers=headers, json={
        'branchId': branch_id, 'formulaRef': 'P3-FORM-001', 'name': 'Changed historical formula', 'outputSku': output['sku'], 'version': 1,
        'expectedOutput': 400, 'outputUnit': 'Piece', 'items': [{'materialSku': 'P3-CEM', 'quantity': 9, 'unit': 'Bag'}, {'materialSku': 'P3-SAND', 'quantity': 2, 'unit': 'Cubic metre'}], 'active': True,
    })
    assert historical_edit.status_code == 409
    wip_sale = client.post('/api/sales', headers=headers, json={'branchId': branch_id, 'documentType': 'INVOICE', 'customerName': 'WIP Buyer', 'items': [{'sku': confirmed.json()['outputs'][0]['outputSku'], 'name': 'tamper', 'quantity': 1, 'unit': 'Piece', 'unitPrice': 1, 'discountPercent': 0}]})
    assert wip_sale.status_code == 422
    reversed_batch = client.post(f"/api/production/batches/{batch.json()['id']}/reverse?branchId={branch_id}", headers=headers, json={'reason': 'Correction test'})
    assert reversed_batch.status_code == 200 and reversed_batch.json()['status'] == 'REVERSED'
    raw_after = client.get(f'/api/products?branchId={branch_id}&inventoryClass=RAW_MATERIAL', headers=headers).json()
    assert next(item for item in raw_after if item['sku'] == 'P3-CEM')['stock'] == 100
    assert next(item for item in raw_after if item['sku'] == 'P3-SAND')['stock'] == 20
    sales_user = client.post('/api/staff', headers=headers, json={'branchId': branch_id, 'username': 'phase3.sales', 'fullName': 'Phase 3 Sales', 'role': 'SALES_OFFICER', 'password': 'PhaseThreeSales123'}).json()
    forbidden = client.post('/api/production/formulas', headers={'X-User-Id': sales_user['id'], 'X-Branch-Id': branch_id}, json={'branchId': branch_id, 'name': 'Forbidden', 'outputSku': output['sku'], 'version': 1, 'expectedOutput': 1, 'outputUnit': 'Piece', 'items': [{'materialSku': 'P3-CEM', 'quantity': 1, 'unit': 'Bag'}]})
    assert forbidden.status_code == 403

def test_school_profile_setup_persists_progress_and_sync_outbox_without_student_telemetry():
    client = TestClient(app)
    headers = owner_headers(client)
    company = client.get('/api/company').json() or {
        'registeredName': 'Validation Holdings', 'tradingName': 'Validation Holdings', 'category': 'Education',
        'email': 'owner@validation.example', 'phone': '+233 20 000 0000', 'country': 'Ghana', 'address': 'Accra',
        'currency': 'GHS', 'timezone': 'Africa/Accra', 'brandColor': '#0B2D6B', 'tagline': '', 'logoRef': '',
        'secondaryColor': '#F7B500', 'accentColor': '#D7263D', 'showLogoReceipts': True, 'showLogoInvoices': True,
        'useBrandColours': True, 'uiTheme': 'light', 'uiFontScale': 1, 'uiIconScale': 1, 'uiControlScale': 1,
        'documentTemplates': {},
    }
    company['industryProfile'] = 'SCHOOL_MANAGEMENT'
    company['category'] = 'Education'
    assert client.put('/api/company', headers=headers, json=company).status_code == 200
    payload = {
        'schoolName': 'Validation Academy', 'schoolType': 'BASIC_SCHOOL',
        'schoolLevels': ['NURSERY', 'PRIMARY', 'JUNIOR_HIGH'], 'registrationNumber': 'VAL/001',
        'motto': 'Learn and grow', 'country': 'Ghana', 'region': 'Greater Accra', 'district': 'Ga East',
        'address': 'Accra', 'telephone': '+233 24 123 4567', 'email': 'office@validation.example',
        'logoRef': 'data:image/png;base64,aGVsbG8=',
    }
    saved = client.put('/api/school/profile', headers=headers, json=payload)
    assert saved.status_code == 200
    assert saved.json()['profile']['schoolName'] == 'Validation Academy'
    assert saved.json()['progress'][0]['status'] == 'COMPLETED'
    reloaded = client.get('/api/school/setup', headers=headers)
    assert reloaded.status_code == 200
    assert reloaded.json()['profile']['schoolLevels'] == ['NURSERY', 'PRIMARY', 'JUNIOR_HIGH']
    with Session(engine) as session:
        profile = session.query(SchoolProfile).filter_by(company_id=1).one()
        pending = session.query(SyncOutboxModel).filter_by(entity_id=profile.id, status='PENDING').all()
        assert profile.school_name == 'Validation Academy'
        assert {entry.entity_type for entry in pending} == {'school_profile'}

def test_fresh_industry_selection_persists_school_and_rejects_industry_switch():
    from app.main import Company, IndustrySelection, Owner
    with Session(engine) as session:
        session.query(SchoolProfile).delete()
        session.query(IndustrySelection).delete()
        session.query(Owner).delete()
        session.query(Company).delete()
        session.commit()
    client = TestClient(app)
    selected = client.put('/api/industry/selection', headers={'X-Role': 'HQ_ADMIN'}, json={'industryProfile': 'SCHOOL_MANAGEMENT'})
    assert selected.status_code == 200
    assert selected.json() == {'industryProfile': 'SCHOOL_MANAGEMENT', 'organizationConfigured': False}
    assert client.get('/api/industry/selection').json() == {'industryProfile': 'SCHOOL_MANAGEMENT', 'organizationConfigured': False}
    assert client.get('/api/company').json() is None
    conflict = client.put('/api/industry/selection', headers={'X-Role': 'HQ_ADMIN'}, json={'industryProfile': 'BLOCK_FACTORY_MANUFACTURING'})
    assert conflict.status_code == 409

    profile = {
        'schoolName': 'Restart Academy', 'schoolType': 'BASIC_SCHOOL', 'schoolLevels': ['NURSERY', 'PRIMARY'],
        'registrationNumber': '', 'motto': '', 'country': 'Ghana', 'region': 'Greater Accra', 'district': '',
        'address': 'Accra', 'telephone': '', 'email': '', 'logoRef': '',
    }
    saved = client.put('/api/school/profile', headers={'X-Role': 'HQ_ADMIN'}, json=profile)
    assert saved.status_code == 200
    assert client.get('/api/company').json()['registeredName'] == 'Restart Academy'
    assert client.get('/api/industry/selection').json()['organizationConfigured'] is False
    reloaded = client.get('/api/school/setup', headers={'X-Role': 'HQ_ADMIN'})
    assert reloaded.json()['profile']['schoolName'] == 'Restart Academy'
    assert reloaded.json()['progress'][0]['status'] == 'COMPLETED'

def test_legacy_pending_industry_company_is_not_reported_as_registered_and_is_preserved(isolated_school_engine):
    from app.main import Company, IndustrySelection
    with Session(engine) as session:
        placeholder = Company(
            id=1, registered_name='School profile pending', trading_name='School', category='Education',
            email='', phone='', country='Ghana', address='', currency='GHS', timezone='Africa/Accra',
            brand_color='#123B70', industry_profile='SCHOOL_MANAGEMENT',
        )
        session.add(placeholder)
        session.add(IndustrySelection(industry_profile='SCHOOL_MANAGEMENT', selected_at='2026-12-01T00:00:00Z'))
        session.commit()

    client = TestClient(app)
    assert client.get('/api/company').json() is None
    assert client.get('/api/industry/selection').json() == {
        'industryProfile': 'SCHOOL_MANAGEMENT', 'organizationConfigured': False,
    }
    with Session(engine) as session:
        assert session.get(Company, 1) is not None

def test_academic_years_and_configurable_periods_validate_persist_and_queue_sync():
    from app.main import AcademicTerm, AcademicYear, Company, SchoolProfile, SchoolSetupProgress, SyncOutboxModel
    with Session(engine) as session:
        session.query(AcademicTerm).delete()
        session.query(AcademicYear).delete()
        session.query(SchoolSetupProgress).delete()
        session.query(SchoolProfile).delete()
        company = session.query(Company).order_by(Company.id).first()
        if company is not None:
            company.industry_profile = 'SCHOOL_MANAGEMENT'
        session.commit()
    client = TestClient(app)
    headers = {'X-Role': 'HQ_ADMIN'}
    if client.get('/api/company').json() is None:
        assert client.put('/api/industry/selection', headers=headers, json={'industryProfile': 'SCHOOL_MANAGEMENT'}).status_code == 200
    profile = {
        'schoolName': 'Academic Validation School', 'schoolType': 'BASIC_SCHOOL', 'schoolLevels': ['PRIMARY'],
        'country': 'Ghana', 'region': 'Greater Accra', 'address': 'Accra',
    }
    assert client.put('/api/school/profile', headers=headers, json=profile).status_code == 200
    forbidden = client.get('/api/school/academic-years', headers={'X-User-Id': 'not-authorized', 'X-Branch-Id': 'invalid-branch'})
    assert forbidden.status_code == 403
    payload = {
        'name': '2026/2027', 'startDate': '2026-09-01', 'endDate': '2027-07-31',
        'periodType': 'SEMESTERS', 'isActive': True,
        'periods': [
            {'name': 'Semester A', 'startDate': '2026-09-01', 'endDate': '2027-01-15', 'isCurrent': True},
            {'name': 'Semester B', 'startDate': '2027-01-16', 'endDate': '2027-07-31', 'isCurrent': False},
        ],
    }
    created = client.post('/api/school/academic-years', headers=headers, json=payload)
    assert created.status_code == 200, created.text
    result = created.json()
    assert result['canComplete'] is True
    assert len(result['academicYear']['periods']) == 2
    assert result['progress'][1]['status'] == 'COMPLETED'
    persisted = client.get('/api/school/academic-years', headers=headers)
    assert persisted.status_code == 200
    assert persisted.json()['activeAcademicYearId'] == result['academicYear']['id']
    assert persisted.json()['academicYears'][0]['periods'][1]['name'] == 'Semester B'

    overlapping_periods = {**payload, 'name': '2028/2029', 'startDate': '2028-09-01', 'endDate': '2029-07-31', 'periods': [
        {'name': 'Term A', 'startDate': '2028-09-01', 'endDate': '2029-02-01'},
        {'name': 'Term B', 'startDate': '2029-01-31', 'endDate': '2029-07-31'},
    ]}
    assert client.post('/api/school/academic-years', headers=headers, json=overlapping_periods).status_code == 422
    overlapping_year = {**payload, 'name': '2026/2027 duplicate range'}
    assert client.post('/api/school/academic-years', headers=headers, json=overlapping_year).status_code == 409

    with Session(engine) as session:
        academic_outbox = session.query(SyncOutboxModel).filter(SyncOutboxModel.entity_type.in_(['academic_year', 'academic_term'])).all()
        assert {entry.entity_type for entry in academic_outbox} == {'academic_year', 'academic_term'}
        assert all(entry.company_id == 1 for entry in academic_outbox)

def test_school_record_endpoints_enforce_module_permissions_for_staff_roles():
    from uuid import uuid4
    from app.main import Branch, Company, UserAccount

    branch_id = str(uuid4())
    teacher_id = str(uuid4())
    accountant_id = str(uuid4())
    with Session(engine) as session:
        company = session.query(Company).order_by(Company.id).first()
        if company is None:
            company = Company(id=1, registered_name='Permissions School', trading_name='Permissions School', category='Education', email='school@example.test', phone='+233200000000', country='Ghana', address='Accra', currency='GHS', timezone='Africa/Accra', brand_color='#0B2D6B', industry_profile='SCHOOL_MANAGEMENT')
            session.add(company)
        company.industry_profile = 'SCHOOL_MANAGEMENT'
        session.add(Branch(id=branch_id, company_id=company.id, name='Main Campus', code=f'SCH-{branch_id[:6]}', location='Accra', manager='School Admin'))
        session.add_all([
            UserAccount(id=teacher_id, company_id=company.id, branch_id=branch_id, username=f'teacher-{teacher_id[:6]}', full_name='Test Teacher', role='TEACHER', password_hash='', active=True),
            UserAccount(id=accountant_id, company_id=company.id, branch_id=branch_id, username=f'accountant-{accountant_id[:6]}', full_name='Test Accountant', role='ACCOUNTANT', password_hash='', active=True),
        ])
        session.commit()

    client = TestClient(app)
    teacher_headers = {'X-User-Id': teacher_id, 'X-Branch-Id': branch_id}
    accountant_headers = {'X-User-Id': accountant_id, 'X-Branch-Id': branch_id}
    # A 409 means authorization succeeded and the subsequent setup-completion gate ran.
    assert client.get('/api/school/records/attendance', headers=teacher_headers).status_code == 409
    assert client.get('/api/school/records/fees', headers=accountant_headers).status_code == 409
    assert client.get('/api/school/records/fees', headers=teacher_headers).status_code == 403
    assert client.get('/api/school/records/attendance', headers=accountant_headers).status_code == 403
    assert client.post('/api/school/records/fees', headers=teacher_headers, json={'data': {'studentNumber': 'X', 'feeName': 'Test', 'amount': 1}}).status_code == 403

def test_school_user_creation_is_owner_only_branchless_hashed_and_duplicate_safe(isolated_school_engine):
    from uuid import uuid4
    from app.main import AuditLog, Company, SchoolRecord, UserAccount, verify_password

    with Session(engine) as session:
        company = Company(
            id=1, registered_name='User Validation School', trading_name='User Validation School',
            category='Education', email='school@example.test', phone='+233200000000',
            country='Ghana', address='Accra', currency='GHS', timezone='Africa/Accra',
            brand_color='#0B2D6B', industry_profile='SCHOOL_MANAGEMENT',
        )
        session.add(company)
        session.commit()

    client = TestClient(app)
    owner = owner_headers(client)
    owner_session = owner['X-Owner-Session']
    restored_owner = client.get(
        '/api/owner/auth/session',
        headers={'X-Owner-Session': owner_session},
    )
    assert restored_owner.status_code == 200
    assert restored_owner.json()['token'] == owner_session
    payload = {
        'fullName': 'Validation Teacher',
        'username': 'Validation.Teacher',
        'email': 'teacher@example.test',
        'phone': '+233200000001',
        'role': 'TEACHER',
        'staffId': 'CLIENT-SUPPLIED-STAFF-ID',
        'position': 'Class Teacher',
        'department': 'Teaching',
        'password': 'TeacherPass123',
        'active': True,
    }

    assert client.post('/api/school/users', json=payload).status_code == 401
    created = client.post('/api/school/users', headers=owner, json=payload)
    assert created.status_code == 200, created.text
    account = created.json()
    assert account['branchId'] == ''
    assert account['username'] == 'validation.teacher'
    assert account['role'] == 'TEACHER'
    assert account['staffId'] == ''
    assert 'password' not in account and 'passwordHash' not in account
    assert 'TeacherPass123' not in created.text
    with Session(isolated_school_engine) as session:
        metadata_events = session.query(SyncOutboxModel).filter_by(
            entity_type='school_user_account', entity_id=account['id'],
        ).all()
        assert len(metadata_events) == 1
        metadata = json.loads(metadata_events[0].payload_json)
        assert metadata['staffRecordId'] == ''
        assert 'password' not in metadata and 'passwordHash' not in metadata

    duplicate = client.post('/api/school/users', headers=owner, json={**payload, 'username': 'VALIDATION.TEACHER'})
    assert duplicate.status_code == 409
    invalid_role = client.post('/api/school/users', headers=owner, json={**payload, 'username': 'other.teacher', 'role': 'BRANCH_MANAGER'})
    assert invalid_role.status_code == 422
    invalid_email = client.post('/api/school/users', headers=owner, json={**payload, 'username': 'other.teacher', 'email': 'not-an-email'})
    assert invalid_email.status_code == 422

    listing = client.get('/api/school/users', headers=owner)
    assert listing.status_code == 200
    assert [row['id'] for row in listing.json()] == [account['id']]
    individual = client.get(f"/api/school/users/{account['id']}", headers=owner)
    assert individual.status_code == 200
    assert individual.json()['staffId'] == ''

    login = client.post('/api/school/auth/login', json={
        'username': 'validation.teacher',
        'password': 'TeacherPass123',
    })
    assert login.status_code == 200
    school_session = login.json()
    assert school_session['token']
    activation_headers = {'X-School-User-Session': school_session['token']}
    assert client.get('/api/school/device-activation/status', headers=activation_headers).status_code == 200
    assert client.get('/api/school/device-activation/status', headers={'X-User-Id': account['id']}).status_code == 401
    assert client.get('/api/school/records/fees', headers=activation_headers).status_code == 403
    denied_admin = client.post('/api/school/users', headers=activation_headers, json={
        **payload, 'username': 'teacher.cannot.admin',
    })
    assert denied_admin.status_code == 403

    promoted = client.patch(f"/api/school/users/{account['id']}", headers=owner, json={'role': 'HEADMASTER'})
    assert promoted.status_code == 200
    headmaster_login = client.post('/api/school/auth/login', json={
        'username': 'validation.teacher', 'password': 'TeacherPass123',
    })
    assert headmaster_login.status_code == 200
    headmaster_headers = {'X-School-User-Session': headmaster_login.json()['token']}
    assert client.get('/api/school/records/fees', headers=headmaster_headers).status_code == 409
    admin_created = client.post('/api/school/users', headers=headmaster_headers, json={
        **payload, 'username': 'created.by.headmaster',
    })
    assert admin_created.status_code == 200, admin_created.text
    for role, username in (
        ('SCHOOL_ADMINISTRATOR', 'school.administrator'),
        ('CASHIER', 'school.cashier'),
        ('ACCOUNTANT', 'school.accountant'),
        ('ADMISSIONS_OFFICER', 'school.admissions'),
    ):
        created_role = client.post('/api/school/users', headers=headmaster_headers, json={
            **payload, 'username': username, 'role': role,
        })
        assert created_role.status_code == 200, created_role.text
        role_login = client.post('/api/school/auth/login', json={
            'username': username, 'password': payload['password'],
        })
        assert role_login.status_code == 200
        permissions = role_login.json()['permissions']
        if role == 'CASHIER':
            assert 'school_fees_create' in permissions
        elif role == 'ACCOUNTANT':
            assert 'school_fees_create' in permissions
        elif role == 'ADMISSIONS_OFFICER':
            assert 'admissions_create' in permissions

    activity = client.get('/api/school/users/activity', headers=headmaster_headers)
    assert activity.status_code == 200
    assert any(event['action'] == 'school_user_created' for event in activity.json())

    deactivated = client.patch(f"/api/school/users/{account['id']}", headers=owner, json={'active': False})
    assert deactivated.status_code == 200
    assert deactivated.json()['active'] is False
    assert client.get('/api/school/device-activation/status', headers=activation_headers).status_code == 401
    assert client.post('/api/school/auth/login', json={
        'username': 'validation.teacher',
        'password': 'TeacherPass123',
    }).status_code == 401
    reset = client.post(
        f"/api/school/users/{account['id']}/reset-password",
        headers=owner,
        json={'password': 'ReplacementPass123'},
    )
    assert reset.status_code == 200
    assert 'ReplacementPass123' not in reset.text
    assert client.patch(f"/api/school/users/{account['id']}", headers=owner, json={'active': True}).status_code == 200
    assert client.post('/api/school/auth/login', json={
        'username': 'validation.teacher',
        'password': 'TeacherPass123',
    }).status_code == 401
    replacement_login = client.post('/api/school/auth/login', json={
        'username': 'validation.teacher',
        'password': 'ReplacementPass123',
    })
    assert replacement_login.status_code == 200
    replacement_headers = {'X-School-User-Session': replacement_login.json()['token']}
    assert client.post('/api/school/auth/logout', headers=replacement_headers).status_code == 200
    assert client.get('/api/school/device-activation/status', headers=replacement_headers).status_code == 401

    with Session(engine) as session:
        stored = session.get(UserAccount, account['id'])
        assert stored is not None
        assert stored.branch_id == ''
        assert stored.password_hash != 'ReplacementPass123'
        assert verify_password('ReplacementPass123', stored.password_hash)
        actions = {
            entry.action
            for entry in session.query(AuditLog).filter(AuditLog.target_user_id == account['id']).all()
        }
        assert {'school_user_created', 'school_user_role_changed', 'school_user_deactivated', 'school_user_activated', 'school_user_password_reset'}.issubset(actions)
        foreign = UserAccount(
            id=str(uuid4()), company_id=2, branch_id='', username='foreign.teacher',
            full_name='Foreign Teacher', role='TEACHER', password_hash='unused', active=True,
        )
        session.add(foreign)
        session.commit()
        foreign_id = foreign.id
    assert client.get(f'/api/school/users/{foreign_id}', headers=owner).status_code == 404

    staff_record_id = str(uuid4())
    with Session(engine) as session:
        session.add(SchoolRecord(
            id=staff_record_id, company_id=1, resource='teachers', record_key='ST-002',
            data_json='{"fullName":"Linked Teacher"}', active=True,
        ))
        session.commit()
    linked = client.post('/api/school/users', headers=owner, json={
        **payload, 'username': 'linked.teacher', 'staffRecordId': staff_record_id,
    })
    assert linked.status_code == 200, linked.text
    assert linked.json()['staffId'] == 'ST-002'
    duplicate_link = client.post('/api/school/users', headers=owner, json={
        **payload, 'username': 'another.teacher', 'staffRecordId': staff_record_id,
    })
    assert duplicate_link.status_code == 409
    assert client.post('/api/owner/logout', headers=owner).status_code == 200
    assert client.get('/api/owner/auth/session', headers=owner).status_code in (401, 403)

def _configure_recovery_test_school():
    with Session(engine) as session:
        company = session.get(Company, 1)
        if company is None:
            company = Company(
                id=1, registered_name='Recovery Test School', trading_name='Recovery Test School',
                category='Education', email='recovery@example.test', phone='+233200000000',
                country='Ghana', address='Accra', currency='GHS', timezone='Africa/Accra',
                brand_color='#0B2D6B',
            )
            session.add(company)
        company.industry_profile = 'SCHOOL_MANAGEMENT'
        session.commit()

def test_staff_password_recovery_is_admin_approved_single_use_and_session_revoking(isolated_school_engine):
    import json
    from app.main import AccountRecoveryCode, PasswordRecoveryRequest, SyncOutboxModel, UserAccount, verify_password

    _configure_recovery_test_school()
    client = TestClient(app)
    owner = owner_headers(client)
    staff_payload = {
        'fullName': 'Recovery Teacher',
        'username': 'recovery.teacher',
        'email': 'recovery.teacher@example.test',
        'phone': '+233200000001',
        'role': 'TEACHER',
        'password': 'OldTeacherPass123',
        'active': True,
    }
    created = client.post('/api/school/users', headers=owner, json=staff_payload)
    assert created.status_code == 200, created.text
    staff_id = created.json()['id']
    login = client.post('/api/school/auth/login', json={
        'username': staff_payload['username'],
        'password': staff_payload['password'],
    })
    assert login.status_code == 200
    staff_headers = {'X-School-User-Session': login.json()['token']}

    request_result = client.post(
        '/api/school/auth/password-recovery/request',
        json={'identifier': staff_payload['username']},
    )
    unknown_result = client.post(
        '/api/school/auth/password-recovery/request',
        json={'identifier': 'not-a-real-account'},
    )
    assert request_result.status_code == 200
    assert request_result.json() == unknown_result.json()
    assert 'recovery.teacher' not in request_result.text

    requests = client.get('/api/school/users/recovery-requests', headers=owner)
    assert requests.status_code == 200
    pending = next(item for item in requests.json() if item['userId'] == staff_id)
    assert pending['status'] == 'PENDING'
    assert client.post(
        f"/api/school/users/recovery-requests/{pending['id']}/approve",
        headers=staff_headers,
    ).status_code == 403

    approved = client.post(
        f"/api/school/users/recovery-requests/{pending['id']}/approve",
        headers=owner,
    )
    assert approved.status_code == 200, approved.text
    recovery_code = approved.json()['recoveryCode']
    assert len(approved.json()['expiresAt']) > 0

    wrong_code = client.post('/api/school/auth/password-recovery/reset', json={
        'code': 'AAAAAAAA-BBBBBBBB-CCCCCCCC-DDDDDDDD',
        'password': 'NewTeacherPass123',
    })
    assert wrong_code.status_code == 400
    reset = client.post('/api/school/auth/password-recovery/reset', json={
        'code': recovery_code,
        'password': 'NewTeacherPass123',
    })
    assert reset.status_code == 200, reset.text
    assert client.get('/api/school/auth/session', headers=staff_headers).status_code == 401
    assert client.post('/api/school/auth/login', json={
        'username': staff_payload['username'],
        'password': staff_payload['password'],
    }).status_code == 401
    replacement = client.post('/api/school/auth/login', json={
        'username': staff_payload['username'],
        'password': 'NewTeacherPass123',
    })
    assert replacement.status_code == 200
    reused = client.post('/api/school/auth/password-recovery/reset', json={
        'code': recovery_code,
        'password': 'AnotherTeacherPass123',
    })
    assert reused.status_code == 400

    with Session(isolated_school_engine) as session:
        account = session.get(UserAccount, staff_id)
        code_row = session.query(AccountRecoveryCode).filter_by(request_id=pending['id']).one()
        stored_request = session.get(PasswordRecoveryRequest, pending['id'])
        assert account is not None and verify_password('NewTeacherPass123', account.password_hash)
        assert code_row.code_hash != recovery_code.replace('-', '')
        assert code_row.consumed_at
        assert stored_request is not None and stored_request.status == 'CONSUMED'
        outbox = session.query(SyncOutboxModel).all()
        queued_payloads = [entry.payload_json for entry in outbox]
        assert any(entry.entity_type == 'school_account_credentials' for entry in outbox)
        assert any(entry.entity_type == 'account_recovery_code' for entry in outbox)
        assert any(entry.entity_type == 'password_recovery_request' for entry in outbox)
        assert any(entry.entity_type == 'account_security_event' for entry in outbox)
        assert recovery_code not in '\n'.join(queued_payloads)
        assert 'OldTeacherPass123' not in '\n'.join(queued_payloads)
        assert 'NewTeacherPass123' not in '\n'.join(queued_payloads)
        credentials = [
            json.loads(entry.payload_json)
            for entry in outbox
            if entry.entity_type == 'school_account_credentials'
        ]
        assert credentials and all(item['passwordHash'] != 'NewTeacherPass123' for item in credentials)

def test_owner_recovery_codes_are_hashed_single_use_and_invalidate_sessions(isolated_school_engine):
    from app.main import AccountRecoveryCode, Owner, verify_password

    _configure_recovery_test_school()
    client = TestClient(app)
    setup = client.put(
        '/api/owner/security',
        headers={'X-Role': 'HQ_ADMIN'},
        json=OWNER_SETUP,
    )
    assert setup.status_code == 200, setup.text
    codes = setup.json()['recoveryCodes']
    assert len(codes) == 8
    owner_session = setup.json()['ownerSession']
    owner_headers_value = {'X-Owner-Session': owner_session['token']}
    status = client.get('/api/owner/security/recovery-codes', headers=owner_headers_value)
    assert status.status_code == 200
    assert status.json()['remainingCount'] == 8

    recovered = client.post('/api/owner/auth/recover', json={
        'code': codes[0],
        'password': 'RecoveredOwnerPass123',
    })
    assert recovered.status_code == 200, recovered.text
    assert client.get('/api/owner/auth/session', headers=owner_headers_value).status_code == 403
    assert client.post('/api/owner/login', json={
        'username': OWNER_SETUP['username'],
        'password': OWNER_SETUP['password'],
    }).status_code == 401
    login = client.post('/api/owner/login', json={
        'username': OWNER_SETUP['username'],
        'password': 'RecoveredOwnerPass123',
    })
    assert login.status_code == 200
    reused = client.post('/api/owner/auth/recover', json={
        'code': codes[0],
        'password': 'AnotherOwnerPass123',
    })
    assert reused.status_code == 400

    with Session(isolated_school_engine) as session:
        owner = session.query(Owner).one()
        rows = session.query(AccountRecoveryCode).filter_by(account_type='OWNER').all()
        assert verify_password('RecoveredOwnerPass123', owner.password_hash)
        assert len(rows) == 8
        hashes = {row.code_hash for row in rows}
        from app.main import hash_recovery_code
        assert all(hash_recovery_code(code) in hashes for code in codes)
        assert sum(bool(row.consumed_at) for row in rows) == 1

def test_staff_recovery_expiry_rejection_and_deactivation_are_enforced(isolated_school_engine):
    from app.main import AccountRecoveryCode, PasswordRecoveryRequest

    _configure_recovery_test_school()
    client = TestClient(app)
    owner = owner_headers(client)
    staff_template = {
        'fullName': 'Recovery Test Staff',
        'email': '',
        'phone': '+233200000002',
        'role': 'TEACHER',
        'password': 'StaffPass123',
        'active': True,
    }

    expired_account = client.post('/api/school/users', headers=owner, json={
        **staff_template, 'username': 'expired.staff',
    })
    assert expired_account.status_code == 200
    client.post('/api/school/auth/password-recovery/request', json={'identifier': 'expired.staff'})
    request_item = next(
        row for row in client.get('/api/school/users/recovery-requests', headers=owner).json()
        if row['userId'] == expired_account.json()['id']
    )
    approved = client.post(
        f"/api/school/users/recovery-requests/{request_item['id']}/approve",
        headers=owner,
    )
    assert approved.status_code == 200
    with Session(isolated_school_engine) as session:
        code_row = session.query(AccountRecoveryCode).filter_by(request_id=request_item['id']).one()
        code_row.expires_at = '2000-01-01T00:00:00+00:00'
        session.commit()
    expired_reset = client.post('/api/school/auth/password-recovery/reset', json={
        'code': approved.json()['recoveryCode'],
        'password': 'ExpiredResetPass123',
    })
    assert expired_reset.status_code == 400

    inactive_account = client.post('/api/school/users', headers=owner, json={
        **staff_template, 'username': 'inactive.staff',
    })
    assert inactive_account.status_code == 200
    client.post('/api/school/auth/password-recovery/request', json={'identifier': 'inactive.staff'})
    inactive_request = next(
        row for row in client.get('/api/school/users/recovery-requests', headers=owner).json()
        if row['userId'] == inactive_account.json()['id']
    )
    deactivated = client.patch(
        f"/api/school/users/{inactive_account.json()['id']}",
        headers=owner,
        json={'active': False},
    )
    assert deactivated.status_code == 200
    denied_approval = client.post(
        f"/api/school/users/recovery-requests/{inactive_request['id']}/approve",
        headers=owner,
    )
    assert denied_approval.status_code == 409
    with Session(isolated_school_engine) as session:
        invalidated = session.get(PasswordRecoveryRequest, inactive_request['id'])
        assert invalidated is not None and invalidated.status == 'INVALIDATED'

    rejected_account = client.post('/api/school/users', headers=owner, json={
        **staff_template, 'username': 'rejected.staff',
    })
    assert rejected_account.status_code == 200
    client.post('/api/school/auth/password-recovery/request', json={'identifier': 'rejected.staff'})
    rejected_request = next(
        row for row in client.get('/api/school/users/recovery-requests', headers=owner).json()
        if row['userId'] == rejected_account.json()['id']
    )
    rejected = client.post(
        f"/api/school/users/recovery-requests/{rejected_request['id']}/reject",
        headers=owner,
    )
    assert rejected.status_code == 200
    assert client.post(
        f"/api/school/users/recovery-requests/{rejected_request['id']}/approve",
        headers=owner,
    ).status_code == 409

def test_staff_recovery_code_attempts_are_rate_limited(isolated_school_engine):
    _configure_recovery_test_school()
    client = TestClient(app)
    owner = owner_headers(client)
    created = client.post('/api/school/users', headers=owner, json={
        'fullName': 'Rate Limited Staff',
        'username': 'rate.limited.staff',
        'email': 'rate.limited@example.test',
        'role': 'TEACHER',
        'password': 'StaffPass123',
    })
    assert created.status_code == 200
    client.post(
        '/api/school/auth/password-recovery/request',
        json={'identifier': 'rate.limited.staff'},
    )
    request_item = next(
        row for row in client.get('/api/school/users/recovery-requests', headers=owner).json()
        if row['userId'] == created.json()['id']
    )
    approved = client.post(
        f"/api/school/users/recovery-requests/{request_item['id']}/approve",
        headers=owner,
    )
    assert approved.status_code == 200
    wrong_code_payload = {
        'code': 'AAAAAAAA-BBBBBBBB-CCCCCCCC-DDDDDDDD',
        'password': 'AnotherStaffPass123',
    }
    for _ in range(10):
        assert client.post(
            '/api/school/auth/password-recovery/reset',
            json=wrong_code_payload,
        ).status_code == 400
    limited = client.post(
        '/api/school/auth/password-recovery/reset',
        json=wrong_code_payload,
    )
    assert limited.status_code == 429

def test_remote_cloud_postgres_sync_requires_tls():
    from app.main import secure_cloud_postgres_url

    assert secure_cloud_postgres_url(
        'postgresql://user:password@cloud.example.test/business'
    ).endswith('?sslmode=require')
    assert 'sslmode=require' in secure_cloud_postgres_url(
        'postgresql://user:password@cloud.example.test/business?sslmode=disable'
    )
    assert 'sslmode=verify-full' in secure_cloud_postgres_url(
        'postgresql://user:password@cloud.example.test/business?sslmode=verify-full'
    )
    assert 'sslmode=disable' in secure_cloud_postgres_url(
        'postgresql://user:password@localhost/business?sslmode=disable'
    )

def test_concurrent_staff_recovery_consumes_a_code_once(tmp_path, monkeypatch):
    from concurrent.futures import ThreadPoolExecutor
    from app.main import AccountRecoveryCode, Base, PasswordRecoveryRequest

    database_path = tmp_path / 'concurrent-recovery.sqlite'
    test_engine = create_engine(
        f'sqlite:///{database_path.as_posix()}',
        connect_args={'check_same_thread': False, 'timeout': 20},
    )
    Base.metadata.create_all(test_engine)
    monkeypatch.setattr('app.main.engine', test_engine)
    monkeypatch.setitem(globals(), 'engine', test_engine)
    try:
        _configure_recovery_test_school()
        client = TestClient(app)
        owner = owner_headers(client)
        created = client.post('/api/school/users', headers=owner, json={
            'fullName': 'Concurrent Staff',
            'username': 'concurrent.staff',
            'email': 'concurrent.staff@example.test',
            'role': 'TEACHER',
            'password': 'StaffPass123',
        })
        assert created.status_code == 200
        client.post('/api/school/auth/password-recovery/request', json={
            'identifier': 'concurrent.staff',
        })
        request_item = next(
            row for row in client.get('/api/school/users/recovery-requests', headers=owner).json()
            if row['userId'] == created.json()['id']
        )
        approved = client.post(
            f"/api/school/users/recovery-requests/{request_item['id']}/approve",
            headers=owner,
        )
        assert approved.status_code == 200
        reset_payload = {
            'code': approved.json()['recoveryCode'],
            'password': 'ConcurrentNewPass123',
        }
        with ThreadPoolExecutor(max_workers=2) as executor:
            responses = list(executor.map(
                lambda _: TestClient(app).post(
                    '/api/school/auth/password-recovery/reset',
                    json=reset_payload,
                ),
                range(2),
            ))
        assert sorted(response.status_code for response in responses) == [200, 400]
        with Session(test_engine) as session:
            code = session.query(AccountRecoveryCode).filter_by(
                request_id=request_item['id'],
            ).one()
            recovery_request = session.get(PasswordRecoveryRequest, request_item['id'])
            assert code.consumed_at
            assert recovery_request is not None and recovery_request.status == 'CONSUMED'
    finally:
        test_engine.dispose()

def test_school_role_permissions_are_school_scoped_audited_and_escalation_safe(isolated_school_engine):
    from app.main import AuditLog, Company, RoleDefinition

    with Session(engine) as session:
        session.add(Company(
            id=1, registered_name='Permission School', trading_name='Permission School',
            category='Education', email='permissions@example.test', phone='+233200000000',
            country='Ghana', address='Accra', currency='GHS', timezone='Africa/Accra',
            brand_color='#0B2D6B', industry_profile='SCHOOL_MANAGEMENT',
        ))
        session.add(RoleDefinition(
            id='TEACHER', company_id=1, name='Teacher', description='Legacy permissions',
            permissions_json='["students_view", "students_manage"]', system=True,
        ))
        session.commit()

    client = TestClient(app)
    assert client.get('/api/school/roles').status_code == 401
    owner = owner_headers(client)
    roles = client.get('/api/school/roles', headers=owner)
    assert roles.status_code == 200
    teacher = next(role for role in roles.json() if role['id'] == 'TEACHER')
    assert {'students_view', 'students_create', 'students_edit', 'students_delete'}.issubset(
        teacher['permissions']
    )
    assert client.put(
        '/api/school/roles/SCHOOL_OWNER/permissions',
        headers=owner,
        json={'permissions': []},
    ).status_code == 403

    updated_headmaster = client.put(
        '/api/school/roles/HEADMASTER/permissions',
        headers=owner,
        json={'permissions': ['school_roles_manage', 'students_view']},
    )
    assert updated_headmaster.status_code == 200, updated_headmaster.text
    created = client.post('/api/school/users', headers=owner, json={
        'fullName': 'Permission Admin', 'username': 'permission.admin',
        'email': '', 'phone': '', 'role': 'HEADMASTER', 'password': 'AdminPass123',
        'active': True,
    })
    assert created.status_code == 200, created.text
    login = client.post('/api/school/auth/login', json={
        'username': 'permission.admin', 'password': 'AdminPass123',
    })
    assert login.status_code == 200
    staff_headers = {'X-School-User-Session': login.json()['token']}
    escalation = client.put(
        '/api/school/roles/TEACHER/permissions',
        headers=staff_headers,
        json={'permissions': ['students_view', 'school_financial_reports']},
    )
    assert escalation.status_code == 403

    update = client.put(
        '/api/school/roles/TEACHER/permissions',
        headers=staff_headers,
        json={'permissions': ['students_view']},
    )
    assert update.status_code == 200, update.text
    assert update.json()['permissions'] == ['students_view']
    with Session(engine) as session:
        assert session.query(AuditLog).filter(
            AuditLog.action == 'school_role_permissions_updated',
            AuditLog.target_user_id == 'TEACHER',
        ).count() == 1

def test_school_status_and_sync_are_authenticated_and_scoped_for_staff(
    monkeypatch, isolated_school_engine
):
    from app.main import Company, UserAccount, hash_password

    for key in ('SYNC_BACKEND_URL', 'DATABASE_URL', 'CLOUD_DATABASE_URL'):
        monkeypatch.delenv(key, raising=False)
    with Session(engine) as session:
        session.add(Company(
            id=1, registered_name='Sync School', trading_name='Sync School',
            category='Education', email='sync@example.test', phone='+233200000000',
            country='Ghana', address='Accra', currency='GHS', timezone='Africa/Accra',
            brand_color='#0B2D6B', industry_profile='SCHOOL_MANAGEMENT',
        ))
        session.add(UserAccount(
            id='sync-teacher', company_id=1, branch_id='', username='sync.teacher',
            full_name='Sync Teacher', role='TEACHER',
            password_hash=hash_password('SyncTeacherPass123'), active=True,
            permissions_json='[]',
        ))
        session.commit()

    client = TestClient(app)
    setup_status = client.get('/api/school/setup/status')
    assert setup_status.status_code == 200
    assert setup_status.json() == {
        'schoolConfigured': True,
        'setupComplete': False,
        'ownerRequired': False,
    }
    assert client.get('/api/school/sync/status').status_code == 401
    assert client.post('/api/school/sync/run', json={}).status_code == 401

    login = client.post('/api/school/auth/login', json={
        'username': 'sync.teacher', 'password': 'SyncTeacherPass123',
    })
    assert login.status_code == 200
    headers = {'X-School-User-Session': login.json()['token']}
    status = client.get('/api/school/sync/status', headers=headers)
    assert status.status_code == 200
    result = client.post('/api/school/sync/run', headers=headers, json={})
    assert result.status_code == 200
    assert result.json()['syncState'] == 'CLOUD_NOT_CONFIGURED'


def test_school_activation_is_installation_scoped_owner_staff_branchless_and_revocation_safe(
    monkeypatch, isolated_school_engine
):
    from app.main import DeviceActivation

    with Session(engine) as session:
        session.add(Company(
            id=1, registered_name='Activation School', trading_name='Activation School',
            category='Education', email='activation@example.test', phone='+233200000000',
            country='Ghana', address='Accra', currency='GHS', timezone='Africa/Accra',
            brand_color='#0B2D6B', industry_profile='SCHOOL_MANAGEMENT',
        ))
        session.commit()

    client = TestClient(app)
    owner = owner_headers(client)
    base_user = {
        'fullName': 'Activation User', 'email': '', 'phone': '', 'staffId': '',
        'position': '', 'department': '', 'password': 'ActivationPass123', 'active': True,
    }
    for username, role in (
        ('activation.admin', 'SCHOOL_ADMINISTRATOR'),
        ('activation.teacher', 'TEACHER'),
    ):
        created = client.post('/api/school/users', headers=owner, json={
            **base_user, 'username': username, 'role': role,
        })
        assert created.status_code == 200, created.text

    current_installation = {'value': 'owner-installation'}
    remote_calls = []
    monkeypatch.setattr(
        'app.main.get_installation_id',
        lambda _session: current_installation['value'],
    )
    monkeypatch.setattr(
        'app.main.sync_installation_to_developer_console',
        lambda company, branch, info, enrollment_token='': remote_calls.append((company.id, branch, info.installation_id)) or True,
    )

    account_calls = []
    monkeypatch.setattr(
        'app.main.register_school_account_with_developer_console',
        lambda info, actor: account_calls.append((info.installation_id, actor.actor_id)) or True,
    )

    # Owner activation uses the existing owner session contract and no branch.
    owner_status = client.get('/api/school/device-activation/status', headers=owner)
    assert owner_status.status_code == 200
    assert owner_status.json()['dashboardAllowed'] is False
    owner_activation = client.post('/api/school/device-activation', headers=owner, json={})
    assert owner_activation.status_code == 200, owner_activation.text
    assert owner_activation.json()['dashboardAllowed'] is True, owner_activation.text
    assert owner_activation.json()['device']['branchId'] == ''

    sessions = {}
    for username in ('activation.admin', 'activation.teacher'):
        login = client.post('/api/school/auth/login', json={
            'username': username, 'password': 'ActivationPass123',
        })
        assert login.status_code == 200, login.text
        sessions[username] = {'X-School-User-Session': login.json()['token']}
        # First use requires local confirmation, not remote account approval.
        assert login.json()['deviceActivationRequired'] is True
        status = client.get('/api/school/device-activation/status', headers=sessions[username])
        assert status.json()['registered'] is True
        assert status.json()['dashboardAllowed'] is False
        assert status.json()['authorizationReason'] == 'ACCOUNT_CONFIRMATION_REQUIRED'
        confirmed = client.post('/api/school/device-activation', headers=sessions[username], json={})
        assert confirmed.status_code == 200
        assert confirmed.json()['dashboardAllowed'] is True
        assert confirmed.json()['accountRegistrationConfirmed'] is False
        status = client.get('/api/school/device-activation/status', headers=sessions[username])
        assert status.json()['dashboardAllowed'] is True

    from app.main import SchoolDeviceAccount, flush_school_device_accounts
    with Session(engine) as session:
        associations = session.query(SchoolDeviceAccount).all()
        assert len(associations) == 3
        assert all(row.pending and row.first_login_at and row.last_activity_at for row in associations)
        assert session.query(DeviceActivation).one().activated_by_user_id.startswith('OWNER:')
    assert not account_calls
    monkeypatch.setattr('app.main.register_school_account_with_developer_console', lambda info, actor: False)
    flush_school_device_accounts()
    with Session(engine) as session:
        assert session.query(SchoolDeviceAccount).filter_by(pending=True).count() == 3
    monkeypatch.setattr('app.main.register_school_account_with_developer_console',
                        lambda info, actor: account_calls.append((info.installation_id, actor.actor_id)) or True)
    flush_school_device_accounts()
    with Session(engine) as session:
        assert session.query(SchoolDeviceAccount).filter_by(pending=True).count() == 0
    repeated = client.post('/api/school/auth/login', json={
        'username': 'activation.teacher', 'password': 'ActivationPass123',
    })
    assert repeated.json()['deviceActivationRequired'] is False
    with Session(engine) as session:
        assert session.query(SchoolDeviceAccount).count() == 3
        assert session.query(SchoolDeviceAccount).filter_by(pending=True).count() == 1

    # Each authorized account type can activate a new installation; branch remains optional.
    current_installation['value'] = 'administrator-installation'
    admin_activation = client.post('/api/school/device-activation', headers=sessions['activation.admin'], json={})
    assert admin_activation.status_code == 200
    assert admin_activation.json()['dashboardAllowed'] is True
    current_installation['value'] = 'teacher-installation'
    teacher_activation = client.post('/api/school/device-activation', headers=sessions['activation.teacher'], json={})
    assert teacher_activation.status_code == 200
    assert teacher_activation.json()['dashboardAllowed'] is True

    # Repeating enrollment for the same school/installation updates the same local record.
    duplicate = client.post('/api/school/device-activation', headers=sessions['activation.teacher'], json={})
    assert duplicate.status_code == 200
    with Session(engine) as session:
        devices = session.query(DeviceActivation).order_by(DeviceActivation.installation_id).all()
        assert len(devices) == 3
        assert all(device.branch_id == '' for device in devices)
        teacher_device_id = next(
            device.id for device in devices if device.installation_id == 'teacher-installation'
        )

    # Missing authentication is rejected, and an administrator can revoke an installation.
    assert client.post('/api/school/device-activation', json={}).status_code == 401
    revoked = client.patch(
        f'/api/school/devices/{teacher_device_id}/revoke',
        headers=sessions['activation.admin'],
    )
    assert revoked.status_code == 200
    revoked_status = client.get(
        '/api/school/device-activation/status',
        headers=sessions['activation.teacher'],
    )
    assert revoked_status.status_code == 200
    assert revoked_status.json()['revoked'] is True
    assert revoked_status.json()['dashboardAllowed'] is False
    assert revoked_status.json()['authorizationReason'] == 'INSTALLATION_REVOKED'
    assert client.post(
        '/api/school/device-activation',
        headers=sessions['activation.teacher'], json={},
    ).status_code == 403

    # Logout revokes only the user session; installation registration remains persisted.
    assert client.post(
        '/api/school/auth/logout', headers=sessions['activation.teacher']
    ).status_code == 200
    with Session(engine) as session:
        assert session.query(DeviceActivation).count() == 3
    assert all(branch is None for _, branch, _ in remote_calls)
    assert len({actor_id for _, actor_id in account_calls}) == 3
