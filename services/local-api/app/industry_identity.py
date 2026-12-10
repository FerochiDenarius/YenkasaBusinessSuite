"""Shared identity policy. The host supplies fresh records from its existing database."""
from dataclasses import dataclass
from .industry_sessions import IndustrySessions

@dataclass(frozen=True)
class AccountSnapshot:
    account_id: str
    company_id: str
    workspace_id: str
    installation_id: str
    industry: str
    password_version: int
    active_version: int
    active: bool
    device_activated: bool
    branch_ids: tuple[str, ...]
    permissions: tuple[str, ...]

class IndustryIdentity:
    def __init__(self, sessions: IndustrySessions, load_account, workspace_id, installation_id, industry):
        self.sessions = sessions
        self.load_account = load_account
        self.workspace_id = workspace_id
        self.installation_id = installation_id
        self.industry = industry

    def introspect(self, token):
        binding = self.sessions.resolve(token, self.workspace_id, self.installation_id)
        if binding is None:
            return None
        account = self.load_account(binding.account_id)
        if account is None or (
            account.account_id, account.workspace_id, account.installation_id, account.industry,
            account.password_version, account.active_version
        ) != (
            binding.account_id, self.workspace_id, self.installation_id, self.industry,
            binding.password_version, binding.active_version
        ) or account.active is not True or account.device_activated is not True:
            self.sessions.revoke(token)
            return None
        if not account.company_id or not account.branch_ids:
            self.sessions.revoke(token)
            return None
        return {
            "account_id": account.account_id, "company_id": account.company_id,
            "workspace_id": account.workspace_id, "installation_id": account.installation_id,
            "industry": account.industry, "active": True, "device_activated": True,
            "branch_ids": sorted(set(account.branch_ids)),
            "permissions": sorted(set(account.permissions)),
        }
