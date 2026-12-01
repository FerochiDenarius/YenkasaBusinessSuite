# Shared Telemetry SDK Impact and Regression Report

**Date:** 2026-12-01  
**Repository:** YenkasaBusinessSuite  
**Checkpoint:** `15da009` (`fix: preserve telemetry event queue scope`)  
**Scope:** Impact analysis and focused regression validation before any shared SDK reversion.

## Decision

No shared SDK changes were reverted. The SDK is consumed by School Management and Block Factory/BuildersStock for installation registration, heartbeat/device identification, feedback, diagnostics and bug reports. Reverting it wholesale would risk breaking both industries and the Developer Console integration. Two specific defects were isolated and corrected while retaining the shared behavior.

## Dependency and regression impact

| Area | Dependency / risk | Finding |
|---|---|---|
| Installation registration and identification | `TelemetryClient.enroll`, persisted credentials, queued registration events | The SDK stores the Developer Console installation key and stable installation ID. Existing key-only credential files remain supported; the ID is backfilled from registration/event payload and persisted. A wholesale revert could regress identity continuity. |
| Developer Console connectivity | SDK HTTP transport and durable SQLite outbox | HTTP 408, 429 and 5xx responses must raise a retryable transport error. A recent transport change did not do this, allowing the sender to treat a failed post as success and lose a queued event. Corrected; retryable failures now remain queued. |
| Feedback and bug reporting | Shared `FeedbackEvent` model/client and Developer Console registration API | Both applications use this client and event model. Optional report type, industry, organization/branch labels, OS and sanitized diagnostics are retained. Removing the shared additions would break newer feedback payloads across industries. |
| Branch and branchless applications | `enroll(..., branch=None, ...)` and optional branch metadata | Branch is optional and branchless School Management remains supported. Existing branch-aware BuildersStock/Block Factory events remain associated with their branch. No branch requirement was added. |
| Existing installation credentials | Credential store and `installation_key` | Existing credentials are preserved; missing installation IDs are safely populated when available. No credential reset or format-breaking migration is required. |
| License server integration | No direct `TelemetryClient` dependency found in the inspected call paths | Licensing is separate from Developer Console telemetry. The SDK edits do not change license verification or signed license tokens. This is a source/dependency review, not a live licensing-server test. |
| Local/cloud business database operations | SDK uses its own local telemetry outbox and Developer Console API; it does not own business SQLite/PostgreSQL connections | No business database or cloud synchronization configuration is changed by these SDK corrections. Backend regression suites passed; no live customer database writes were performed. |

## Root causes and narrow corrections

1. In the vendored SDK `client.py`, `_queue` had been indented within `enroll`, so ordinary telemetry clients had no `_queue` method. This broke feedback/event queuing. It is now a `TelemetryClient` method.
2. The transport error path treated permanent 4xx responses distinctly but failed to raise a retryable error for 408, 429 and server errors. This could mark unsent events as sent. The transport now raises `TelemetryTransportError` for retryable HTTP failures and `TelemetryPermanentError` for permanent client failures.
3. Existing credential files may not contain `installation_id`. The client now backfills and persists it from a valid event payload while retaining the existing installation key.
4. Pending count now reports retryable/pending events; permanently failed events are separately counted. This preserves visibility without treating permanent failures as active delivery attempts.

## Changes and checkpoint state

- Checkpoint commit `15da009` was created before any rollback decision. No rollback was performed.
- SDK source corrections are limited to `client.py`, `models.py`, `queue.py` and `transport.py` under `packages/yenkasa-telemetry-sdk`.
- Regression coverage was added for enrollment/identity persistence, branchless and branch-aware payloads, retryable/permanent HTTP outcomes, durable retry behavior and permanent-failure counting.
- Corresponding SDK source and tests were synchronized to the standalone SDK checkout and the Developer Console SDK package. Existing unrelated Developer Console changes were left untouched.

## Validation evidence

| Target | Executed result |
|---|---|
| BusinessSuite telemetry SDK | 11 tests passed |
| BusinessSuite backend | 41 tests passed; one existing Starlette deprecation warning |
| BusinessSuite desktop | 8 tests passed across 4 files |
| BuildersStock backend with its SDK copy | 28 tests passed |
| BuildersStock backend using corrected standalone SDK source | 28 tests passed |
| BuildersStock desktop | 1 test passed |
| Developer Console desktop | 2 tests passed |
| Standalone telemetry SDK | 11 tests passed |
| Developer Console SDK package copy | 11 tests passed |
| `git diff --check` | Passed for SDK source worktrees |

These are automated regression tests. They do not establish live Developer Console delivery, live cloud database synchronization, license-server connectivity, or packaged installer behavior. No end-to-end telemetry event was sent to a production Developer Console from this validation.

## Remaining boundaries

- The packaged BusinessSuite DMG was built earlier, but its code-signature verification failed because no valid macOS signing identity is installed; notarization was skipped. It must not be represented as a signed production installer.
- The package build used in this session did not contain Developer Console endpoint/enrollment configuration, so telemetry delivery from that DMG is not validated.
- BusinessSuite's `school-management` branch has no upstream configured at report time. The checkpoint and SDK changes need explicit repository publication after the scoped commits are finalized.
- Windows runtime validation was not performed on this macOS host.
