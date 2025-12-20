const RLP = require('rlp');
const {
  keccak256,
  privateToAddress,
  toBuffer
} = require('ethereumjs-util');

const { Transaction } = require('@ethereumjs/tx');
const { Common, Chain, Hardfork } = require('@ethereumjs/common');

class TransactionBuilder {
  constructor(config = {}) {
    this.config = config;
    this.chainId = config.chainId || 1000001;
    this.common = Common.custom(
      {
        chainId: this.chainId,
        networkId: this.chainId
      },
      {
        hardfork: Hardfork.Istanbul
      }
    );
  }

  
  async createETKTransfer(privateKey, toAddress, amountETK, options = {}) {
    try {
      
      const normalizedKey = privateKey.startsWith('0x')
        ? privateKey.slice(2)
        : privateKey;

      const privateKeyBuffer = Buffer.from(normalizedKey, 'hex');


      const fromAddress =
        '0x' + privateToAddress(privateKeyBuffer).toString('hex');


      const amountWei = BigInt(
        Math.round(Number(amountETK) * 1e18)
      );


      let nonce = options.nonce;
      if (nonce === undefined && options.client) {
        nonce = await options.client.getETKTransactionCount(fromAddress);
      }
      nonce = nonce ?? 0;


      const txData = {
        nonce: '0x' + nonce.toString(16),
        gasPrice: '0x0',
        gasLimit: '0x5208',

        to: toAddress.toLowerCase(),
        value: '0x' + amountWei.toString(16),
        data: '0x'
      };

      const tx = Transaction.fromTxData(txData, {
        common: this.common
      });

      const signedTx = tx.sign(privateKeyBuffer);
      const serializedTx = signedTx.serialize();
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

  
  decodeRawTransaction(rawTx) {
    try {
      const tx = Transaction.fromSerializedTx(
        Buffer.from(rawTx.replace('0x', ''), 'hex'),
        { common: this.common }
      );

      return {
        nonce: tx.nonce.toString(),
        gasPrice: tx.gasPrice.toString(),
        gasLimit: tx.gasLimit.toString(),
        to: tx.to ? '0x' + tx.to.toString('hex') : null,
        value: tx.value.toString(),
        from:
          '0x' + tx.getSenderAddress().toString('hex'),
        chainId: this.chainId
      };
    } catch (error) {
      throw new Error(
        `Failed to decode transaction: ${error.message}`
      );
    }
  }
}

module.exports = TransactionBuilder;
