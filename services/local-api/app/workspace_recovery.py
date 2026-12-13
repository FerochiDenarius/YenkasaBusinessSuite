"""Shared identity and adapter contracts for offline workspace recovery.

Industry adapters own their schemas and record mappings. The core uses this
module to enforce identity and integrity invariants without copying service
owned tables or assuming a common industry schema.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol


class WorkspaceMismatch(ValueError):
    """Raised before any local or cloud workspace is changed."""


@dataclass(frozen=True)
class WorkspaceIdentity:
    organization_id: str
    workspace_id: str
    industry_id: str


def require_matching_workspaces(local: WorkspaceIdentity, cloud: WorkspaceIdentity) -> None:
    """Fail closed when a local database and cloud workspace are unrelated."""
    for key in ('organization_id', 'workspace_id', 'industry_id'):
        local_value = getattr(local, key).strip()
        cloud_value = getattr(cloud, key).strip()
        if not local_value or not cloud_value or local_value != cloud_value:
            raise WorkspaceMismatch(f'{key.replace("_", " ").capitalize()} does not match.')


def classify_workspace_identity(local: WorkspaceIdentity, cloud: WorkspaceIdentity) -> str:
    """Classify legacy identities without authorizing association or changing data."""
    if (not local.organization_id.strip() or not cloud.organization_id.strip()
            or not local.industry_id.strip() or not cloud.industry_id.strip()
            or local.organization_id != cloud.organization_id
            or local.industry_id != cloud.industry_id):
        return 'identity_mismatch'
    local_id, cloud_id = local.workspace_id.strip(), cloud.workspace_id.strip()
    if not local_id or not cloud_id:
        return 'legacy_verification_required'
    if local_id == cloud_id:
        return 'matching'
    if cloud_id == cloud.organization_id or local_id == local.organization_id:
        return 'legacy_verification_required'
    return 'identity_mismatch'


@dataclass(frozen=True)
class LegacyReconciliationPlan:
    local_before: WorkspaceIdentity
    cloud_before: WorkspaceIdentity
    canonical_workspace_id: str


def plan_legacy_reconciliation(
    local: WorkspaceIdentity,
    cloud: WorkspaceIdentity,
    *,
    verified_owner: bool,
    verified_association: bool,
    verified_backup: bool,
) -> LegacyReconciliationPlan:
    """Plan only; callers must establish evidence server-side and revalidate before writes."""
    if not (verified_owner and verified_association and verified_backup):
        raise WorkspaceMismatch('Verified ownership, association and backup are required.')
    if classify_workspace_identity(local, cloud) != 'legacy_verification_required':
        raise WorkspaceMismatch('Only verified legacy identity candidates may be reconciled.')
    # Never replace an existing non-legacy identifier with a numeric legacy ID.
    candidates = {
        identity.workspace_id.strip()
        for identity in (local, cloud)
        if identity.workspace_id.strip()
        and identity.workspace_id.strip() != identity.organization_id
    }
    if len(candidates) != 1:
        raise WorkspaceMismatch('A unique established workspace identifier is required.')
    canonical = next(iter(candidates))
    if len(canonical) > 36:
        raise WorkspaceMismatch('Workspace identifier exceeds the supported schema length.')
    return LegacyReconciliationPlan(local, cloud, canonical)


@dataclass(frozen=True)
class RecoveryCounts:
    """Stable record counts emitted by one industry-specific adapter."""
    entity_counts: tuple[tuple[str, int], ...]

    @classmethod
    def from_counts(cls, counts: dict[str, int]) -> 'RecoveryCounts':
        if any(not name or value < 0 for name, value in counts.items()):
            raise ValueError('Recovery counts must have names and non-negative values.')
        return cls(tuple(sorted(counts.items())))

    def matches(self, other: 'RecoveryCounts') -> bool:
        return self.entity_counts == other.entity_counts


class IndustryRecoveryAdapter(Protocol):
    """Industry-owned mapping contract; implementations must be idempotent."""

    industry_id: str

    def discover_compatibility(self, connection: object) -> dict[str, object]: ...

    def restore(self, source: object, staging: object, progress: object) -> RecoveryCounts: ...

    def validate(self, staging: object, expected: RecoveryCounts) -> RecoveryCounts: ...

    def sync_pending(self, local: object, cloud: object, checkpoint: object) -> int: ...


def validate_recovery(adapter: IndustryRecoveryAdapter, staging: object, expected: RecoveryCounts) -> None:
    """Reject incomplete or altered staging data before atomic registration."""
    actual = adapter.validate(staging, expected)
    if not expected.matches(actual):
        raise ValueError('Recovered record counts do not match the cloud source.')
