const WebChainSDK = require('@webchain/sdk');

// Create SDK instance
const sdk = new WebChainSDK({
  rpcUrl: 'https://rpc.webchain.e-talk.xyz'
});

// Check balance
const balance = await sdk.getBalance('0x...');
console.log(`Balance: ${WebChainSDK.utils.fromWei(balance)} ETK`);

// Send transaction
const wallet = WebChainSDK.Wallet.fromPrivateKey('0x...');
const txHash = await sdk.sendTransaction({
  from: wallet.address,
  to: '0x...',
  value: WebChainSDK.utils.toWei('1.5'),
  privateKey: wallet.privateKey
});

console.log(`Transaction sent: ${txHash}`);