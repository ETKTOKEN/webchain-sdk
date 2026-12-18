import {homedir} from 'node:os';
import {join,resolve} from 'node:path';
import {open,mkdir,lstat,realpath,link,unlink} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {terminalClientR2} from './client.mjs';
import {signLegacy} from './wire.mjs';
import {restoreTerminalValidatorBackup} from './terminal-pqc-recovery.mjs';

const endpoint='https://rpc.webchain.e-talk.xyz/';
const addr=/^0x[a-f0-9]{40}$/;
const hex=/^[a-f0-9]{64}$/;
const proofRe=/^(?:[a-f0-9]{128}0[01]|[a-f0-9]{6618})$/;
const now=()=>Math.floor(Date.now()/1000);

export async function officialTransport(req){
  const out=JSON.stringify(req);
  if(Buffer.byteLength(out)>8192)throw Error('Transfer request exceeds WebChain limits.');
  // No custom origin, redirects, cookies, or automatic retries for transfer requests.
  const response=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json',
    'accept':'application/json','cache-control':'no-store'},body:out,redirect:'error',
    credentials:'omit',signal:AbortSignal.timeout(12000)});
  if(!response.ok||!response.body)throw Error('WebChain request not confirmed.');
  const reader=response.body.getReader();let size=0;const chunks=[];
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      size+=value.length;
      if(size>8192){await reader.cancel();throw Error('WebChain response exceeds limit.');}
      chunks.push(value);
    }
  }finally{reader.releaseLock();}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
