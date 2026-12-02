# Developer Console Application Onboarding Standard

This contract is mandatory for every Yenkasa desktop application and industry package. It prevents application-specific registration and feedback integrations from diverging.

## Trust boundaries

- Distributed applications contain no service-role key, developer password, reusable master token, or database credential.
- The Developer Console administrator creates short-lived, revocable enrollment authorization.
- A license/provisioning service returns a company/application-scoped enrollment authorization only after validating the customer license and installation request.
- Raw enrollment tokens are returned once and stored centrally only as SHA-256 hashes.
- A successful local queue operation is not remote delivery. Only an acknowledged registration/telemetry response is `REGISTERED` or `DELIVERED`.

## Required identifiers

- `application_key`: registered, immutable application identifier.
- `source_company_id`: stable organization identifier within the application/workspace.
- `installation_id`: persistent random UUID created once per local installation; never derived from MAC/IP.
- `source_branch_id`: optional. Omit for branchless industries such as School Management.
- `event_id` / `X-Idempotency-Key`: UUID retained across retries.

## Standard workflow

1. Register the application in Developer Console `applications`.
2. Provision a short-lived token scoped to `application_key` and preferably `source_company_id`.
3. Application authenticates the customer/user through its operational identity system.
4. New installation calls `POST /v1/enrollment` with application, company, optional branch, and detected device metadata.
5. Console atomically validates and consumes the token, upserts company/optional branch/installation, and returns a unique installation credential.
6. The application stores the installation credential securely and marks local activation `REGISTERED` only after the response is persisted.
7. Heartbeats, feedback, errors, and metadata use the installation credential and idempotency keys.
8. Revocation disables the installation credential; known revocation blocks access according to product security policy.

## Canonical endpoints

- `POST /v1/enrollment` — one-time installation registration.
- `POST /v1/telemetry` — heartbeats, metadata, diagnostics, and lifecycle events.
- `POST /v1/feedback` — feedback, attachments, and user follow-ups.

## Branch independence

Branch is optional in SDK models, API payloads, database records, Console filters, and provisioning. Never create a dummy branch. BuildersStock and manufacturing apps may send a branch; School Management and future branchless industries omit it.

## Offline behavior

- Previously registered installations may operate offline according to the application security policy.
- Feedback is written to a durable local outbox before transmission.
- Retries retain the same event ID, survive restarts, use bounded backoff, and cannot create duplicate remote records.
- First-time offline activation requires an explicit product security policy; it must not silently bypass registration.

## Release gates

Every release must verify: application registration; scoped token creation/expiration/revocation; branchless and branch enrollment; duplicate installation prevention; remote database persistence; Console UI visibility; feedback round-trip; offline retry; revoked-device enforcement; Windows; macOS; and that the packaged industry bundle matches shared source.

## Deployment requirements for the current implementation

1. Install Supabase CLI and authenticate with an authorized project access token.
2. Link the Developer Console project.
3. Apply migrations through `0010_enrollment_token_provisioning.sql`.
4. Deploy `supabase/functions/registration-api`.
5. Configure the public registration API URL in the trusted provisioning service.
6. Implement or provide the existing license-service endpoint that exchanges a validated license/installation request for a short-lived company/application-scoped enrollment token.
7. Never place that raw token in a general production installer or source control.

## License provisioning exchange contract

Every new Yenkasa application uses the same trusted exchange. The desktop sends its existing license proof plus `application_key`, stable `source_company_id`, persistent `installation_id`, application version and a random request nonce to the license/provisioning service. The service validates entitlement and ownership before issuing a short-lived enrollment authorization scoped to that application/company/installation request. `source_branch_id` is optional.

The response contains only the public Developer Console registration URL, the one-time enrollment token and its expiry. It never contains Supabase service-role credentials, developer credentials or a reusable master token. The desktop immediately exchanges the token at `/v1/enrollment`, securely stores the returned installation credential, and discards the enrollment token.

Required provisioning-service controls:

- authenticated license/entitlement validation;
- application allow-list and immutable application key;
- organization ownership validation;
- installation-bound nonce/idempotency handling;
- short expiry, limited uses, revocation and audit trail;
- rate limiting and replay detection;
- TLS only and no secrets in logs;
- consistent branch-optional request/response schema.

The current workspace does not contain this service. Supplying an API URL alone is insufficient: the service repository/deployment target and its existing license authentication contract are required before the desktop client can be connected securely.

## Current Supabase deployment procedure

From the Developer Console repository, using a Supabase personal access token authorized for project `zzbdrzxyrwywrbmqietk`:

```powershell
$env:SUPABASE_ACCESS_TOKEN='<authorized token>'
npx supabase link --project-ref zzbdrzxyrwywrbmqietk
npx supabase db push --include-all
npx supabase functions deploy registration-api --project-ref zzbdrzxyrwywrbmqietk --no-verify-jwt
```

After deployment, verify migration `0010_enrollment_token_provisioning.sql`, create an isolated scoped test token through the Developer Console UI, enroll a test installation, verify the remote database row and Console Devices page, then submit feedback and verify the report in both the remote database and Console Feedback page.