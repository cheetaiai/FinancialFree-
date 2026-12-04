# FinancialFree Android Build Directory (`apk/`)

**Package**: `com.financialfree.app` | **Version**: `6.5.0` (`versionCode 60500`) | **Target SDK**: `35` (`minSdk 24`)

## Release Binaries (`apk/dist/` & `apk/`)

| File | Size | SHA-256 |
|---|---:|---|
| `FinancialFree-v6.5.0-release.apk` | `19,004,029` B (`18.12 MiB`) | `95449dd370802de091e2789b14b80e5927a00571aba71bd53ecc5afa36f1f5de` |
| `FinancialFree-v6.5.0-release.aab` | `8,164,303` B (`7.79 MiB`) | `813fc4db3de007772be597f88a3bdc315dad238d7241947169464c653c47062f` |
| `FinancialFree-v6.5.0-debug.apk` | `21,162,954` B (`20.18 MiB`) | `44e3ee80d8b956dafbcda3084b0addfaceb1db573396d5194b545054ed932268` |

Verify checksums locally:
```bash
cd apk/dist && sha256sum -c ../SHA256SUMS.txt
```

## Certificate Fingerprints
- **Release SHA-256**: `88:77:25:F6:73:23:A6:76:26:42:1B:CE:ED:30:17:2C:9E:8F:89:47:C3:30:2B:E3:2C:50:A9:5C:60:3B:A8:74`
- **Debug SHA-256**: `BB:93:60:92:01:5B:0F:EF:75:BE:B4:3D:7C:18:24:8D:41:76:A7:2A:B2:C5:B9:B7:04:1D:9C:FC:B0:8F:C4:57`

## Building Release Binaries From Source
Provide your keystore via environment variables (never commit `.jks`/`.keystore` files):
```bash
export RELEASE_KEYSTORE_PATH=/path/to/release.jks
export RELEASE_KEY_ALIAS=financialfree
export RELEASE_STORE_PASSWORD="***"
export RELEASE_KEY_PASSWORD="***"
./build-apk-aab.sh
```
