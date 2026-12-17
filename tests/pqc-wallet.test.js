'use strict';
const t = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const wallet = require('../src/pqc-wallet');
t('PQC address, encrypted key, and exact address recovery', () => {
  const pass = crypto.randomBytes(32).toString('base64');
  const w = wallet.generate(pass);
  assert.match(w.address, /^0x[a-f0-9]{40}$/);
  assert.match(w.encryptedPrivateKey, /^-----BEGIN ENCRYPTED PRIVATE KEY-----/);
  assert.deepEqual(wallet.restore(w.encryptedPrivateKey, pass), { algorithm: 'ml-dsa-65', address: w.address });
  assert.throws(() => wallet.restore(w.encryptedPrivateKey, 'wrong'), /Cannot decrypt/);
  assert.throws(() => wallet.generate('short'), /24 to 256/);
  const priv = crypto.createPrivateKey({ key: w.encryptedPrivateKey, passphrase: pass });
  const pub = crypto.createPublicKey(priv);
  const data = Buffer.from('offline candidate only');
  assert.equal(pub.asymmetricKeyType, 'ml-dsa-65');
  assert.ok(crypto.verify(null, data, pub, crypto.sign(null, data, priv)));
});
