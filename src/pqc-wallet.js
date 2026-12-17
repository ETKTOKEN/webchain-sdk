'use strict';

const { createHash, createPrivateKey, createPublicKey, generateKeyPairSync } = require('node:crypto');
const algorithm = 'ml-dsa-65';
const domain = Buffer.from('WebChain standalone wallet address v1:ML-DSA-65\0', 'utf8');

function describe(key) {
  if (key.asymmetricKeyType !== algorithm) throw new Error('Expected an ML-DSA-65 key.');
  const spki = createPublicKey(key).export({ type: 'spki', format: 'der' });
  const address = '0x' + createHash('sha256').update(domain).update(spki).digest().subarray(12).toString('hex');
  return { algorithm, address };
}

function generate(passphrase) {
  if (typeof passphrase !== 'string' || Buffer.byteLength(passphrase) < 24 || Buffer.byteLength(passphrase) > 256) {
    throw new Error('Use a password-manager-generated passphrase of 24 to 256 UTF-8 bytes.');
  }
  const { privateKey } = generateKeyPairSync(algorithm);
  const wallet = describe(privateKey);
  const encryptedPrivateKey = privateKey.export({ format: 'pem', type: 'pkcs8', cipher: 'aes-256-cbc', passphrase });
  return { ...wallet, encryptedPrivateKey };
}

function restore(encryptedPrivateKey, passphrase) {
  if (typeof encryptedPrivateKey !== 'string' || encryptedPrivateKey.length > 16384 ||
      !encryptedPrivateKey.startsWith('-----BEGIN ENCRYPTED PRIVATE KEY-----\n')) {
    throw new Error('Expected an encrypted PKCS#8 wallet backup.');
  }
  let key;
  try { key = createPrivateKey({ key: encryptedPrivateKey, passphrase }); }
  catch { throw new Error('Cannot decrypt the backup. Check the file and passphrase.'); }
  return describe(key);
}

module.exports = Object.freeze({ generate, restore });
