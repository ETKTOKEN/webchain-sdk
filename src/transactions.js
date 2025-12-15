const RLP = require('rlp');
const {
  keccak256,
  privateToAddress
} = require('ethereumjs-util');
const { Transaction } = require('ethereumjs-tx');

class TransactionBuilder {
  constructor(config = {}) {
    this.config = config;
    this.chainId = config.chainId || 1000001;
  }

  /**
   * Create a signed ETK transfer transaction
   */
  async createETKTransfer(privateKey, toAddress, amountETK, options = {}) {
    try {
      /* =========================
         PRIVATE KEY NORMALIZATION
      ========================= */
      const normalizedKey = privateKey.startsWith('0x')
        ? privateKey.slice(2)
        : privateKey;

      const privateKeyBuffer = Buffer.from(normalizedKey, 'hex');

      /* =========================
         DERIVE SENDER ADDRESS
      ========================= */
      const fromAddress =
        '0x' + privateToAddress(privateKeyBuffer).toString('hex');

      /* =========================
         AMOUNT → WEI (18 decimals)
      ========================= */
      const amountWei = BigInt(
        Math.floor(parseFloat(amountETK) * 1e18)
      ).toString();

      /* =========================
         NONCE
      ========================= */
      let nonce = options.nonce;
      if (nonce === undefined && options.client) {
        nonce = await options.client.getETKTransactionCount(fromAddress);
      }
      nonce = nonce ?? 0;

      /* =========================
         TRANSACTION DATA
      ========================= */
      const txData = {
        nonce: '0x' + nonce.toString(16),
        gasPrice: '0x3b9aca00', // 1 Gwei
        gasLimit: '0x5208',     // 21,000
        to: toAddress.toLowerCase(),
        value: '0x' + BigInt(amountWei).toString(16),
        data: '0x',
        chainId: this.chainId
      };

      console.log('Creating transaction:', txData);

      /* =========================
         IMPORTANT FIX (SOLUTION A)
      ========================= */
      const tx = new Transaction(txData, {
        chain: 'mainnet',      // REQUIRED for ethereumjs-tx v3
        hardfork: 'istanbul',  // Stable & widely supported
        chainId: this.chainId
      });

      tx.sign(privateKeyBuffer);

      /* =========================
         SERIALIZE & HASH
      ========================= */
      const serializedTx = tx.serialize();
      const rawTx = '0x' + serializedTx.toString('hex');
      const txHash =
        '0x' + keccak256(serializedTx).toString('hex');

      return {
        raw: rawTx,
        hash: txHash,
        from: fromAddress,
        to: toAddress,
        amount: amountETK,
        nonce
      };
    } catch (error) {
      throw new Error(`Transaction creation failed: ${error.message}`);
    }
  }

  /**
   * Create OTP transfer (same logic)
   */
  async createETKTransferWithOTP(
    privateKey,
    toAddress,
    amountETK,
    userId,
    options = {}
  ) {
    return this.createETKTransfer(
      privateKey,
      toAddress,
      amountETK,
      options
    );
  }

  /**
   * Decode raw transaction
   */
  decodeRawTransaction(rawTx) {
    try {
      const tx = Transaction.fromSerializedTx(
        Buffer.from(rawTx.replace('0x', ''), 'hex'),
        {
          chain: 'mainnet',
          hardfork: 'istanbul',
          chainId: this.chainId
        }
      );

      return {
        nonce: tx.nonce.toString(),
        gasPrice: tx.gasPrice.toString(),
        gasLimit: tx.gasLimit.toString(),
        to: '0x' + tx.to.toString('hex'),
        value: tx.value.toString(),
        from:
          '0x' + tx.getSenderAddress().toString('hex'),
        chainId: tx.getChainId()
      };
    } catch (error) {
      throw new Error(
        `Failed to decode transaction: ${error.message}`
      );
    }
  }
}

module.exports = TransactionBuilder;