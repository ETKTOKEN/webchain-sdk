// WebChain 1.2.0: start with the protected CLI. This example makes no network request.
console.log('Legacy: webchain transfer SENDER RECIPIENT 0.01 --user-id USER_ID --mode legacy');
console.log('PQC:    webchain transfer SENDER RECIPIENT 0.01 --user-id USER_ID --mode pqc --pqc-backup BACKUP.json');
console.log('Use the hidden wallet and OTP prompts. Never pass a private key in the live command.');
console.log('After a confirmed send: webchain tx HASH');
console.log('After an uncertain send: webchain transfer --recover SENDER');
