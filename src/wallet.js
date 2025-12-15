const { randomBytes } = require('crypto');
const secp256k1 = require('secp256k1');
const keccak = require('keccak');

class Wallet {
  static generate() {
    let privateKey;
    do {
      privateKey = randomBytes(32);
    } while (!secp256k1.privateKeyVerify(privateKey));
    
    const publicKey = secp256k1.publicKeyCreate(privateKey, false).slice(1);
    
    // FIX: Convert publicKey to Buffer properly
    const publicKeyBuffer = Buffer.from(publicKey);
    const address = '0x' + keccak('keccak256').update(publicKeyBuffer).digest().slice(-20).toString('hex');
    
    return {
      privateKey: '0x' + privateKey.toString('hex'),
      publicKey: '0x' + publicKeyBuffer.toString('hex'),
      address: address.toLowerCase()
    };
  }
  
  static fromPrivateKey(privateKey) {
    try {
      const privateKeyHex = privateKey.replace('0x', '');
      const privateKeyBuffer = Buffer.from(privateKeyHex, 'hex');
      
      if (!secp256k1.privateKeyVerify(privateKeyBuffer)) {
        throw new Error('Invalid private key');
      }
      
      const publicKey = secp256k1.publicKeyCreate(privateKeyBuffer, false).slice(1);
      const publicKeyBuffer = Buffer.from(publicKey);
      const address = '0x' + keccak('keccak256').update(publicKeyBuffer).digest().slice(-20).toString('hex');
      
      return {
        privateKey: '0x' + privateKeyBuffer.toString('hex'),
        publicKey: '0x' + publicKeyBuffer.toString('hex'),
        address: address.toLowerCase()
      };
    } catch (error) {
      throw new Error('Invalid private key: ' + error.message);
    }
  }
  
  static validateAddress(address) {
    return /^0x[0-9a-f]{40}$/i.test(address);
  }
}

module.exports = Wallet;
