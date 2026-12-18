import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generateKeyPairSync, sign, verify } from 'node:crypto';
import { checkedTokenEnvelope, tokenOperation } from '../src/terminal/token-wire.mjs';
import { sendToken, recoverToken } from '../src/terminal/token-flow.mjs';
const f=JSON.parse(readFileSync(new URL('./token-cli.fixture.json',import.meta.url)));
const ticket='test_only_ticket.'+'a'.repeat(64);
const prep={...f.response,ticket}, q=tokenOperation(f.profile);
test('validate independently built WVM-20 envelope and exact request',()=>{
  const wire=checkedTokenEnvelope(q,prep,f.profile.keySha256,f.now);
  assert.equal(wire.toString('hex'),prep.envelope);
  for(const patch of [{to:q.from},{amount:'0.010'},{tokenId:1},{userId:9}])
    assert.throws(()=>checkedTokenEnvelope({...q,...patch},prep,f.profile.keySha256,f.now));
  assert.throws(()=>checkedTokenEnvelope(q,prep,'e'.repeat(64),f.now));
  assert.throws(()=>checkedTokenEnvelope(q,prep,f.profile.keySha256,prep.expiresAt));
  assert.throws(()=>checkedTokenEnvelope(q,{...prep,ticket:'malformed'},f.profile.keySha256,f.now));
  assert.throws(()=>tokenOperation({...q,amount:'1e-2'}));
  assert.throws(()=>tokenOperation({...q,userId:25133}));
});
test('local proof, one submit only, and read-only recovery after a dropped reply',async()=>{
  const {privateKey,publicKey}=generateKeyPairSync('ml-dsa-65');
  const seen=[];let stored;
  const rpc=async p=>{
    seen.push(p.action);
    if(p.action==='prepare'){assert.equal(p.ticket,undefined);return prep;}
    assert.ok(verify(null,Buffer.from(prep.envelope,'hex'),publicKey,Buffer.from(p.proof,'hex')));
    if(p.action==='prove'){assert.equal(p.ticket,ticket);return {state:'pending_otp',operationId:q.operationId};}
    assert.equal(p.ticket,undefined);
    if(p.action==='submit'){assert.equal(p.otp,'123456');assert.ok(stored);throw Error('lost reply');}
    assert.equal(p.otp,undefined);
    return {state:'confirmed',operationId:q.operationId,txHash:'f'.repeat(64)};
  };
  await assert.rejects(sendToken({request:q,rpc,keySha256:f.profile.keySha256,
    signer:{sign:b=>sign(null,b,privateKey)},save:async x=>{stored=x;},
    askOtp:async()=>'123456',confirm:async()=>true,clock:()=>f.now}),/Do not submit again/);
  assert.equal(stored.otp,undefined);
  assert.equal(stored.ticket,undefined);
  assert.equal((await recoverToken({record:stored,rpc})).state,'confirmed');
  assert.deepEqual(seen,['prepare','prove','submit','receipt']);
});

test('only a matching generic closure releases a pre-existing WVM-20 recovery file',async()=>{
  const {mkdtemp,rm,readFile,writeFile,access}=await import('node:fs/promises');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const {runTokenTransfer,readOriginalTokenReceipt}=await import('../src/terminal/token-transfer.mjs');
  const root=await mkdtemp(join(tmpdir(),'webchain-closure-'));
  const pending=join(root,q.from+'.pending.json');
  const old=JSON.stringify({schema:1,operation:q,proof:'aa'.repeat(3309)});
  const no=()=>{throw Error('unexpected prompt or network')};
  const args={...q,operationId:'wc1_'+'f'.repeat(32),pqcBackup:join(root,'absent.json')};
  try{
    await writeFile(pending,old,{mode:0o600});
    for(const state of ['busy','not_found','pending_recovery']){
      assert.equal((await readOriginalTokenReceipt(q.from,{root,transport:async p=>{
        assert.equal(p.action,'receipt'); assert.equal(p.otp,undefined);
        return {state,operationId:q.operationId};
      }})).state,state);
      await assert.rejects(runTokenTransfer(args,{root,transport:no,review:no}),/Previous WVM-20 outcome unresolved/);
      assert.equal(await readFile(pending,'utf8'),old);
    }
    for(const r of [{state:'closed_no_debit',operationId:args.operationId},
          {state:'closed_no_debit',operationId:q.operationId,reason:'not public'}]){
      await assert.rejects(readOriginalTokenReceipt(q.from,{root,transport:async()=>r}),/closure result|did not match/);
    }
    const r=await readOriginalTokenReceipt(q.from,{root,transport:async()=>({state:'closed_no_debit',operationId:q.operationId})});
    assert.equal(r.state,'closed_no_debit');
    assert.equal(await readFile(join(root,q.operationId+'.closed.json'),'utf8'),old);
    await assert.rejects(access(pending),{code:'ENOENT'});
    await assert.rejects(runTokenTransfer(args,{root,transport:no,review:no}),{code:'ENOENT'});
  }finally{await rm(root,{recursive:true,force:true});}
});

test('WVM-20 submit accepts a matched closure without sending again',async()=>{
  const {privateKey}=generateKeyPairSync('ml-dsa-65'); const phases=[];
  const answer=await sendToken({request:q,keySha256:f.profile.keySha256,
    signer:{sign:b=>sign(null,b,privateKey)},clock:()=>f.now,askOtp:async()=>'123456',
    save:async()=>{phases.push('save');},confirm:async()=>true,rpc:async p=>{
      phases.push(p.action);
      if(p.action==='prepare')return prep;
      if(p.action==='prove')return {state:'pending_otp',operationId:q.operationId};
      return {state:'closed_no_debit',operationId:q.operationId};
    }});
  assert.equal(answer.state,'closed_no_debit');
  assert.deepEqual(phases,['prepare','prove','save','submit']);
});
