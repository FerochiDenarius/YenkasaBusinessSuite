# School Management Synchronization Recovery

Date: 19 December 2026
Target version: 0.1.20
Branch: dev/school-fees-v0.1.20

## 1. Original Problem

School Management synchronization repeatedly failed
while uploading school fee payments.

Observed error:
- Exception: ForeignKeyViolation
- PostgreSQL SQLSTATE: 23503
- Table: school_fee_payments
- Constraint: fk_cloud_school_fee_payment_company_student

The failed transaction prevented the current batch
from committing and synchronization repeatedly restarted.

## 2. Audit Findings

- Total pending operations observed: 942
- Pending fee payments: 33
- Payments with valid local students: 33
- Missing local students: 0
- Payments referencing students without sync history: 32
- Payments referencing previously synchronized students: 1

Local SQLite integrity and foreign key checks passed.

The cloud database correctly rejected payments whose
required student relationships were unavailable.

## 3. Root Cause

The synchronization engine prioritized student records
before financial records but did not verify that required
student records actually existed in the cloud.

The existing recovery mechanism relied on previous
outbox history and did not guarantee cloud availability.

The exact historical reason for missing student uploads
has not yet been established.

## 4. Implemented Repair

File:
services/local-api/app/main.py

Function:
sync_school_outbox_entries

Before uploading a school fee payment:

1. Verify the student ID and organization in PostgreSQL.
2. If missing, locate the original student in SQLite.
3. Validate the student's organization and resource type.
4. Insert the missing student without overwriting records.
5. Verify the recovered student identity.
6. Reject conflicting student identities.
7. Proceed with payment and allocation synchronization.

Existing foreign key constraints remain unchanged.

Student IDs, payment IDs, receipt numbers and financial
records are preserved.

## 5. Live Synchronization Progress

The synchronization interface was also improved to show:

- Processed operations
- Committed operations
- Remaining operations
- Current entity type
- Current batch
- Total batches
- Percentage processed

Synchronization controls are disabled during active sync.

Modified files:
- services/local-api/app/main.py
- apps/desktop/src/renderer/api.ts
- apps/desktop/src/industries/school-management/SchoolSyncPage.tsx

## 6. Test Results

Existing synchronization tests:
- 29 passed
- 1 failed
- 1 skipped
- 99 deselected

The existing academic year authorization test continues
to return HTTP 403 instead of HTTP 200.

No new failures were observed after the recovery patch.

The real PostgreSQL integration test was skipped in
the post-patch test run.

Live application testing progressed beyond school fees
to attendance after applying the recovery patch.

Full synchronization completion remains to be verified.

## 7. Security Requirements

Never disable foreign key constraints to resolve sync errors.

Never overwrite conflicting student identities.

Never delete pending financial records to clear the queue.

Never generate duplicate receipts during retries.

Preserve organization isolation and authorization checks.

## 8. Remaining Work

- Verify complete live synchronization.
- Add dedicated student dependency recovery tests.
- Verify academic year and term dependencies.
- Verify fee assignment dependencies.
- Implement financial operation failure isolation.
- Implement controlled retries and backoff.
- Retain synchronization progress after failure.
- Investigate the existing authorization test failure.
- Implement secure offline fee collection.
- Improve caching and pagination.
- Run complete regression tests.
- Build and manually test v0.1.20 before publication.

## 9. Future Architecture

Adopt dependency-aware synchronization across:

- School Management
- Builders Stock
- Beverage Manufacturing

Parent records must be verified before dependent
records are delivered to the cloud.

This document records a development checkpoint,
not a production release approval.
