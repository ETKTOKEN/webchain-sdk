import { createDecipheriv, createHash, createPrivateKey, createPublicKey, pbkdf2, sign } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(pbkdf2);
const fields = ['v','chainId','wallet','algorithm','publicKey','kdf','iterations','cipher','salt','iv','data'];
const prefix = Buffer.from('3034020100300b060960864801650304031204228020','hex');
const spki = Buffer.from('308207b2300b0609608648016503040312038207a100','hex');
const domain = Buffer.alloc(29);
domain.write('WCPQC-001/VALIDATOR/TOKEN/V1');
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

function base64(value, width) {
  if (typeof value !== 'string' || value.length !== 4 * Math.ceil(width / 3)) throw Error();
  const bytes = Buffer.from(value, 'base64');
  if (bytes.length !== width || bytes.toString('base64') !== value) throw Error();
  return bytes;
}

/** Restore a v2 validator browser backup without exporting any plaintext key. */
export async function restoreTokenValidatorBackup(text, passphrase, { wallet, keySha256, userId } = {}) {
  if (typeof text !== 'string' || text.length > 16384 || typeof passphrase !== 'string' ||
      (!Number.isSafeInteger(userId) || userId < 1 || userId === 25133) || !/^0x[a-f0-9]{40}$/.test(wallet ?? '') || wallet === '0x' + '0'.repeat(40) ||
      !/^[a-f0-9]{64}$/.test(keySha256 ?? '')) throw new Error('Trusted wallet and key fingerprint are required.');
  if (passphrase.length > 256) throw new Error('Invalid backup passphrase.');
  const password = Buffer.from(passphrase, 'utf8');
  let wrap, first, last, der, key;
  try {
    if (password.length < 24 || password.length > 256) throw Error();
    const r = JSON.parse(text);
    if (!r || Array.isArray(r) || Object.keys(r).length !== fields.length ||
        fields.some(k => !Object.hasOwn(r, k)) || r.v !== 2 || r.chainId !== 1000001 ||
        r.wallet !== wallet || r.algorithm !== 'ML-DSA-65' || r.kdf !== 'PBKDF2-SHA256' ||
        r.iterations !== 600000 || r.cipher !== 'AES-256-GCM') throw Error();
    const pub = base64(r.publicKey, 1952), salt = base64(r.salt, 32);
    const iv = base64(r.iv, 12), sealed = base64(r.data, 48);
    if (sha256(pub) !== keySha256) throw Error();
    wrap = await derive(password, salt, 600000, 32, 'sha256');
    const decipher = createDecipheriv('aes-256-gcm', wrap, iv, { authTagLength: 16 });
    const aad = Buffer.from(JSON.stringify(['WebChain/PQC/recovery-backup/v2-seed', ...fields.slice(0,-1).map(k=>r[k])]), 'utf8');
    decipher.setAAD(aad);
    decipher.setAuthTag(sealed.subarray(32));
    first = decipher.update(sealed.subarray(0,32));
    last = decipher.final();
    if (first.length !== 32 || last.length !== 0) throw Error();
    der = Buffer.concat([prefix,first]);
    key = createPrivateKey({key:der,format:'der',type:'pkcs8'});
    if (key.asymmetricKeyType !== 'ml-dsa-65') throw Error();
    const got = createPublicKey(key).export({format:'der',type:'spki'});
    if (got.length !== spki.length+1952 || !got.subarray(0,spki.length).equals(spki) ||
        !got.subarray(spki.length).equals(pub)) throw Error();
    const addr=Buffer.from(wallet.slice(2),'hex');
    return Object.freeze({
      wallet, keySha256,
      sign: envelope => {
        if (!key || !(envelope instanceof Uint8Array) || envelope.length !== 161)
          throw new Error('Signer closed or invalid WebChain authorization envelope.');
        const msg = Buffer.from(envelope);
        const base = domain.length;
        if (!msg.subarray(0,base).equals(domain) || msg.readBigUInt64BE(base)!==1000001n || msg.readBigUInt64BE(base+8)!==BigInt(userId) ||
            !msg.subarray(base+16,base+36).equals(addr)) throw new Error('Authorization envelope does not match the wallet.');
        return sign(null,msg,key);
      },
      close: () => { key = undefined; },
    });
  } catch {
    key=undefined;
    throw new Error('Could not recover the validator backup for this wallet and fingerprint.');
  } finally {
    for (const secret of [password,wrap,first,last,der]) if (secret) secret.fill(0);
  }
}
