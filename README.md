# WebChain JavaScript SDK and CLI

Use the WebChain SDK to read WVM network data, manage local wallets, and authorize native ETK transfers from an eligible E-TALK validator wallet. WebChain is a WVM chain with an EVM-compatible JSON-RPC interface. Its mainnet chain ID is `1000001`.

Native ETK commands are unchanged. This release adds WVM-20 transfers for eligible PQC-enrolled validators.

## Get started

Use Node.js 24 with native ML-DSA-65 support. Install the exact release or archive you intend to use:

```sh
npm install "webchain-blockchain-sdk@1.3.0"
npx --no-install webchain version
npx --no-install webchain --help
```

For a downloaded release package, replace the npm package reference with the path to its `.tgz`. On Windows PowerShell, use `npm.cmd` and `npx.cmd` if PowerShell blocks the script wrappers. Use the installed `webchain` command, or prefix the examples below with `npx.cmd --no-install` on Windows and `npx --no-install` elsewhere.

## Send native ETK

```sh
webchain transfer SENDER RECIPIENT 0.01 --user-id USER_ID --mode legacy
webchain transfer SENDER RECIPIENT 0.01 --user-id USER_ID --mode pqc --pqc-backup ./encrypted-validator-backup.json
```

Replace the uppercase placeholders with the matching sender address, recipient address and E-TALK user ID. Specify an exact decimal amount with up to 18 fractional digits. WebChain may refuse an amount it cannot represent exactly; the CLI does not round it.

1. Use an interactive terminal. Inspect the wallet mode, sender, recipient and amount. Type `SEND` only if they are all correct.
2. For legacy, enter the matching secp256k1 key at the hidden prompt. For PQC, point the CLI to the **current enrollment flow’s version 2 encrypted E-TALK validator JSON backup** and unlock it with the hidden passphrase prompt. This is not the standalone SDK PEM file or the original pilot credential. Do not re-enroll or change your wallet to force an incompatible backup to work.
3. Enter the transaction OTP at the hidden prompt. Look for `Confirmed receipt:`, then run `webchain tx HASH` to check its status and details.

Private keys, backups and passphrases stay on your computer. The CLI sends a transaction-specific proof and OTP to the official WebChain endpoint. Live mode refuses inline private keys, key-file arguments, a manual nonce and custom RPC endpoints. WebChain still checks account and wallet binding, validator eligibility, Method 101 and the transaction OTP. A private key or a standalone wallet by itself does not authorize a transfer. An enrolled PQC wallet cannot use legacy mode as a fallback.

### If a receipt is missing

```sh
webchain transfer --recover SENDER
```

This looks up the original operation and does not submit another payment. After the OTP step, if there is no confirmed outcome, keep the recovery record under `~/.webchain-sdk/receipts/`; do not delete it, clear a lock or start a new transfer while the original is unresolved. The record contains a scoped signature, not the wallet key, passphrase or OTP. Treat it as private.

If a quote is rejected **before** the confirmation prompt, no payment was submitted. Check that the clock is synchronized (on Windows, **Date & time → Sync now**). If a fresh quote still fails, report the error without sharing any key, backup, passphrase or OTP. Do not bypass expiry or edit a quote.

## Send WVM-20 from an enrolled validator

```sh
webchain token-status
webchain token-transfer SENDER RECIPIENT 0.01 --token-id 14 --user-id USER_ID --pqc-backup ./encrypted-validator-backup.json
webchain token-transfer --recover SENDER
```

Use Node.js 24. Token ID 14 is WUSD on WebChain mainnet; use the canonical ID of the token you intend to send. The amount is an exact decimal in that token's units, not ETK. The enrolled validator backup and passphrase stay on your PC. Verify the token ID, amount and full recipient in the OTP email. There is no legacy-key fallback, custom transfer RPC, or inline passphrase.

If the submit response is unclear, use read-only recovery and do not send again. Token receipts are separate from ETK receipts under `~/.webchain-sdk/token-receipts/`. Keep any pending file and do not clear a lock to retry. The file contains a scoped proof, not the backup, passphrase, OTP, or prepare ticket.

## Wallets and backup formats

```sh
webchain wallet create
webchain wallet create --type secp256k1
webchain wallet create --type pqc
webchain wallet restore-pqc ./webchain-pqc-ADDRESS.encrypted.pem
```

- **Standalone PQC (ML-DSA-65):** Create an encrypted PKCS#8 PEM locally with a strong passphrase of 24–256 UTF-8 bytes. The private key is not printed. `wallet restore-pqc` unlocks that PEM locally and prints the same standalone address. This does not link an account or enroll a credential. Keep the backup and passphrase safe and separate.
- **Current E-TALK PQC enrollment:** Preserve the existing wallet and its version 2 encrypted JSON backup. Use that JSON with `transfer --mode pqc`. `wallet restore-pqc` is for standalone PEM backups, not enrolled JSON backups.
- **Legacy (secp256k1):** Legacy generation hides the private key and does not save it. Treat that result as disposable. `wallet import <privateKey>` derives a legacy address locally but takes a positional secret; use it only with disposable fixtures, never a funded wallet key. For a funded-wallet transfer use the hidden prompt.
- **Address format:** Both modes use `0x` plus 40 hex digits. A standalone PQC address is the last 20 bytes of SHA-256 over UTF-8 `WebChain standalone wallet address v1:ML-DSA-65`, a NUL byte, and the public key’s DER SubjectPublicKeyInfo. Enrolling an existing eligible WebChain wallet does not change its address. Verify receiving and authorized recovery before funding a new wallet.

