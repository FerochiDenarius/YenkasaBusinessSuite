from dataclasses import replace
import pytest
from app.industry_identity import AccountSnapshot, IndustryIdentity
from app.industry_sessions import IndustrySessions

@pytest.fixture
def authority():
    sessions = IndustrySessions()
    account = AccountSnapshot("a", "1", "w", "i", "BEVERAGE_WATER_MANUFACTURING", 1, 1, True, True, ("b",), ("inventory_view",))
    current = [account]
    token = sessions.issue("a", "w", "i", 1, 1)
    return IndustryIdentity(sessions, lambda _: current[0], "w", "i", account.industry), current, token

def test_permissions_are_live(authority):
    identity, current, token = authority
    assert identity.introspect(token)["permissions"] == ["inventory_view"]
    current[0] = replace(current[0], permissions=())
    assert identity.introspect(token)["permissions"] == []

@pytest.mark.parametrize("change", [{"active": False}, {"device_activated": False}, {"password_version": 2}, {"active_version": 2}, {"workspace_id": "other"}, {"installation_id": "other"}, {"industry": "SCHOOL_MANAGEMENT"}])
def test_invalidated_session(authority, change):
    identity, current, token = authority
    original = current[0]
    current[0] = replace(original, **change)
    assert identity.introspect(token) is None
    current[0] = original
    assert identity.introspect(token) is None

@pytest.mark.parametrize("change", [{"company_id": ""}, {"branch_ids": ()}])
def test_removed_scope_revokes_session(authority, change):
    identity, current, token = authority
    original = current[0]
    current[0] = replace(original, **change)
    assert identity.introspect(token) is None
    current[0] = original
    assert identity.introspect(token) is None

def test_branch_scope_is_live(authority):
    identity, current, token = authority
    current[0] = replace(current[0], branch_ids=("new",))
    assert identity.introspect(token)["branch_ids"] == ["new"]
