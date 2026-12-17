// Offline candidate adapter. send() and sign() are injected by the caller.
const METHOD = 'etk_pqcAuthorizeRawTransaction';
const encoder = new TextEncoder();
const PURPOSE = encoder.encode('WCPQC-001/NATIVE-ETK/AUTH/V1\0');
const idPattern = /^[a-f0-9]{64}$/;
const bindings = ['chainId', 'userId', 'wallet', 'credentialId', 'credentialVersion', 'policyVersion'];

function uint(value, size) {
  const view = new DataView(new ArrayBuffer(size));
  if (size === 8) view.setBigUint64(0, BigInt(value));
  else view.setUint32(0, value);
  return new Uint8Array(view.buffer);
}

function fromHex(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

function toHex(bytes) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

function concatenate(parts) {
  const bytes = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.length;
  }
  return bytes;
}

function assertIdentity(expected) {
  if (!Number.isSafeInteger(expected.chainId) || expected.chainId < 1
      || !Number.isSafeInteger(expected.userId) || expected.userId < 1
      || typeof expected.wallet !== 'string' || !/^[a-f0-9]{40}$/.test(expected.wallet)
      || typeof expected.credentialId !== 'string' || !/^[a-f0-9]{32}$/.test(expected.credentialId)
      || ![expected.credentialVersion, expected.policyVersion]
        .every(v => Number.isInteger(v) && v >= 1 && v <= 0xffffffff)) {
    throw new Error('Invalid trusted signing context');
  }
}

export function createPqcClient({ send, sign, expected, now = () => Math.floor(Date.now() / 1000) }) {
  const trusted = Object.freeze({ ...expected });
  assertIdentity(trusted);
  const authorizations = new WeakMap();
  let nextId = 0;

  async function call(action, params) {
    const id = ++nextId;
    const reply = await send({ jsonrpc: '2.0', id, method: METHOD, params: {version: 1, action, ...params} });
    if (reply?.jsonrpc !== '2.0' || reply.id !== id
        || Object.hasOwn(reply, 'result') === Object.hasOwn(reply, 'error')) {
      throw new Error('Invalid RPC response');
    }
    if (Object.hasOwn(reply, 'error')) {
      if (!Number.isInteger(reply.error?.code)) throw new Error('Invalid RPC error');
      // Avoid copying remote strings into an SDK diagnostic.
      throw Object.assign(new Error('PQC RPC rejected the request'), { code: reply.error.code });
    }
    if (!reply.result || typeof reply.result !== 'object' || Array.isArray(reply.result)) {
      throw new Error('Invalid RPC result');
    }
    return reply.result;
  }

  async function prepare(rawTx) {
    if (typeof rawTx !== 'string' || rawTx.length > 4096 || !/^0x(?:[a-fA-F0-9]{2})+$/.test(rawTx)) {
      throw new Error('Invalid raw request');
    }
    const reply = await call('prepare', { rawTx });
    const c = reply.context;
    const requestDigest = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(rawTx)));
    if (reply.status !== 'prepared' || typeof reply.authorizationId !== 'string'
        || !idPattern.test(reply.authorizationId) || !c || c.challenge !== reply.authorizationId
        || bindings.some(field => c[field] !== trusted[field])
        || !Number.isSafeInteger(c.expiresAt) || c.expiresAt <= now()
        || c.requestDigest !== toHex(requestDigest)) {
      throw new Error('RPC signing context disagrees with the intended request');
    }
    const envelope = concatenate([PURPOSE, uint(trusted.chainId, 8), uint(trusted.userId, 8),
      fromHex(trusted.wallet), fromHex(trusted.credentialId),
      uint(trusted.credentialVersion, 4), uint(trusted.policyVersion, 4),
      fromHex(reply.authorizationId), uint(c.expiresAt, 8), requestDigest]);
    const signature = await sign(envelope);
    if (!(signature instanceof Uint8Array) || signature.length !== 3309) {
      throw new Error('Invalid ML-DSA-65 proof length');
    }
    const handle = Object.freeze({ authorizationId: reply.authorizationId });
    authorizations.set(handle, Object.freeze({ rawTx, authorizationId: reply.authorizationId,
      proof: toHex(signature) }));
    return handle;
  }

  async function submit(handle, otp) {
    const intent = authorizations.get(handle);
    if (!intent) throw new Error('Unknown authorization handle');
    if (otp !== undefined && (typeof otp !== 'string' || !/^\d{6}$/.test(otp))) {
      throw new Error('Invalid fixture OTP');
    }
    const result = await call('submit', otp === undefined ? intent : { ...intent, otp });
    if (result.authorizationId !== intent.authorizationId
        || (result.status !== 'pending_otp' && result.status !== 'confirmed')
        || (result.status === 'pending_otp' && Object.hasOwn(result, 'txHash'))
        || (result.status === 'confirmed' && (typeof result.txHash !== 'string'
            || !/^0x[a-f0-9]{64}$/.test(result.txHash)))) {
      throw new Error('Invalid authorization result');
    }
    return result;
  }

  return Object.freeze({ prepare, submit });
}
