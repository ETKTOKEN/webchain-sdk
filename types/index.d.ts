declare class WebChainSDK {
  constructor(config?: { rpcUrl?: string; chainId?: number; gasPrice?: number });
  static Wallet: {
    generate(): WebChainSDK.WalletRecord;
    fromPrivateKey(privateKey: string): WebChainSDK.WalletRecord;
  };
  static utils: Record<string, (...args: any[]) => any>;
  getChainId(): Promise<string>;
  getBlockNumber(): Promise<number>;
  getBalance(address: string, includePending?: boolean): Promise<number>;
  getTransactionCount(address: string, blockTag?: string): Promise<number>;
  getTransactionReceipt(hash: string): Promise<unknown>;
  getTransactionByHash(hash: string): Promise<unknown>;
  getBlockByNumber(block: number | string, fullTxs?: boolean): Promise<unknown>;
  getBlockByHash(hash: string, fullTxs?: boolean): Promise<unknown>;
  getETKChainId(): Promise<number | string>;
  getETKBlockNumber(): Promise<number>;
  getETKBalance(address: string, includePending?: boolean): Promise<number>;
  getETKTransactionCount(address: string): Promise<number>;
  getETKBlockByNumber(block: string | number, fullTxs?: boolean): Promise<unknown>;
  getETKBlockByHash(hash: string, fullTxs?: boolean): Promise<unknown>;
  getETKTransactionByHash(hash: string): Promise<unknown>;
  getETKSyncing(): Promise<unknown>;
  getETKGasPrice(): Promise<unknown>;
  getETKValidators(): Promise<unknown[]>;
  getETKSupply(): Promise<string | number>;
  createETKTransfer(key: string, to: string, amount: number | string, options?: { nonce?: number }): Promise<{ raw: string; hash: string; nonce: number }>;
  sendRawTransaction(raw: string): Promise<unknown>;
  sendETKTransactionWithOTP(raw: string, userId: number, otp?: string | null): Promise<unknown>;
  validateWallet(userId: number, address: string): Promise<unknown>;
  getUserBalance(userId: number, checkValidator?: boolean): Promise<unknown>;
  transferOffchainToOnchain(userId: number, amount: number, validatorAddress: string): Promise<unknown>;
  withdrawOnchain(userId: number, amount: number, to: string, isOffchain?: boolean, validatorAddress?: string): Promise<unknown>;
  confirmTransactionWithOTP(userId: number, otp: string): Promise<unknown>;
  processOrder(email: string, wallet: string, orderData: unknown): Promise<unknown>;
  mintToken(tokenId: number, amount: number, to: string): Promise<unknown>;
  getDebugChain(): Promise<unknown>;
  batchCall(requests: unknown[]): Promise<unknown>;
}
declare namespace WebChainSDK {
  interface WalletRecord { address: string; privateKey: string; publicKey: string }
}
export = WebChainSDK;
