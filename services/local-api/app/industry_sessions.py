"""Host-owned session lifecycle; account records remain in the existing Suite database."""
from dataclasses import dataclass
from hashlib import sha256
from secrets import token_urlsafe
from threading import RLock
from time import monotonic

@dataclass(frozen=True)
class SessionBinding:
    account_id: str
    workspace_id: str
    installation_id: str
    password_version: int
    active_version: int
    expires_at: float

class IndustrySessions:
    def __init__(self, ttl=28800, capacity=4096, clock=monotonic):
        if ttl <= 0 or capacity <= 0:
            raise ValueError("Invalid session limits")
        self.ttl, self.capacity, self.clock = ttl, capacity, clock
        self._sessions = {}
        self._lock = RLock()

    @staticmethod
    def _key(token):
        return sha256(token.encode()).digest()

    def issue(self, account_id, workspace_id, installation_id, password_version, active_version):
        if not all(isinstance(v, str) and v.strip() for v in (account_id, workspace_id, installation_id)):
            raise ValueError("Session identity required")
        with self._lock:
            now = self.clock()
            self._sessions = {k: v for k, v in self._sessions.items() if v.expires_at > now}
            if len(self._sessions) >= self.capacity:
                raise RuntimeError("Session capacity reached")
            token = token_urlsafe(32)
            self._sessions[self._key(token)] = SessionBinding(account_id, workspace_id, installation_id,
                                                              password_version, active_version, now + self.ttl)
            return token

    def resolve(self, token, workspace_id, installation_id):
        if not isinstance(token, str) or not token or len(token) > 128:
            return None
        with self._lock:
            key = self._key(token)
            binding = self._sessions.get(key)
            if binding is None:
                return None
            if binding.expires_at <= self.clock():
                self._sessions.pop(key, None)
                return None
            if (binding.workspace_id, binding.installation_id) != (workspace_id, installation_id):
                return None
            return binding

    def revoke(self, token):
        with self._lock:
            self._sessions.pop(self._key(token), None)

    def revoke_account(self, account_id):
        with self._lock:
            self._sessions = {k: v for k, v in self._sessions.items() if v.account_id != account_id}
