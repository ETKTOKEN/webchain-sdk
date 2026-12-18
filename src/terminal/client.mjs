import {randomUUID} from 'node:crypto';
const hex64 = /^[a-f0-9]{64}$/;
const address = /^0x[a-f0-9]{40}$/;
const hash = /^0x[a-f0-9]{64}$/;
const fields = ['chainId','userId','from','to','units','nonce','mode','policyVersion','credential','challenge','expiresAt'];
const need = (ok,label) => {if (!ok) throw new Error(label);};
const outcome = (r,challenge) => {
  if (r?.status === 'closed_no_debit') {
    need(r.challenge===challenge&&Object.keys(r).sort().join(',')==='challenge,status','Native ETK closure differs from the saved transfer');
    return {status:'closed_no_debit',challenge};
  }
  return receipt(r);
};
const receipt = r => {
  need(r?.status === 'confirmed' && typeof r.hash === 'string' && hash.test(r.hash), 'Canonical receipt unavailable');
  return {status:'confirmed',hash:r.hash};
};
export function terminalClientR2({transport,sign,now=()=>Math.floor(Date.now()/1000)}) {
  const handles=new WeakMap();
  async function call(params) {
    const id=randomUUID();
    const reply=await transport({jsonrpc:'2.0',id,method:'etk_sdkTransferV1',params});
    need(reply?.id===id&&reply.jsonrpc==='2.0'&&!Object.hasOwn(reply,'error')
      &&reply.result&&typeof reply.result==='object'&&!Array.isArray(reply.result),'WebChain did not confirm the SDK request');
    return reply.result;
  }
  function state(handle){const s=handles.get(handle);need(s,'Unknown transfer intent');return s;}
  async function prepare(expected,confirm){
    const {chainId,userId,from,to,units,mode}=expected;
    need(chainId===1000001&&Number.isSafeInteger(userId)&&userId>0
      &&typeof from==='string'&&address.test(from)&&typeof to==='string'&&address.test(to)
      &&from!==to&&![from,to].includes('0x'+'0'.repeat(40))&&typeof units==='string'&&/^[1-9][0-9]{0,29}$/.test(units)
      &&(mode==='legacy'||mode==='pqc'),'Invalid WebChain transfer');
    const r=await call({action:'prepare',chainId,userId,from,to,units});
    const i=r?.intent;
    const at=now();
    need(r.status==='prepared'&&i&&Object.keys(i).sort().join(',')===fields.slice().sort().join(',')
      &&typeof r.quoteTag==='string'&&hex64.test(r.quoteTag)
      &&typeof i.challenge==='string'&&hex64.test(i.challenge)
      &&typeof i.credential==='string'&&hex64.test(i.credential)
      &&typeof i.nonce==='string'&&/^(?:0|[1-9][0-9]{0,19})$/.test(i.nonce)&&BigInt(i.nonce)<2n**64n
      &&i.policyVersion===1&&Number.isSafeInteger(i.expiresAt)&&i.expiresAt>at&&i.expiresAt<=at+180,
      'Invalid WebChain transfer quote');
    for(const k of ['chainId','userId','from','to','units','mode']){
      need(i[k]===expected[k],'WebChain quote differs from the requested transfer');
    }
    if(expected.credential!==undefined)need(i.credential===expected.credential,'Wallet credential changed');
    const intent=Object.freeze(Object.fromEntries(fields.map(k=>[k,i[k]])));
    need(await confirm(intent)===true,'Cancelled before signing');
    need(now()<intent.expiresAt,'Quote expired before signing');
    const proof=await sign(intent);
    need(typeof proof==='string'&&(mode==='legacy'?/^[a-f0-9]{128}0[01]$/:/^[a-f0-9]{6618}$/).test(proof),'Invalid local signature');
    const handle=Object.freeze({challenge:intent.challenge});
    handles.set(handle,{phase:'fresh',intent,proof,quoteTag:r.quoteTag});
    return handle;
  }
  async function requestOtp(handle){
    const s=state(handle);
    need(s.phase==='fresh','OTP already requested');
    s.phase='prove-attempted';
    const r=await call({action:'prove',quote:{intent:s.intent,quoteTag:s.quoteTag},proof:s.proof});
    if(r.status==='confirmed'){
      s.phase='receipt-only';return receipt(r);
    }
    need(r.status==='pending_otp','No OTP confirmed');
    s.phase='otp';return {status:'pending_otp'};
  }
  async function submit(handle,otp,persist){
    const s=state(handle);
    need(s.phase==='otp'&&typeof otp==='string'&&/^\d{6}$/.test(otp)&&typeof persist==='function','OTP step unavailable');
    s.phase='receipt-only';
    // This evidence contains a scoped signature, not a private key, passphrase, or OTP.
    // Persistence is required before any request that could book a debit.
    await persist(Object.freeze({challenge:s.intent.challenge,proof:s.proof,expiresAt:s.intent.expiresAt}));
    return outcome(await call({action:'submit',challenge:s.intent.challenge,proof:s.proof,otp}),s.intent.challenge);
  }
  async function recover(handle){
    const s=state(handle);
    need(s.phase==='receipt-only','No submitted transfer to reconcile');
    return outcome(await call({action:'receipt',challenge:s.intent.challenge,proof:s.proof}),s.intent.challenge);
  }
  return Object.freeze({prepare,requestOtp,submit,recover});
}
