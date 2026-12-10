import pytest
from app.industry_sessions import IndustrySessions

def test_session_isolation_and_expiry():
    now = [0]
    sessions = IndustrySessions(ttl=10, clock=lambda: now[0])
    token = sessions.issue("user", "workspace", "installation", 2, 3)
    binding = sessions.resolve(token, "workspace", "installation")
    assert binding.account_id == "user"
    assert (binding.password_version, binding.active_version) == (2, 3)
    assert sessions.resolve(token, "other", "installation") is None
    assert sessions.resolve(token, "workspace", "other") is None
    now[0] = 10
    assert sessions.resolve(token, "workspace", "installation") is None

def test_revocation_and_capacity():
    sessions = IndustrySessions(capacity=2)
    a = sessions.issue("a", "w", "i", 1, 1)
    b = sessions.issue("b", "w", "i", 1, 1)
    with pytest.raises(RuntimeError):
        sessions.issue("c", "w", "i", 1, 1)
    sessions.revoke(a)
    c = sessions.issue("b", "w", "i", 1, 1)
    sessions.revoke_account("b")
    assert all(sessions.resolve(t, "w", "i") is None for t in (a, b, c))
