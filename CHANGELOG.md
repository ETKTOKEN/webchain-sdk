# Changelog

## [1.1.0] – 2025-12-16

### 🔐 Security
- Enforced wallet ownership validation for CLI-signed transactions
- Prevented sender override via mismatched user ID
- Private key alone cannot move ETK without user OTP confirmation

### 🧠 SDK
- Improved internal sender verification flow
- No breaking API changes
- Fully backward compatible

### ⚠️ Important
- Exchanges and enterprises must pass OTP validation for all transfers