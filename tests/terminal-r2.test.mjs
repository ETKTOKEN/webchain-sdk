import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCipheriv,createHash,createPrivateKey,createPublicKey,pbkdf2Sync} from 'node:crypto';
import {mkdtemp,rm,writeFile,readdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import eth from 'ethereumjs-util';
import {runLiveTransfer} from '../src/terminal/transfer.mjs';
import {verifyLegacy,verifyPqc} from '../src/terminal/wire.mjs';
const legacyKey='0'.repeat(63)+'1'; // public dummy fixture, never fund
const wallet='0x'+eth.privateToAddress(Buffer.from(legacyKey,'hex')).toString('hex');
const pass='disposable-fixture-passphrase-2026';
const seed=Buffer.alloc(32,7);
const key=createPrivateKey({key:Buffer.concat([Buffer.from('3034020100300b060960864801650304031204228020','hex'),seed]),format:'der',type:'pkcs8'});
const pub=createPublicKey(key), raw=pub.export({type:'spki',format:'der'}).subarray(-1952);
const fingerprint=createHash('sha256').update(raw).digest('hex');
function backup(){
  const salt=Buffer.alloc(32,8),iv=Buffer.alloc(12,9);
  const b={v:2,chainId:1000001,wallet,algorithm:'ML-DSA-65',publicKey:raw.toString('base64'),kdf:'PBKDF2-SHA256',iterations:600000,cipher:'AES-256-GCM',salt:salt.toString('base64'),iv:iv.toString('base64')};
  const c=createCipheriv('aes-256-gcm',pbkdf2Sync(pass,salt,600000,32,'sha256'),iv);
  c.setAAD(Buffer.from(JSON.stringify(['WebChain/PQC/recovery-backup/v2-seed',...Object.values(b)])));
  return JSON.stringify({...b,data:Buffer.concat([c.update(seed),c.final(),c.getAuthTag()]).toString('base64')});
}
for(const mode of ['legacy','pqc'])test(mode+' uses a local signer, durable receipt record, and no second submission after a lost reply',async()=>{
  const root=await mkdtemp(join(tmpdir(),'webchain-rc8-fixture-'));
  const trace=[];let hold;
  try{
    const file=join(root,'fixture-backup.json');await writeFile(file,backup(),{mode:0o600});
    const args={from:wallet,to:'0x'+'b'.repeat(40),mode,userId:7001,units:'10000000000000000',pqcBackup:mode==='pqc'?file:null};
    const clock=()=>Math.floor(Date.now()/1000);
    const transport=async(req)=>{
      const p=req.params;trace.push(p.action);
      assert(!JSON.stringify(p).includes(legacyKey));assert(!JSON.stringify(p).includes(pass));
      const r={jsonrpc:'2.0',id:req.id};
      if(p.action==='prepare'){
        const {action,...other}=p;hold={...other,mode,nonce:'0',policyVersion:1,
          credential:mode==='pqc'?fingerprint:'c'.repeat(64),challenge:'d'.repeat(64),expiresAt:clock()+180};
        return {...r,result:{status:'prepared',intent:hold,quoteTag:'b'.repeat(64)}};
      }
      if(p.action==='prove'){
        assert(mode==='legacy'?verifyLegacy(p.quote.intent,clock(),p.proof):verifyPqc(p.quote.intent,clock(),p.proof,pub));
        return {...r,result:{status:'pending_otp'}};
      }
      if(p.action==='submit'){
        const pending=JSON.parse(await readFile(join(root,wallet+'.pending.json'),'utf8'));
        assert.equal(pending.proof,p.proof);assert(!Object.hasOwn(pending,'otp'));
        assert.equal(p.otp,'123456');
        throw new Error('fixture lost reply');
      }
      assert.deepEqual(Object.keys(p).sort(),['action','challenge','proof']);
      return {...r,result:{status:'confirmed',hash:'0x'+'a'.repeat(64)}};
    };
    const r=await runLiveTransfer(args,{root,transport,confirm:async()=>true,
      askSecret:async label=>label.startsWith('Transaction OTP')?'123456':mode==='legacy'?legacyKey:pass});
    assert.equal(r.status,'confirmed');
    assert.deepEqual(trace,['prepare','prove','submit','receipt']);
    assert((await readdir(root)).includes(hold.challenge+'.confirmed.json'));
    assert(!(await readdir(root)).includes(wallet+'.pending.json'));
  }finally{await rm(root,{recursive:true,force:true});}
});
