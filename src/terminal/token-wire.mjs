import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
const chainId=1000001;
const wireDomain=Buffer.alloc(29);wireDomain.write('WCPQC-001/VALIDATOR/TOKEN/V1');
const intentDomain=Buffer.from('WCPQC-001/VALIDATOR/TOKEN-INTENT/V1\0');
const policy=Buffer.from('0000000100000001','hex');
const be64=n=>{const b=Buffer.alloc(8);b.writeBigUInt64BE(BigInt(n));return b;};
const sha=b=>createHash('sha256').update(b).digest();
const addr=v=>typeof v==='string'&&/^0x[a-f0-9]{40}$/.test(v)&&v!=='0x'+'0'.repeat(40);
const id=v=>typeof v==='string'&&/^wc1_[a-f0-9]{32}$/.test(v);
export const hex=(v,n)=>typeof v==='string'&&v.length===n&&/^[a-f0-9]+$/.test(v);
function need(v,message='WVM-20 authorization does not match the exact requested transfer.'){if(!v)throw new Error(message);}
export function tokenOperation({from,to,amount,tokenId,userId,operationId='wc1_'+randomBytes(16).toString('hex')}){
    need(addr(from)&&addr(to)&&Number.isSafeInteger(userId)&&userId>=1&&userId!==25133&&
      Number.isInteger(tokenId)&&tokenId>=1&&tokenId<=2147483647&&
      typeof amount==='string'&&/^(?:0|[1-9][0-9]{0,17})(?:\.[0-9]{1,18})?$/.test(amount)&&
      /[1-9]/.test(amount)&&id(operationId),'Invalid WVM-20 wallet, token ID, validator ID or exact amount.');
    return {version:1,userId,from,to,amount,tokenId,operationId};
}
export function checkedTokenEnvelope(q,response,keySha256,now){
    q=tokenOperation(q);
    need(hex(keySha256,64)&&Number.isSafeInteger(now)&&response?.state==='prepared'&&
        response.operationId===q.operationId&&hex(response.envelope,322)&&
        Number.isSafeInteger(response.expiresAt)&&response.expiresAt>now&&response.expiresAt<=now+120&&
        typeof response.ticket==='string'&&/^[A-Za-z0-9_-]{1,950}\.[a-f0-9]{64}$/.test(response.ticket));
    const r=response.context;
    const bind=Buffer.from(JSON.stringify({chain_id:chainId,kind:'transfer',token_id:q.tokenId,user_id:q.userId,
        sender:q.from,payload:{amount:q.amount,to_wallet:q.to,expected_from_wallet:q.from}}),'utf8');
    const b=sha(bind).toString('hex');
    need(r?.chainId===chainId&&r.userId===q.userId&&r.wallet===q.from.slice(2)&&
        r.credentialVersion===1&&r.policyVersion===1&&hex(r.credentialId,32)&&r.requestDigest===b);
    const sid=sha('w8-token-terminal-v1:'+q.userId+':'+q.from).toString('hex');
    const intent=sha(Buffer.concat([intentDomain,Buffer.from(sid+q.operationId+b)]));
    const expected=Buffer.concat([wireDomain,be64(chainId),be64(q.userId),Buffer.from(q.from.slice(2),'hex'),
        Buffer.from(r.credentialId,'hex'),policy,intent,be64(response.expiresAt),Buffer.from(keySha256,'hex')]);
    need(timingSafeEqual(Buffer.from(response.envelope,'hex'),expected));
    return expected;
}
