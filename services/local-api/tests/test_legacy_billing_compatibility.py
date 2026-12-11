import asyncio
from unittest.mock import AsyncMock
from fastapi import FastAPI
from fastapi.testclient import TestClient
from app import subscription_billing as billing

def test_school_billing_does_not_depend_on_control_center(monkeypatch):
    monkeypatch.delenv('YENKASA_CONTROL_CENTER_URL', raising=False)
    forward = AsyncMock(return_value={'history': []})
    monkeypatch.setattr(billing, 'forward_billing', forward)
    catalog = AsyncMock(side_effect=AssertionError('School must not call Control Center'))
    monkeypatch.setattr(billing, 'beverage_catalog', catalog)
    app = FastAPI()
    app.include_router(billing.school_billing_router(lambda request: None))
    client = TestClient(app)
    assert client.get('/api/school/subscription/history').json() == {'history': []}
    forward.assert_awaited_once_with('history')
    catalog.assert_not_awaited()
    assert client.get('/internal/industry/subscription/entitlement').status_code == 404

def test_school_plan_and_period_contract_preserved():
    for plan in ('Starter', 'Pro', 'Business'):
        for months in (1, 3, 6, 12):
            assert billing.QuotePayload(plan=plan, months=months, method='bank_transfer').plan == plan