## Complete CLI reference

| Command | What it does |
| --- | --- |
| `webchain version` | Print the installed CLI version. |
| `webchain wallet create [--type pqc\|secp256k1]` | Create a local wallet. Without a type, an interactive terminal offers a picker. `--show-private-key` is a legacy option, not supported for PQC or recommended for production. |
| `webchain wallet import <privateKey>` | Import a disposable secp256k1 fixture to derive its address locally. |
| `webchain wallet restore-pqc <file>` | Recover a standalone PQC address from its encrypted PEM. |
| `webchain transfer <from> <to> <amount> --user-id <id> --mode <legacy\|pqc>` | Authorize a live native ETK send. Add `--pqc-backup <path>` for PQC. |
| `webchain transfer <from> <to> <amount> --user-id <id> --dry-run` | Build and sign a disposable legacy transaction without an OTP or submission. Dry runs can read a nonce from the network. Use `--private-key-file <path>` for a disposable key or the hidden prompt. Supports `--nonce <number>` and `--rpc <url>`. |
| `webchain transfer --recover <sender>` | Look up the original receipt from the saved operation. Do not combine with send flags. |
| `webchain etk-balance <address>` | Read native ETK balance. Add `--pending` or `-p` to include pending. |
| `webchain validators` | List active validators. |
| `webchain chain` | Show chain ID, block height and validator count. |
| `webchain supply` | Read ETK supply. |
| `webchain tx <hash>` | Read a transaction and receipt. The CLI reports Success, Failed, Pending or Unknown. Add `--json` for raw output. |
| `webchain block <id>` | Read a block by decimal height, hex height, supported tag or 32-byte hash. Add `--json` for raw output. |

Use `--help` (or `-h`) at the root or command level. `--version` is also supported. Network reads accept `--rpc` (or `-r`) and default to `WEBCHAIN_RPC` or `https://rpc.webchain.e-talk.xyz`. Protected live transfers use the official endpoint and don't honor a custom RPC origin.

## JavaScript API

```js
const WebChainSDK = require('webchain-blockchain-sdk');
const sdk = new WebChainSDK({ rpcUrl: 'https://rpc.webchain.e-talk.xyz' });
sdk.getETKChainId().then(console.log).catch(console.error);
```

| Surface | Public methods |
| --- | --- |
| Local legacy wallets | `WebChainSDK.Wallet.generate`, `Wallet.fromPrivateKey`, `Wallet.validateAddress` |
| Compatible network reads | `getChainId`, `getBlockNumber`, `getBalance`, `getTransactionCount`, `getTransactionReceipt`, `getTransactionByHash`, `getBlockByNumber`, `getBlockByHash` |
| Native ETK reads | `getETKChainId`, `getETKBlockNumber`, `getETKBalance`, `getETKTransactionCount`, `getETKBlockByNumber`, `getETKBlockByHash`, `getETKTransactionByHash`, `getETKSyncing`, `getETKGasPrice`, `getETKValidators`, `getETKSupply` |
| Existing authorization and identity methods | `sendRawTransaction`, `createETKTransfer`, `sendETKTransactionWithOTP`, `validateWallet`, `getUserBalance`, `transferOffchainToOnchain`, `withdrawOnchain`, `confirmTransactionWithOTP`, `processOrder`, `mintToken` |
| Utilities | `batchCall`, `getDebugChain`, `WebChainSDK.utils` |

Method presence does not grant write access or imply a corresponding CLI command. If integrating from an earlier SDK, stop supplying a private key to `sendETKTransactionWithOTP`; the SDK now rejects it instead of forwarding it to RPC. `createETKTransfer` can still build and sign a legacy raw transaction locally. Use the protected CLI flow for terminal sends.

### Advanced PQC integration

`webchain-blockchain-sdk/pqc.mjs` provides a separate client for a compatible **authenticated** native ETK transport. It requires a trusted enrolled wallet context and a local ML-DSA-65 signer. It is not the terminal RPC transport or an enrollment API.

```js
import { createPqcClient } from 'webchain-blockchain-sdk/pqc.mjs';

const pqc = createPqcClient({
  expected: trustedAccountContext,
  send: authenticatedTransport,
  sign: localMlDsa65Signer,
});

const intent = await pqc.prepare(rawNativeEtkTransaction);
const result = await pqc.submit(intent);
if (result.status === 'pending_otp') {
  const confirmation = await pqc.submit(intent, await getTransactionOtp());
  // A confirmed response contains the native transaction hash.
}
```

`expected` binds `chainId`, `userId`, `wallet` (40 lowercase hex characters without `0x`), `credentialId` (32 lowercase hex characters), `credentialVersion` and `policyVersion`. The signer receives a 161-byte envelope and returns a detached 3,309-byte ML-DSA-65 signature. Reconcile the original operation rather than creating a new intent after an uncertain result.

For an enrolled wallet’s version 2 encrypted browser backup, `webchain-blockchain-sdk/pqc-recovery.mjs` exports `restoreValidatorBrowserBackup(backupText, passphrase, { wallet, keySha256 })`. Supply the expected address and key fingerprint from a trusted wallet record. Keep the backup and passphrase local; call `signer.close()` when done. This does not convert standalone or pilot backups.

## Package checks

From the unpacked SDK package with dependencies installed:

```sh
npm test
node bin/webchain-cli.js --help
```

The package tests cover local PQC wallet recovery, receipt status, exact amount handling, protected key input, and lost-reply recovery using fixtures. They do not make live transfers.
