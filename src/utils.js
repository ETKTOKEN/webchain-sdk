const BigNumber = require('bignumber.js');

const utils = {
  parseETKAmount: (amount) => {
    // Preserve the decimal text supplied by the CLI. Number callers keep their
    // existing input type, with the precision of the number they supplied.
    const decimal = typeof amount === 'number' && Number.isFinite(amount)
      ? new BigNumber(amount).toFixed()
      : amount;
    const match = typeof decimal === 'string' && /^(\d{1,78})(?:\.(\d{1,18}))?$/.exec(decimal);
    if (!match || match[0] !== decimal) throw new Error('Enter a positive ETK amount with at most 18 decimal places.');

    const units = BigInt(match[1] + (match[2] || '').padEnd(18, '0'));
    if (units === 0n || units >= (1n << 256n)) throw new Error('ETK amount is out of range.');
    return units;
  },

  toWei: (amount, decimals = 18) => {
    try {
      // Use BigNumber to avoid floating point issues
      const bnAmount = new BigNumber(amount);
      const factor = new BigNumber(10).pow(decimals);
      return bnAmount.times(factor).toFixed(0);
    } catch (error) {
      console.error('toWei error:', error.message);
      return '0';
    }
  },
  
  fromWei: (amount, decimals = 18) => {
    try {
      // Handle both string and number input
      const amountStr = typeof amount === 'number' ? amount.toString() : amount;
      const bnAmount = new BigNumber(amountStr);
      const divisor = new BigNumber(10).pow(decimals);
      
      // Use toFixed to avoid scientific notation, but remove trailing zeros
      const result = bnAmount.dividedBy(divisor);
      // Return as string without scientific notation
      return result.toFixed(decimals).replace(/\.?0+$/, '');
    } catch (error) {
      console.error('fromWei error:', error.message);
      return '0';
    }
  },
  
  formatBalance: (balance, decimals = 4) => {
    try {
      const bnBalance = new BigNumber(balance);
      return bnBalance.toFixed(decimals);
    } catch (error) {
      return '0';
    }
  },
  
  isValidAddress: (address) => {
    if (!address || typeof address !== 'string') return false;
    return /^0x[0-9a-f]{40}$/i.test(address);
  },
  
  // Helper to ensure address is in correct format
  normalizeAddress: (address) => {
    if (!address) return '';
    const addr = address.toString().trim();
    return addr.toLowerCase();
  }
};

module.exports = utils;
