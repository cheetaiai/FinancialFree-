# FinancialFree Android Build Directory (`apk/`)

**Package**: `com.financialfree.app` | **Version**: `6.5.0` (`versionCode 60500`) | **Target SDK**: `35` (`minSdk 24`)

## Release Binaries (`apk/`)

| File | Size | SHA-256 |
|---|---:|---|
| `FinancialFree-v6.5.0-release.apk` | `18,997,725` B (`18.12 MiB`) | `fde4f277f666c84a6a367d3f849c570ac5c23c012250bc4b041a49d8081bd3ee` |
| `FinancialFree-v6.5.0-release.aab` | `8,165,240` B (`7.79 MiB`) | `3ecccec4df5ce3d5575c32be9e761b5ba3d6ac7d82627a2db3177cccd5af9c33` |
| `FinancialFree-v6.5.0-debug.apk` | `21,156,946` B (`20.18 MiB`) | `2a36946dcba9d315fa54f2921c31f8c7612710b557309272f88af2514901c0e0` |

Verify checksums locally:
```bash
cd apk && sha256sum -c SHA256SUMS.txt
```

## Certificate Fingerprints
- **Release SHA-256**: `D8:FA:AF:F1:03:DB:10:36:F6:14:EC:D3:90:06:16:84:7E:43:03:74:98:D8:0B:D3:3C:7B:CC:3B:A0:4E:B7:99`
- **Debug SHA-256**: `2E:2A:25:CC:87:5F:94:66:7F:61:E4:B5:CE:A1:B4:8C:97:51:1B:9E:86:19:E5:81:D9:E2:03:03:26:30:FD:D7`

## Building Release Binaries From Source
Provide your keystore via environment variables (never commit `.jks`/`.keystore` files):
```bash
export RELEASE_KEYSTORE_PATH=/path/to/release.jks
export RELEASE_KEY_ALIAS=financialfree
export RELEASE_STORE_PASSWORD="***"
export RELEASE_KEY_PASSWORD="***"
./build-apk-aab.sh
```
