import base64
from pathlib import Path
import sys

import pytest
from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).parents[2] / 'services' / 'local-api'))
from app import subscription_billing


@pytest.fixture
def billing_client(monkeypatch):
    operations = []

    def require_owner(request):
        if request.headers.get('X-Owner-Session') != 'synthetic-owner':
            raise HTTPException(401)

    async def forward(operation, payload=None):
        operations.append(operation)
        return payload.model_dump(exclude_none=True) if payload else []

    monkeypatch.setattr(subscription_billing, 'forward_billing', forward)
    app = FastAPI()
    app.include_router(subscription_billing.school_billing_router(require_owner))
    return TestClient(app), operations


PREFIX = '/api/school/subscription/donations'
OWNER = {'X-Owner-Session': 'synthetic-owner'}


def test_donations_require_owner_authentication(billing_client):
    client, operations = billing_client
    assert client.get(f'{PREFIX}/history').status_code == 401
    assert client.post(f'{PREFIX}/quote', json={}).status_code == 401
    assert operations == []


@pytest.mark.parametrize('amount', [0, -5, 1.5, '1000'])
def test_donation_rejects_invalid_pesewa_values(billing_client, amount):
    client, operations = billing_client
    result = client.post(f'{PREFIX}/quote', headers=OWNER, json={
        'donorName': 'Synthetic Owner', 'amountPesewas': amount, 'method': 'bank_transfer',
    })
    assert result.status_code == 422
    assert operations == []


def test_donation_quote_history_and_evidence_use_donation_routes(billing_client):
    client, operations = billing_client
    quote = {'donorName': 'Synthetic Owner', 'amountPesewas': 1735, 'method': 'bank_transfer'}
    assert client.get(f'{PREFIX}/settings', headers=OWNER).status_code == 200
    assert client.post(f'{PREFIX}/quote', headers=OWNER, json=quote).json() == quote
    assert client.get(f'{PREFIX}/history', headers=OWNER).status_code == 200
    assert client.post(f'{PREFIX}/evidence', headers=OWNER, json={
        'reference': 'YK-DON-test',
        'transactionReference': 'SYNTHETIC-001',
        'evidence': {'type': 'application/pdf', 'content': base64.b64encode(b'%PDF-1.7\n%%EOF').decode()},
    }).status_code == 200
    assert client.get(f'{PREFIX}/receipts/YK-DON-00000000-0000-4000-8000-000000000001', headers=OWNER).status_code == 200
    assert operations == [
        'donations/settings', 'donations/quote', 'donations/history', 'donations/evidence',
        'donations/receipts/YK-DON-00000000-0000-4000-8000-000000000001',
    ]