async function smallFile(path,cap,privateOnly=false){
  const stat=await lstat(path);
  if(!stat.isFile()||stat.size<1||stat.size>cap||
    (privateOnly&&process.platform!=='win32'&&(stat.mode&0o077)!==0))throw Error('Local file is invalid or not private.');
  const fd=await open(path,'r');
  try {
    const f=await fd.stat();
    if(!f.isFile()||f.ino!==stat.ino||f.dev!==stat.dev||f.size!==stat.size)
      throw Error('Local file changed; not read.');
    const buf=Buffer.alloc(cap+1);
    const {bytesRead}=await fd.read(buf,0,buf.length,0);
    if(bytesRead!==stat.size)throw Error('Local file changed; not read.');
    return buf.subarray(0,bytesRead).toString('utf8');
  } finally {await fd.close();}
}
async function paths(from,root){
  if(typeof from!=='string'||!addr.test(from))throw Error('Invalid sender address.');
  const dir=resolve(root??join(homedir(),'.webchain-sdk','receipts'));
  await mkdir(dir,{recursive:true,mode:0o700});
  const stat=await lstat(dir);
  // Windows privacy is inherited from the current user's profile directory ACL.
  if(!stat.isDirectory()||stat.isSymbolicLink()||(process.platform!=='win32'&&(stat.mode&0o077)!==0))
    throw Error('Recovery directory is not private.');
  const resolved=await realpath(dir);
  if(process.platform==='win32'?resolved.toLowerCase()!==dir.toLowerCase():resolved!==dir)
    throw Error('Recovery directory is redirected.');
  return {dir,path:join(dir,from+'.pending.json'),lock:join(dir,from+'.lock')};
}
async function exclusive(p,fn){
  let fd;
  try{fd=await open(p.lock,'wx',0o600);}
  catch(e){if(e.code==='EEXIST')throw Error('A local wallet operation is already locked. Keep the receipt record; do not send again.');throw e;}
  try{await fd.writeFile(String(process.pid)+'\n');await fd.sync();return await fn();}
  finally{await fd.close();await unlink(p.lock);}
}
function validateSaved(s){
  if(!s||Array.isArray(s)||Object.keys(s).sort().join(',')!=='challenge,expiresAt,from,proof,v'||
     s.v!==1||typeof s.from!=='string'||!addr.test(s.from)||typeof s.challenge!=='string'||!hex.test(s.challenge)
     ||typeof s.proof!=='string'||!proofRe.test(s.proof)||!Number.isSafeInteger(s.expiresAt)||s.expiresAt<1)
    throw Error('Recovery file is invalid.');
  return s;
}
async function closeOrArchive(p,challenge,result,archive){
  if(!archive)return {...result,localRecoveryFileRetained:true};
  const suffix=result.status==='closed_no_debit'?'closed':'confirmed';
  try{
    const target=join(p.dir,challenge+'.'+suffix+'.json');
    // Link atomically without replacing another archive. Preserve the pending file on failure.
    await link(p.path,target);
    await unlink(p.path);
    return result;
  }catch{return {...result,localRecoveryFileRetained:true};}
}
async function lookupOriginalReceipt(from,p,transport,archive){
  const s=validateSaved(JSON.parse(await smallFile(p.path,8192,true)));
  if(s.from!==from||now()>=s.expiresAt+86400)throw Error('Receipt window expired or wallet differs. Keep the recovery file.');
  const id=randomUUID();
  const reply=await transport({jsonrpc:'2.0',id,method:'etk_sdkTransferV1',
    params:{action:'receipt',challenge:s.challenge,proof:s.proof}});
  const r=reply?.result;
  if(reply?.id!==id||reply.jsonrpc!=='2.0'||Object.hasOwn(reply,'error')||
    !r||typeof r!=='object'||Array.isArray(r))
    throw Error('Receipt not confirmed. Keep the recovery file; do not start another transfer.');
  if(r.status==='closed_no_debit'&&r.challenge===s.challenge&&Object.keys(r).sort().join(',')==='challenge,status')
    return closeOrArchive(p,s.challenge,{status:r.status,challenge:s.challenge},archive);
  if(r.status!=='confirmed'||typeof r.hash!=='string'||!/^0x[a-f0-9]{64}$/.test(r.hash))
    throw Error('Receipt not confirmed. Keep the recovery file; do not start another transfer.');
  return closeOrArchive(p,s.challenge,{status:'confirmed',hash:r.hash},archive);
}
export async function readOriginalReceipt(from,{transport=officialTransport,root}={}){
  const p=await paths(from,root);
  // A possibly interrupted terminal may have left a lock. Lookup remains
  // read-only in that case; never delete or rename a record another process owns.
  try{await lstat(p.lock);return await lookupOriginalReceipt(from,p,transport,false);}
  catch(e){if(e.code!=='ENOENT')throw e;}
  return exclusive(p,()=>lookupOriginalReceipt(from,p,transport,true));
}
export async function runLiveTransfer(args,{askSecret,confirm,transport=officialTransport,root}){
  if (!['legacy','pqc'].includes(args.mode)||!Number.isSafeInteger(args.userId)||args.userId<1)
    throw Error('Choose --mode legacy or --mode pqc and provide --user-id.');
  if(args.mode==='pqc'&&!args.pqcBackup)throw Error('Choose the encrypted E-TALK validator backup with --pqc-backup.');
  const p=await paths(args.from,root);
  return exclusive(p,async()=>{
  try {await lstat(p.path);throw Error('Previous outcome unresolved. Use webchain transfer --recover '+args.from);}
  catch(e){if(e.code!=='ENOENT')throw e;}
  const client=terminalClientR2({transport,now,async sign(intent){
    if(intent.mode==='legacy'){
      const raw=await askSecret('Wallet private key (hidden): ');
      const v=raw.trim();
      if(!/^(?:0x)?[a-fA-F0-9]{64}$/.test(v))throw Error('Invalid wallet key.');
      const key=Buffer.from(v.replace(/^0x/,''),'hex');
      try{return signLegacy(intent,now(),key);}finally{key.fill(0);}
    }
    const backup=await smallFile(resolve(args.pqcBackup),16384);
    const passphrase=await askSecret('Validator backup passphrase (hidden): ');
    const s=await restoreTerminalValidatorBackup(backup,passphrase,{wallet:intent.from,keySha256:intent.credential,userId:intent.userId});
    try{return s.sign(intent,now());}finally{s.close();}
  }});
  const handle=await client.prepare({chainId:1000001,userId:args.userId,from:args.from,to:args.to,units:args.units,mode:args.mode},confirm);
  const pending=await client.requestOtp(handle);
  if(pending.status==='confirmed') return pending;
  const otp=(await askSecret('Transaction OTP (hidden): ')).trim();
  if(!/^\d{6}$/.test(otp))throw Error('Invalid OTP format. Nothing submitted.');
  let persisted=false;
  try {
    const r=await client.submit(handle,otp,async x=>{
      const fd=await open(p.path,'wx',0o600);
      try{await fd.writeFile(JSON.stringify({v:1,from:args.from,...x})+'\n');await fd.sync();}
      finally{await fd.close();}
      persisted=true;
    });
    return await closeOrArchive(p,handle.challenge,r,true);
  } catch(e) {
    if(!persisted)throw Error('Recovery record could not be saved. No payment request submitted from this attempt.');
    try{return await lookupOriginalReceipt(args.from,p,transport,true);}
    catch{throw Error('Transfer not confirmed. Keep the recovery file and use webchain transfer --recover '+args.from+'.');}
  }
  });
}
