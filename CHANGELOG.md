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