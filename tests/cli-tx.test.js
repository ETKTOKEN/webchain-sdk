const test=require('node:test');
const assert=require('node:assert/strict');
const {createServer}=require('node:http');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const {join}=require('node:path');
const run=promisify(execFile);
test('transaction CLI distinguishes successful, failed, pending and unknown receipts',async()=>{
 const txHash='0x'+'1'.repeat(64), address='0x'+'2'.repeat(40);
 const tx={hash:txHash,from:address,to:address,value:'0x1',nonce:'0x0',blockNumber:'0x1'};
 let remoteTx=tx, remoteReceipt, unexpected=[];
 const server=createServer(async(req,res)=>{
  let body='';for await(const d of req)body+=d;
  const {method,id}=JSON.parse(body);
  if(!['eth_getTransactionByHash','eth_getTransactionReceipt'].includes(method))unexpected.push(method);
  res.setHeader('Content-Type','application/json');
  res.end(JSON.stringify({jsonrpc:'2.0',id,result:method==='eth_getTransactionByHash'?remoteTx:remoteReceipt}));
 });
 await new Promise((res,rej)=>server.once('error',rej).listen(0,'127.0.0.1',res));
 const rpc='http://127.0.0.1:'+server.address().port+'/';
 const go=(hash=txHash)=>run(process.execPath,[join(__dirname,'../bin/webchain-cli.js'),'tx',hash,'--rpc',rpc],{
  timeout:8000,env:{...process.env,NO_PROXY:'localhost,127.0.0.1',no_proxy:'localhost,127.0.0.1'}});
 try{
  for(const [result,label] of [
   [{status:'0x1',gasUsed:0},'Success'],[{status:'0x0'},'Failed'],
   [{status:false},'Failed'],[null,'Pending'],[{status:'unknown'},'Unknown']
  ]){
   remoteReceipt=result;
   const r=await go();
   assert(r.stdout.includes('Status: '+label));
   if(result?.gasUsed===0)assert(r.stdout.includes('Gas Used: 0'));
  }
  remoteTx=null;
  await assert.rejects(go(),e=>e.code===1&&e.stderr.includes('Transaction not found'));
  await assert.rejects(go('bad-hash'),e=>e.code===1&&e.stderr.includes('Invalid transaction hash'));
  assert.deepEqual(unexpected,[]);
 }finally{server.close();}
});
