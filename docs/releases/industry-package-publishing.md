# Industry package release setup

The release workflow builds the School Management and Block Factory bundles, creates a signed `industry-registry.json`, calculates SHA-256 checksums, builds platform installers, and publishes a GitHub prerelease. The desktop client downloads public release assets and verifies them locally; it does not contain a GitHub token.

## Required repository secret

In GitHub, open **FerochiDenarius/YenkasaBusinessSuite → Settings → Secrets and variables → Actions → New repository secret** and create:

- Name: `INDUSTRY_SIGNING_PRIVATE_KEY`
- Value: the full PEM contents of the Ed25519 private key matching key ID `yenkasa-industry-2026-01`.

For the currently embedded public key, the local key file created for this development run is `/private/tmp/yenkasa-package-signing/private.pem`. Copy its contents locally into the GitHub secret form; never paste the private key into an issue, chat, repository, or workflow log. GitHub’s automatic `GITHUB_TOKEN` is sufficient for publishing releases, so no personal access token is required.

The matching public key is embedded in `packages/industry-registry/src/index.ts`. If the signing key is rotated, embed and review the new public key and key ID before changing the Actions secret; maintain the old trusted key until previously published releases no longer need verification.

## Triggering a preview

After the secret is set and the Windows self-hosted runner is online with `Windows` and `X64` labels, run **Build and Publish Yenkasa Installers and Industry Packages** using `workflow_dispatch`, or push an `industry-packages-v*` tag. The workflow publishes the core installers and both signed industry packages as a prerelease. Confirm all matrix jobs complete before sharing the release URL.

## Signing caveat

The Ed25519 signature authenticates industry package manifests and hashes. It is separate from operating-system installer signing. macOS Developer ID/notarization and Windows Authenticode credentials are not currently configured; unsigned installers may receive operating-system security prompts.
