import {createHash,sign,verify,createPublicKey} from 'node:crypto';
import eth from 'ethereumjs-util';
const {ecsign,ecrecover,pubToAddress,privateToAddress,BN}=eth;
const N_DIV_2=new BN('7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0',16);
const DOMAIN=Buffer.from('WCPQC-001/SDK-ETK/SEND/V1\0','ascii');
const chain=1000001;
const az=/^0x[a-f0-9]{40}$/;
const hashRe=/^[a-f0-9]{64}$/;
const K={legacy:1,pqc:2};
const uint=(x,n)=>{
  const as=BigInt(x);
  if(as<0n||as>=1n<<BigInt(8*n))throw Error('integer out of range');
  return Buffer.from(as.toString(16).padStart(2*n,'0'),'hex');
};
const hex=s=>Buffer.from(s,'hex');
const digest=v=>createHash('sha256').update(v).digest();
const add=v=>hex(v.slice(2));
const addr=b=>'0x'+b.toString('hex');
function check(ok){if(!ok)throw new Error('Invalid terminal transfer context');}
export function frame(intent,now){
  check(intent.chainId===chain&&Number.isSafeInteger(intent.userId)&&intent.userId>0);
  check(typeof intent.from==='string'&&typeof intent.to==='string'&&az.test(intent.from)&&az.test(intent.to)&&
        ![intent.from,intent.to].includes('0x'+'0'.repeat(40))&&intent.from!==intent.to);
  check(typeof intent.units==='string'&&/^[1-9][0-9]{0,29}$/.test(intent.units)&&
        typeof intent.nonce==='string'&&/^(0|[1-9][0-9]{0,19})$/.test(intent.nonce));
  check(Object.hasOwn(K,intent.mode)&&Number.isInteger(intent.policyVersion)&&intent.policyVersion>=1&&intent.policyVersion<=0xffffffff&&
        typeof intent.credential==='string'&&hashRe.test(intent.credential)&&typeof intent.challenge==='string'&&hashRe.test(intent.challenge));
  check(Number.isSafeInteger(now)&&now>=0&&Number.isSafeInteger(intent.expiresAt)&&intent.expiresAt>now&&intent.expiresAt<=now+180);
  return Buffer.concat([DOMAIN,uint(chain,8),uint(intent.userId,8),add(intent.from),add(intent.to),uint(intent.units,16),
    uint(intent.nonce,8),uint(K[intent.mode],1),uint(intent.policyVersion,4),hex(intent.credential),hex(intent.challenge),uint(intent.expiresAt,8)]);
}
export function sameTransfer(request,intent){
  for(const prop of ['chainId','userId','from','to','units','nonce','mode','policyVersion','credential'])check(Object.hasOwn(request,prop)&&request[prop]===intent[prop]);
}
/** Demonstrates local legacy signing only. The private key is never a wire parameter. */
export function signLegacy(intent, now, privateKey){
  const b=frame(intent,now);
  check(intent.mode==='legacy'&&Buffer.isBuffer(privateKey)&&privateKey.length===32&&addr(privateToAddress(privateKey))===intent.from);
  const {r,s,v}=ecsign(digest(b),privateKey);
  return Buffer.concat([r,s,Buffer.from([v-27])]).toString('hex');
}
export function verifyLegacy(intent,now,proof) {
  try {
    check(intent.mode==='legacy'&&typeof proof==='string'&&/^[a-f0-9]{128}0[01]$/.test(proof));
    const sig=hex(proof);
    const s=sig.subarray(32,64);
    check(new BN(s).gt(new BN(0))&&new BN(s).lte(N_DIV_2));
    return addr(pubToAddress(ecrecover(digest(frame(intent,now)),sig[64]+27,sig.subarray(0,32),s)))===intent.from;
  }catch{return false;}
}
const spki=hex('308207b2300b0609608648016503040312038207a100');
export function pqcFingerprint(pub){
  const d=pub.export({type:'spki',format:'der'});
  check(pub.asymmetricKeyType==='ml-dsa-65'&&d.length===spki.length+1952&&d.subarray(0,spki.length).equals(spki));
  return digest(d.subarray(spki.length)).toString('hex');
}
export function signPqc(intent,now,key){
  check(intent.mode==='pqc'&&pqcFingerprint(createPublicKey(key))===intent.credential);
  return sign(null,frame(intent,now),key).toString('hex');
}
export function verifyPqc(intent,now,proof,registeredPublicKey){
  try {
    check(intent.mode==='pqc'&&typeof proof==='string'&&/^[a-f0-9]{6618}$/.test(proof)&&
      pqcFingerprint(registeredPublicKey)===intent.credential);
    return verify(null,frame(intent,now),registeredPublicKey,hex(proof));
  }catch{return false;}
}
