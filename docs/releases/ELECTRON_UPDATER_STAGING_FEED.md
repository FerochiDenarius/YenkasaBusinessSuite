# Electron Updater staging feed contract

The desktop client uses `electron-updater` 6.8.12 with the generic provider and the `beta` channel. The Worker feed base is:

`https://yenkasa-update-server-staging.enkasa-ontrol-enter.workers.dev/v1/electron-updater/windows/x64/`

The channel metadata file must be served as `beta.yml`. The client independently verifies the Yenkasa `/v1/check` Ed25519-signed manifest before accepting feed metadata and again before installation.

## Metadata

Generate `beta.yml` using the standard electron-builder generic-provider format:

```yaml
version: 0.1.7
files:
  - url: YenkasaBusinessSuite-0.1.7-x64.exe
    sha512: <base64-encoded SHA-512 of the complete signed installer>
    size: <exact installer size in bytes>
path: YenkasaBusinessSuite-0.1.7-x64.exe
sha512: <same base64-encoded SHA-512>
releaseDate: '<UTC ISO-8601 timestamp>'
releaseNotes: '<release notes>'
```

`version`, installer file name, size, SHA-512 and notes must agree with the corresponding fields in the Ed25519-signed Yenkasa release manifest. The signed manifest must include both lowercase-hex SHA-256 and base64 SHA-512 of the final signed installer. The client rejects mismatched feed metadata, verifies the downloaded file against both signed digests, and electron-updater verifies the Authenticode publisher before installation.

## R2 layout and Worker behavior

Store immutable release artifacts in the staging R2 bucket under:

```text
business-suite/windows/x64/beta/
  beta.yml
  YenkasaBusinessSuite-0.1.5-x64.exe
  YenkasaBusinessSuite-0.1.5-x64.exe.blockmap
  YenkasaBusinessSuite-0.1.7-x64.exe
  YenkasaBusinessSuite-0.1.7-x64.exe.blockmap
```

The Worker must serve the current `beta.yml` at the feed base URL plus `beta.yml`, and each relative installer URL at that same prefix. Preserve the adjacent blockmap for differential downloads. Artifact objects must be immutable and support HTTP range requests; metadata should not be served from a stale cache. Do not expose R2 credentials or sign the generic metadata as a substitute for the signed Yenkasa `/v1/check` response.

The `/v1/check` response must continue to carry the canonical Ed25519 signature, existing key ID and staging/platform/channel constraints. Its signed manifest must bind the same version, file name, byte size, SHA-256, SHA-512 and release notes as `beta.yml`. The Worker must not publish the installer until signing and both digest values have been verified.

The desktop build pins Authenticode verification to `CN=Yenkasa Soft-O-Tech`, signs with the existing Yenkasa certificate thumbprint, and uses the existing per-machine NSIS GUID. Keep staging artifacts separate from production and never replace an existing release object in place.

## Built staging artifacts

These are local, signed artifacts only; they have not been uploaded or published.

| Version | Installer | Size (bytes) | SHA-256 (lowercase hex) | SHA-512 (base64) |
| --- | --- | ---: | --- | --- |
| 0.1.5 | `YenkasaBusinessSuite-0.1.5-x64.exe` | 117509632 | `e06256f994bfccb60a2cef81a5ae82d2c2a6bf21cb35a174af0ebefc47322cc8` | `H75ouM40zWye2pR0PJuruqx+xrqaxpy3YhawcNXs5zTy+OkKXBl5xOQ2BVqfMS4WWBMdRKf7rSxy8QP+RRBtWQ==` |
| 0.1.7 | `YenkasaBusinessSuite-0.1.7-x64.exe` | 117515440 | `616d657ad0f1151c5dab6f2209e093ebc36dd606af6ea3172e0b67a5b5889cd2` | `b+Zk0t2EMRA9ouqHwdjXJhazL8i6Ku59mHsbRbr541OEeLlhCxvPpIhPkZKgYbmCmBxqWpARGxW4oc8JI04MMg==` |

electron-builder generated a standard `beta.yml` for each installer with the matching version, relative URL, size, SHA-512 and release date. Those generated files do not include `releaseNotes`; the branded update screen obtains release notes from the Ed25519-signed Yenkasa manifest. If the Worker adds release notes to `beta.yml`, they must exactly match the signed manifest. These digests apply to the final signed installer bytes.
