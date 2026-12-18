import { createHash, randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { mkdir, lstat, open, realpath, link, unlink } from 'node:fs/promises';
import { tokenOperation } from './token-wire.mjs';
import { sendToken, recoverToken } from './token-flow.mjs';
import { restoreTokenValidatorBackup } from './token-pqc-recovery.mjs';

const endpoint='https://rpc.webchain.e-talk.xyz/';
const now=()=>Math.floor(Date.now()/1000);
const addr=/^0x[a-f0-9]{40}$/;
function need(v,msg){if(!v)throw new Error(msg);}
export async function officialTokenTransport(params){
    const id=randomUUID();
    const body=JSON.stringify({jsonrpc:'2.0',id,method:'etk_sdkTokenTransferV1',params});
    need(Buffer.byteLength(body)<=8192,'WVM-20 request exceeds limits.');
    const res=await fetch(endpoint,{method:'POST',body,redirect:'error',credentials:'omit',
       signal:AbortSignal.timeout(12000),headers:{'content-type':'application/json',
       'accept':'application/json','cache-control':'no-store'}});
    need(res.ok&&res.body&&/\bno-store\b/i.test(res.headers.get('cache-control')??''),'WVM-20 gateway did not confirm the request.');
    const rd=res.body.getReader();const buffers=[];let size=0;
    try{
        for(;;){
            const {done,value}=await rd.read();if(done)break;
            size+=value.length;need(size<=16384,'WVM-20 response exceeds limits.');
            buffers.push(value);
        }
    }finally{await rd.cancel().catch(()=>{});rd.releaseLock();}
    const envelope=JSON.parse(Buffer.concat(buffers).toString('utf8'));
    need(envelope?.jsonrpc==='2.0'&&envelope.id===id&&!Object.hasOwn(envelope,'error')&&
      envelope.result&&typeof envelope.result==='object'&&!Array.isArray(envelope.result),
      'WVM-20 gateway refused the phase. Check validator eligibility and the exact request.');
    return envelope.result;
}
async function small(path,cap,priv=false){
    const st=await lstat(path);
    need(st.isFile()&&!st.isSymbolicLink()&&st.size>0&&st.size<=cap&&
        (!priv||process.platform==='win32'||(st.mode&0o077)===0),'Local file is invalid or not private.');
    const fd=await open(path,'r');
    try{
        const a=await fd.stat();
        need(a.isFile()&&a.ino===st.ino&&a.dev===st.dev&&a.size===st.size,'Local file changed.');
        const b=Buffer.alloc(cap+1);
        const {bytesRead}=await fd.read(b,0,b.length,0);
        need(bytesRead===st.size,'Local file changed.');
        return b.subarray(0,bytesRead).toString('utf8').replace(/^\uFEFF/,'');
    }finally{await fd.close();}
}
async function paths(from,root){
    need(typeof from==='string'&&addr.test(from)&&from!=='0x'+'0'.repeat(40),'Invalid WVM-20 sender.');
    const dir=resolve(root??join(homedir(),'.webchain-sdk','token-receipts'));
    await mkdir(dir,{recursive:true,mode:0o700});
    const s=await lstat(dir), r=await realpath(dir);
    need(s.isDirectory()&&!s.isSymbolicLink()&&
      (process.platform==='win32'?r.toLowerCase()===dir.toLowerCase():r===dir&&(s.mode&0o077)===0),
      'WVM-20 recovery directory is not private or is redirected.');
    return {dir,record:join(dir,from+'.pending.json'),lock:join(dir,from+'.lock')};
}
async function exists(path){try{await lstat(path);return true;}catch(e){if(e.code!=='ENOENT')throw e;return false;}}
async function exclusive(p,fn){
    let fd;
    try{fd=await open(p.lock,'wx',0o600);}
    catch(e){if(e.code==='EEXIST')throw Error('WVM-20 local operation locked. Keep the record and use --recover.');throw e;}
    try{await fd.writeFile(String(process.pid)+'\n');await fd.sync();return await fn();}
    finally{await fd.close();await unlink(p.lock);}
}
async function archive(p,id,state){
    const suffix=state==='closed_no_debit'?'closed':'confirmed';
    const to=join(p.dir,id+'.'+suffix+'.json');
    await link(p.record,to);
    await unlink(p.record);
}
export async function runTokenTransfer(args,{askSecret,review,confirm,transport=officialTokenTransport,root,clock=now}={}){
    const op=tokenOperation(args);
    need(typeof args.pqcBackup==='string'&&args.pqcBackup.length>0,'Supply the existing encrypted validator backup with --pqc-backup.');
    const p=await paths(op.from,root);
    return exclusive(p,async()=>{
      need(!await exists(p.record),'Previous WVM-20 outcome unresolved. Use webchain token-transfer --recover '+op.from+'.');
      const plain=await small(resolve(args.pqcBackup),16384), meta=JSON.parse(plain);
      need(meta?.wallet===op.from&&typeof meta.publicKey==='string','Encrypted backup does not match the sender.');
      const keySha256=createHash('sha256').update(Buffer.from(meta.publicKey,'base64')).digest('hex');
      need(await review(op)===true,'Cancelled before requesting authorization.');
      const signer=await restoreTokenValidatorBackup(plain,await askSecret('Validator backup passphrase (hidden): '),
        {wallet:op.from,keySha256,userId:op.userId});
      try{
        const r=await sendToken({request:op,rpc:transport,keySha256,signer,
           askOtp:async()=>(await askSecret('Transaction OTP (hidden): ')).trim(),confirm,clock,
           save:async record=>{
              const fd=await open(p.record,'wx',0o600);
              try{await fd.writeFile(JSON.stringify(record)+'\n');await fd.sync();}
              finally{await fd.close();}
           }});
        if(['confirmed','closed_no_debit'].includes(r.state)){
           try{await archive(p,r.operationId,r.state);}
           catch{return {...r,localRecoveryFileRetained:true};}
        }
        return r;
      }finally{signer.close();}
    });
}
export async function readOriginalTokenReceipt(from,{transport=officialTokenTransport,root}={}){
    const p=await paths(from,root);
    const lookup=async archiveOk=>{
        const record=JSON.parse(await small(p.record,8192,true));
        need(record?.operation?.from===from,'Recovery file does not match this sender.');
        const r=await recoverToken({record,rpc:transport});
        if(['confirmed','closed_no_debit'].includes(r.state)){
          if(!archiveOk)return {...r,localRecoveryFileRetained:true};
          try{await archive(p,r.operationId,r.state);}catch{return {...r,localRecoveryFileRetained:true};}
        }
        return r;
    };
    if(await exists(p.lock))return lookup(false);
    return exclusive(p,()=>lookup(true));
}
