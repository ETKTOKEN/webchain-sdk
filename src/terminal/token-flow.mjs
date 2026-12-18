import { tokenOperation, checkedTokenEnvelope, hex } from './token-wire.mjs';
function need(v,msg){if(!v)throw new Error(msg);}
function readReply(r,q){
    need(r?.operationId===q.operationId,'Gateway reply did not match this operation.');
    if(r.state==='confirmed'){
        need(typeof r.txHash==='string'&&/^(?:0x)?[a-f0-9]{64}$/.test(r.txHash),'Invalid confirmation hash.');
        return {state:'confirmed',operationId:q.operationId,txHash:r.txHash};
    }
    if(r.state==='closed_no_debit'){
        need(Object.keys(r).sort().join(',')==='operationId,state','Unexpected WVM-20 closure result.');
        return {state:r.state,operationId:q.operationId};
    }
    need(['busy','pending_recovery','not_found'].includes(r.state),'Unexpected WVM-20 state.');
    return {state:r.state,operationId:q.operationId};
}
export async function sendToken({request,rpc,keySha256,signer,save,askOtp,confirm,clock}){
    const q=tokenOperation(request);
    const prepare=await rpc({...q,action:'prepare'});
    const bytes=checkedTokenEnvelope(q,prepare,keySha256,clock());
    const signature=await signer.sign(bytes);
    need(signature instanceof Uint8Array&&signature.length===3309,'Invalid local ML-DSA-65 proof.');
    const proof=Buffer.from(signature).toString('hex');
    const step=await rpc({...q,action:'prove',proof,ticket:prepare.ticket});
    need(step?.state==='pending_otp'&&step.operationId===q.operationId,'OTP step not confirmed; retain the recovery file.');
    need(clock()<prepare.expiresAt,'The authorization expired before submit; no transfer was submitted.');
    const otp=await askOtp();
    need(typeof otp==='string'&&/^[0-9]{6}$/.test(otp),'The code must have six digits; no transfer was submitted.');
    if(!await confirm())return {state:'cancelled',operationId:q.operationId};
    need(clock()<prepare.expiresAt,'The authorization expired before submit; no transfer was submitted.');
    // Persist only scoped evidence, before any request that can debit.
    await save({schema:1,operation:q,proof});
    try{
        const result=readReply(await rpc({...q,action:'submit',proof,otp}),q);
        need(['confirmed','closed_no_debit'].includes(result.state),'Confirmation not returned.');
        return result;
    }catch{
        throw new Error('No confirmed response. Do not submit again. Run token-transfer --recover for this wallet.');
    }
}
export async function recoverToken({record,rpc}){
    need(record?.schema===1&&hex(record.proof,6618),'Invalid WVM-20 recovery context.');
    const q=tokenOperation(record.operation);
    return readReply(await rpc({...q,action:'receipt',proof:record.proof}),q);
}
