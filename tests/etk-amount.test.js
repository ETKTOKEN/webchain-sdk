const assert = require('node:assert/strict');
const test = require('node:test');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const WebChainSDK = require('../src');

const key = '0x' + '1'.padStart(64, '0');
const recipient = '0x' + '11'.repeat(20);
const signer = WebChainSDK.Wallet.fromPrivateKey(key).address.toLowerCase();

test('signed ETK dry-run transaction preserves exact base units and decodes addresses', async () => {
  const sdk = new WebChainSDK({ rpcUrl: 'http://127.0.0.1:1' });
  for (const [input, units] of [
    ['0.000000000000000001', '1'],
    ['1.000000000000000001', '1000000000000000001'],
    [1e-18, '1'],
    [1.25, '1250000000000000000'],
  ]) {
    const tx = await sdk.createETKTransfer(key, recipient, input, { nonce: 0 });
    const decoded = sdk.transactions.decodeRawTransaction(tx.raw);
    assert.equal(decoded.value, units);
    assert.equal(decoded.to, recipient);
    assert.equal(decoded.from, signer);
  }

  for (const bad of ['0', '1e-3', '-1', '1.0000000000000000001', '1.2junk', '1\n', '9'.repeat(78), Infinity]) {
    await assert.rejects(sdk.createETKTransfer(key, recipient, bad, { nonce: 0 }),
      /positive ETK amount|out of range/);
  }
});

test('existing CLI passes precise amounts and refuses inline legacy keys in live mode', () => {
  const bin = path.join(__dirname, '../bin/webchain-cli.js');
  const args = [bin, 'transfer', signer, recipient, '1.000000000000000001',
    '--user-id', '1', '--private-key', key, '--nonce', '0', '--rpc', 'http://127.0.0.1:1'];
  const dryRun = spawnSync(process.execPath, [...args, '--dry-run'], { encoding: 'utf8', timeout: 8000 });
  assert.equal(dryRun.status, 0, dryRun.stderr);
  assert.match(dryRun.stdout, /Amount: 1\.000000000000000001 ETK/);
  assert.match(dryRun.stdout, /Dry run complete/);
  assert.ok(!dryRun.stdout.includes(key));

  const live = spawnSync(process.execPath, args, { encoding: 'utf8', timeout: 8000 });
  assert.equal(live.status, 1);
  assert.match(live.stderr, /Do not pass a private key or nonce/);
});
