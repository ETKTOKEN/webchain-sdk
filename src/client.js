const axios = require('axios');

function blockQuantity(value) {
  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value) || value < 0) throw new TypeError('Invalid block height');
    return '0x' + value.toString(16);
  }
  if (typeof value === 'string') {
    if (/^(latest|earliest|pending)$/.test(value)) return value;
    if (/^(?:[0-9]+|0x[0-9a-f]+)$/i.test(value)) {
      return '0x' + BigInt(value).toString(16);
    }
  }
  throw new TypeError('Invalid block height');
}

class WebChainClient {
  constructor(config) {
    this.rpcUrl = config.rpcUrl || 'https://rpc.webchain.e-talk.xyz';
    this.client = axios.create({
      baseURL: this.rpcUrl,
      timeout: 30000,
      headers: { 'Content-Type': 'application/json' }
    });
  }
  
  async call(method, params = [], id = 1) {
    try {
      const response = await this.client.post('', {
        jsonrpc: '2.0',
        method,
        params,
        id
      });
      
      if (response.data.error) {
        throw new Error(`RPC Error ${response.data.error.code}: ${response.data.error.message}`);
      }
      
      return response.data.result;
    } catch (error) {
      console.error('RPC Call failed:', error.message);
      throw error;
    }
  }
  
  
  async getChainId() {
    return this.call('eth_chainId');
  }
  
  async getBlockNumber() {
    const blockHex = await this.call('eth_blockNumber');
    return parseInt(blockHex, 16);
  }
  
  async getBalance(address, includePending = false) {
    const balanceHex = await this.call('eth_getBalance', [address, 'latest']);
    return parseInt(balanceHex, 16);
  }
  
  async getTransactionCount(address, blockTag = 'latest') {
    const nonceHex = await this.call('eth_getTransactionCount', [address, blockTag]);
    return parseInt(nonceHex, 16);
  }
  
  async sendRawTransaction(signedTx) {
    return this.call('eth_sendRawTransaction', [signedTx]);
  }
  
  async getTransactionReceipt(txHash) {
    return this.call('eth_getTransactionReceipt', [txHash]);
  }
  
  async getTransactionByHash(txHash) {
    return this.call('eth_getTransactionByHash', [txHash]);
  }
  
  async getBlockByNumber(blockNumber, fullTxs = false) {
    return this.call('eth_getBlockByNumber', [blockQuantity(blockNumber), fullTxs]);
  }
  
  async getBlockByHash(blockHash, fullTxs = false) {
    return this.call('eth_getBlockByHash', [blockHash, fullTxs]);
  }
  
  async getGasPrice() {
    return this.call('eth_gasPrice');
  }
  
  async estimateGas(txObject) {
    return this.call('eth_estimateGas', [txObject]);
  }
  
  async callContract(txObject, blockTag = 'latest') {
    return this.call('eth_call', [txObject, blockTag]);
  }
  
  
  async getETKChainId() {
    return this.call('etk_chainId');
  }
  
  async getETKBlockNumber() {
    const blockNum = await this.call('etk_blockNumber');
    return typeof blockNum === 'number' ? blockNum : parseInt(blockNum);
  }
  
  async getETKBalance(address, includePending = false) {
    const result = await this.call('etk_getBalance', [address, includePending]);
    
    return parseFloat(result);
  }
  
  async getETKTransactionCount(address) {
    const nonce = await this.call('etk_getTransactionCount', [address]);
    return typeof nonce === 'number' ? nonce : parseInt(nonce);
  }
  
  async getETKBlockByNumber(blockNumber, fullTxs = false) {
    const blockNumHex = typeof blockNumber === 'number' ? '0x' + blockNumber.toString(16) : blockNumber;
    return this.call('etk_getBlockByNumber', [blockNumHex, fullTxs]);
  }
  
  async getETKBlockByHash(blockHash, fullTxs = false) {
    return this.call('etk_getBlockByHash', [blockHash, fullTxs]);
  }
  
