const WebChainClient = require('./client');
const Wallet = require('./wallet');
const TransactionBuilder = require('./transactions');
const utils = require('./utils');

class WebChainSDK {
  constructor(config = {}) {
    this.config = config;
    this.client = new WebChainClient(config);
    this.transactions = new TransactionBuilder(config);
  }
  
  
  async getChainId() {
    return this.client.getChainId();
  }
  
  async getBlockNumber() {
    return this.client.getBlockNumber();
  }
  
  async getBalance(address, includePending = false) {
    return this.client.getBalance(address, includePending);
  }
  
  async getTransactionCount(address, blockTag = 'latest') {
    return this.client.getTransactionCount(address, blockTag);
  }
  
  async sendRawTransaction(signedTx) {
    return this.client.sendRawTransaction(signedTx);
  }
  
  async getTransactionReceipt(txHash) {
    return this.client.getTransactionReceipt(txHash);
  }
  
  async getTransactionByHash(txHash) {
    return this.client.getTransactionByHash(txHash);
  }
  
  async getBlockByNumber(blockNumber, fullTxs = false) {
    return this.client.getBlockByNumber(blockNumber, fullTxs);
  }
  
  async getBlockByHash(blockHash, fullTxs = false) {
    return this.client.getBlockByHash(blockHash, fullTxs);
  }
  
  
  async getETKChainId() {
    return this.client.getETKChainId();
  }
  
  async getETKBlockNumber() {
    return this.client.getETKBlockNumber();
  }
  
  async getETKBalance(address, includePending = false) {
    return this.client.getETKBalance(address, includePending);
  }
  
  async getETKTransactionCount(address) {
    return this.client.getETKTransactionCount(address);
  }
  
  async getETKBlockByNumber(blockNumber, fullTxs = false) {
    return this.client.getETKBlockByNumber(blockNumber, fullTxs);
  }
  
  async getETKBlockByHash(blockHash, fullTxs = false) {
    return this.client.getETKBlockByHash(blockHash, fullTxs);
  }
  
  async getETKTransactionByHash(txHash) {
    return this.client.getETKTransactionByHash(txHash);
  }
  
  async getETKSyncing() {
    return this.client.getETKSyncing();
  }
  
  async getETKGasPrice() {
    return this.client.getETKGasPrice();
  }
  
  async getETKValidators() {
    return this.client.getETKValidators();
  }
  
  async getETKSupply() {
    return this.client.getETKSupply();
  }
  
  
  async createETKTransfer(privateKey, toAddress, amountETK, { nonce } = {}) {
    if (nonce !== undefined && (!Number.isSafeInteger(nonce) || nonce < 0)) {
      throw new Error('Invalid transaction nonce.');
    }
    return this.transactions.createETKTransfer(privateKey, toAddress, amountETK, {
      client: this.client,
      utils: utils,
      nonce
    });
  }
  
  async sendETKTransactionWithOTP(signedTx, userId, otp = null, privateKey = null) {
    return this.client.sendETKTransactionWithOTP(signedTx, userId, otp, privateKey);
  }
  
  async validateWallet(userId, walletAddress) {
    return this.client.validateWallet(userId, walletAddress);
  }

  
  async getUserBalance(userId, checkValidator = false) {
    return this.client.getUserBalance(userId, checkValidator);
  }
  
  async transferOffchainToOnchain(userId, amount, validatorAddress) {
    return this.client.transferOffchainToOnchain(userId, amount, validatorAddress);
  }
  
  async withdrawOnchain(userId, amount, toAddress, isOffchain = false, validatorAddress = '') {
    return this.client.withdrawOnchain(userId, amount, toAddress, isOffchain, validatorAddress);
  }
  
  async confirmTransactionWithOTP(userId, otp) {
    return this.client.confirmTransactionWithOTP(userId, otp);
  }
  
  async processOrder(userEmail, wallet, orderData) {
    return this.client.processOrder(userEmail, wallet, orderData);
  }
  
  async mintToken(tokenId, amount, toWallet) {
    return this.client.mintToken(tokenId, amount, toWallet);
  }
  
  async getDebugChain() {
    return this.client.getDebugChain();
  }
  

  async batchCall(requests) {
    return this.client.batchCall(requests);
  }
}


WebChainSDK.Wallet = Wallet;
WebChainSDK.utils = utils;

module.exports = WebChainSDK;
