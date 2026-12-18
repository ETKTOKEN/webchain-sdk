# Changelog

## 1.3.1

- Fix CLI lockout after a declined WVM-20 or native ETK transfer. An authenticated
  gateway result confirming closure without a debit lets the CLI archive that
  operation and start a fresh transfer.
- Keep recovery records when the outcome is unknown or still pending. Recovery
  checks the original operation and never submits another payment.
- Keep local signing, validator checks, and per-transaction OTP requirements unchanged.

## 1.3.0

- Add WVM-20 CLI transfers for enrolled PQC validators, with exact amounts, local signing and scoped OTP.
- Add read-only WVM-20 availability and receipt recovery. Existing ETK commands remain unchanged.
- Verified a live 0.01 WUSD transfer on Windows using local PQC signing and transaction-specific OTP.

## 1.2.0

- Added terminal ETK sends for eligible legacy and current-flow PQC validators, with local signing and transaction-bound OTP under existing WebChain policy.
- Added standalone ML-DSA-65 wallet creation and encrypted PEM recovery. Current-flow enrolled wallets use their encrypted E-TALK JSON backup for live PQC sends.
- Added receipt recovery for an interrupted send, and clearer transaction status. Block lookup accepts decimal, hexadecimal and block hash.
- Verified both live ETK signing modes on Windows against the same executable code in RC8. WVM-20 sending is outside this release.

## 1.2.0-rc.8

- Added locally signed legacy and enrolled PQC ETK CLI flows for the R2 W8 SDK route, with a recovery record before submission.
- Live mode refuses private-key arguments and custom RPC origins. Live W8 verification was completed on Windows.

## 1.2.0-rc.7

- Preserve all 18 ETK decimal places when building a dry-run transfer.
- Hide the interactive secp256k1 key prompt and normalize decoded addresses.
- Retain RC6 receipt handling and local wallet recovery. Live CLI transfer remains unavailable.

## 1.2.0-rc.6

- The CLI reports failed receipts as failed, not successful just because the status string is nonempty.
- Invalid and missing transaction lookups return a failure exit status.
- Wallet creation, recovery and both gateway read paths are unchanged. CLI transfer remains dry-run only; no new gateway, browser sign-in, or live-send support is included.

## 1.2.0-rc.4 (candidate)

- Preserve hexadecimal keys as strings during CLI import and fail invalid imports.
- Repair transaction lookup and forward explicit nonces to the local signer.
- Keep CLI transfer dry-run only; refuse private-key forwarding to the RPC transport.
- Update the package version and Windows-safe file names.

# Changelog

## [1.1.1] – 2025-12-20

### � Dependency & SDK Stability Update
- Migrated transaction handling from deprecated `ethereumjs-tx` to `@ethereumjs/tx` v4
- Integrated `@ethereumjs/common` and `@ethereumjs/util` for modern Ethereum-compatible transaction building
- Removed legacy `ethereumjs-tx` dependency completely
- Clean dependency tree confirmed via `npm ls`

### 🔐 Wallet & Cryptography
- Verified wallet generation and import using `secp256k1` and `keccak`
- Ensured deterministic address derivation matches on-chain expectations
- No changes required in `wallet.js` after final validation

### 🧪 CLI Verification (Fully Tested)
- CLI boots correctly and displays help menu when no command is provided
- `version` command correctly reports **WebChain CLI v1.1.1**
- Wallet creation and generation confirmed working
- Chain info, ETK balance, and validator queries confirmed functional
- ETK transfer flow validated:
  - Transaction creation successful
  - User wallet ownership validation enforced
  - OTP-based authorization working as expected
  - Transactions rejected for mismatched user–wallet pairs
  - Transactions accepted for valid user–wallet pairs

### 🔒 Security (No Regression)
- Mandatory OTP confirmation remains enforced
- Wallet ownership validation remains mandatory
- Private key alone is insufficient to move ETK funds

### ✅ Compatibility
- No breaking changes
- Fully backward compatible with v1.1.0
- Safe for production use and npm publication