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


def verify_legacy_school_cloud_owner(cursor, local: WorkspaceIdentity, owner_id: int,
                                     local_password_hash: str) -> WorkspaceIdentity:
    """Read-only preflight: require replicated owner evidence, not names or counts.

    The caller must use the saved cloud association and an authenticated local
    owner. This does not authorize a write or replace backup verification.
    """
    from hmac import compare_digest

    if local.industry_id != 'SCHOOL_MANAGEMENT' or not local_password_hash:
        raise WorkspaceMismatch('School owner verification is required.')
    cursor.execute(
        'SELECT id, workspace_id, industry_profile FROM public.companies LIMIT 2'
    )
    rows = cursor.fetchall()
    if len(rows) != 1:
        raise WorkspaceMismatch('A single cloud organization is required.')
    cloud = WorkspaceIdentity(*(str(value or '') for value in rows[0]))
    if classify_workspace_identity(local, cloud) != 'legacy_verification_required':
        raise WorkspaceMismatch('Cloud identity is not an eligible legacy candidate.')
    cursor.execute(
        """SELECT password_hash, active FROM public.school_account_credentials
           WHERE company_id = %s AND account_type = 'OWNER' AND account_id = %s
           LIMIT 2""",
        (local.organization_id, str(owner_id)),
    )
    credentials = cursor.fetchall()
    if (len(credentials) != 1 or credentials[0][1] is not True
            or not isinstance(credentials[0][0], str)
            or not compare_digest(credentials[0][0], local_password_hash)):
        raise WorkspaceMismatch('Replicated cloud owner evidence does not match.')
    return cloud


def reconcile_legacy_school_cloud_identity(connection, local: WorkspaceIdentity,
                                           owner_id: int, local_password_hash: str,
                                           project_ref: str, database_name: str,
                                           backup_identity) -> str:
    """Reconcile only the legacy cloud alias; never rewrite local or business records.

    Internal service primitive, not a public endpoint. Caller must authenticate
    the local owner, validate the saved connection association and verify a local
    snapshot. backup_identity must durably persist and read back the supplied
    cloud metadata before returning; it is not a full database backup.
    Connection must be idle and dedicated to this operation.
    """
    from uuid import UUID

    if (local.industry_id != 'SCHOOL_MANAGEMENT'
            or str(UUID(local.workspace_id)) != local.workspace_id
            or not project_ref or not database_name):
        raise WorkspaceMismatch('Invalid school recovery association.')
    with connection.transaction():
        with connection.cursor() as cursor:
            cursor.execute("SET LOCAL lock_timeout = '5s'")
            cursor.execute("SET LOCAL statement_timeout = '30s'")
            cursor.execute('SELECT current_database()')
            if cursor.fetchone()[0] != database_name:
                raise WorkspaceMismatch('Cloud database association differs.')
            cursor.execute('LOCK TABLE public.companies, public.school_account_credentials, public.workspace_manifests IN SHARE ROW EXCLUSIVE MODE')
            cloud = verify_legacy_school_cloud_owner(cursor, local, owner_id, local_password_hash)
            if cloud.workspace_id != cloud.organization_id:
                raise WorkspaceMismatch('Only an established legacy cloud alias can be replaced.')
            cursor.execute('SELECT workspace_id FROM public.workspace_manifests LIMIT 1')
            if cursor.fetchone() is not None:
                raise WorkspaceMismatch('Existing cloud manifest requires a separate authorized recovery.')
            cursor.execute('SELECT count(*) FROM public.school_records')
            count = cursor.fetchone()[0]
            evidence = {
                'organizationId': cloud.organization_id,
                'workspaceId': cloud.workspace_id,
                'industryId': cloud.industry_id,
                'projectRef': project_ref,
                'databaseName': database_name,
                'schoolRecordCount': count,
                'manifestPresent': False,
            }
            if backup_identity(evidence.copy()) != evidence:
                raise WorkspaceMismatch('Cloud identity backup verification failed.')
            cursor.execute(
                """UPDATE public.companies SET workspace_id = %s
                   WHERE id::text = %s AND workspace_id = %s AND industry_profile = %s""",
                (local.workspace_id, local.organization_id, cloud.workspace_id, local.industry_id),
            )
            if cursor.rowcount != 1:
                raise WorkspaceMismatch('Cloud identity changed during recovery.')
            cursor.execute(
                """INSERT INTO public.workspace_manifests
                   (workspace_id, schema_version, organization_id, industry_id,
                    project_ref, database_name, generation)
                   VALUES (%s, 1, %s, %s, %s, %s, 1)""",
                (local.workspace_id, local.organization_id, local.industry_id, project_ref, database_name),
            )
            cursor.execute('SELECT id, workspace_id, industry_profile FROM public.companies LIMIT 2')
            rows = cursor.fetchall()
            if len(rows) != 1:
                raise WorkspaceMismatch('Cloud organization count changed.')
            require_matching_workspaces(local, WorkspaceIdentity(*(str(v or '') for v in rows[0])))
            cursor.execute('SELECT count(*) FROM public.school_records')
            if cursor.fetchone()[0] != count:
                raise WorkspaceMismatch('School record count changed during recovery.')
    return local.workspace_id