  async getETKTransactionByHash(txHash) {
    return this.call('etk_getTransactionByHash', [txHash]);
  }
  
  async getETKSyncing() {
    return this.call('etk_syncing', []);
  }
  
  async getETKGasPrice() {
    return this.call('etk_gasPrice', []);
  }
  
  async getETKValidators() {
    return this.call('etk_getValidators', []);
  }
  
  async getETKSupply() {
    return this.call('etk_getSupply', []);
  }
  
  
  async sendETKTransactionWithOTP(signedTx, userId, otp = null, privateKey = null) {
    
    if (privateKey !== null && privateKey !== undefined) {
      throw new Error('Do not send a private key to RPC. Use the protected local-signer flow.');
    }
    return this.call('etk_sendRawTransaction', [signedTx, userId, otp]);
  }
  
  
  async validateWallet(userId, walletAddress) {
    try {
      console.log(`🔍 Validating wallet for user ${userId}...`);
    
      
      const validationUrl = `${this.rpcUrl}/validate-wallet`;
    
      const response = await axios.get(validationUrl, {
        params: {
          user_id: userId,
          wallet_address: walletAddress.toLowerCase()
        },
        timeout: 10000
      });
    
      return response.data;
    
    } catch (error) {
      console.error('Wallet validation failed:', error.message);
      throw error;
    }
  }

  
  async getUserBalance(userId, checkValidator = false) {
    try {
      const response = await this.client.get(`/balance?user_id=${userId}&check_validator=${checkValidator}`);
      return response.data;
    } catch (error) {
      console.error('Get user balance failed:', error.message);
      throw error;
    }
  }
  
  async transferOffchainToOnchain(userId, amount, validatorAddress) {
    try {
      const response = await this.client.post('/transfer', {
        user_id: userId,
        amount: amount,
        validator_address: validatorAddress
      });
      return response.data;
    } catch (error) {
      console.error('Transfer failed:', error.message);
      throw error;
    }
  }
  
  async withdrawOnchain(userId, amount, toAddress, isOffchain = false, validatorAddress = '') {
    try {
      const response = await this.client.post('/withdraw', {
        user_id: userId,
        amount: amount,
        to: toAddress,
        is_offchain: isOffchain,
        validator_address: validatorAddress
      });
      return response.data;
    } catch (error) {
      console.error('Withdraw failed:', error.message);
      throw error;
    }
  }
  
  async confirmTransactionWithOTP(userId, otp) {
    try {
      const response = await this.client.post('/confirm_tx', {
        user_id: userId,
        otp: otp
      });
      return response.data;
    } catch (error) {
      console.error('Confirm transaction failed:', error.message);
      throw error;
    }
  }
  
  async processOrder(userEmail, wallet, orderData) {
    try {
      const response = await this.client.post('/process-order', {
        user_email: userEmail,
        wallet: wallet,
        order_data: orderData
      });
      return response.data;
    } catch (error) {
      console.error('Process order failed:', error.message);
      throw error;
    }
  }
  
  async mintToken(tokenId, amount, toWallet) {
    try {
      const response = await this.client.post(`/wp-json/webchain/v1/tokens/${tokenId}/mint`, {
        amount: amount,
        to_wallet: toWallet
      });
      return response.data;
    } catch (error) {
      console.error('Mint token failed:', error.message);
      throw error;
    }
  }
  
  async getDebugChain() {
    try {
      const response = await this.client.get('/wp-json/webchain/v1/debug-chain');
      return response.data;
    } catch (error) {
      console.error('Debug chain failed:', error.message);
      throw error;
    }
  }
  
  
  
  async batchCall(requests) {
    try {
      const response = await this.client.post('', requests);
      return response.data;
    } catch (error) {
      console.error('Batch call failed:', error.message);
      throw error;
    }
  }
}

module.exports = WebChainClient; 
