#!/usr/bin/env node

const yargs = require('yargs/yargs');
const { hideBin } = require('yargs/helpers');
const readline = require('readline');
const fs = require('fs');
const path = require('path');
const { Writable } = require('node:stream');
const PqcWallet = require('../src/pqc-wallet');

const WebChainSDK = require('../src/index');
const pkg = require('../package.json');

const DEFAULT_RPC =
  process.env.WEBCHAIN_RPC || 'https://rpc.webchain.e-talk.xyz';

function printClosedTransfer(result) {
  console.log(result.localRecoveryFileRetained
    ? 'Transfer declined. No funds moved. The recovery record is still pending locally. Run recovery again before starting a new transfer.'
    : 'Transfer declined. No funds moved. You can start a new transfer.');
  process.exitCode = 1;
}
const cli = yargs(hideBin(process.argv));


function askQuestion(query) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  });

  return new Promise(resolve =>
    rl.question(query, ans => {
      rl.close();
      resolve(ans);
    })
  );
}

function askSecret(label) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error('Use an interactive terminal for hidden wallet input.');
  }
  process.stdout.write(label);
  const sink = new Writable({ write(chunk, encoding, done) { done(); } });
  const rl = readline.createInterface({ input: process.stdin, output: sink, terminal: true });
  return new Promise((resolve, reject) => {
    rl.on('SIGINT', () => rl.close());
    rl.once('close', () => reject(new Error('Wallet operation cancelled.')));
    rl.question('', value => {
      resolve(value);
      rl.close();
      process.stdout.write('\n');
    });
  });
}

async function createPqcWallet() {
  console.log('Use a strong, password-manager-generated passphrase. Keep it with your recovery plan.');
  const pass = await askSecret('New backup passphrase (hidden): ');
  if (pass !== await askSecret('Confirm backup passphrase (hidden): ')) {
    throw new Error('Passphrases do not match. No wallet created.');
  }
  const wallet = PqcWallet.generate(pass);
  const file = path.resolve('webchain-pqc-' + wallet.address.slice(2) + '.encrypted.pem');
  fs.writeFileSync(file, wallet.encryptedPrivateKey, { flag: 'wx', mode: 0o600 });
  console.log('Algorithm: ML-DSA-65');
  console.log('Address:', wallet.address);
  console.log('Encrypted backup:', file);
  console.log('Standalone wallet: no E-TALK enrollment or sending rights.');
}

cli
  .scriptName('webchain')
  .usage('$0 <command> [options]')

  
  .command('wallet', 'Manage wallets', yargs => {
    return yargs
      .command(
        'create',
        'Create a new wallet',
        yargs =>
          yargs.option('show-private-key', {
            describe: 'Display private key (not recommended)',
            type: 'boolean',
            default: false
          }).option('type', {
            choices: ['pqc', 'secp256k1'],
            describe: 'Wallet key type; prompts in a terminal if omitted'
          }),
        async argv => {
          let type = argv.type;
          if (!type && !argv.showPrivateKey && process.stdin.isTTY && process.stdout.isTTY) {
            const answer = (await askQuestion('Wallet type: [1] PQC (ML-DSA-65), [2] secp256k1. Choose 1 or 2: ')).trim();
            if (!['1', '2'].includes(answer)) throw new Error('Choose 1 or 2. No wallet created.');
            type = answer === '1' ? 'pqc' : 'secp256k1';
          }
          if (type === 'pqc') {
            if (argv.showPrivateKey) throw new Error('PQC private keys can only be saved as encrypted backups.');
            return createPqcWallet();
          }
          console.log('🔐 Generating wallet...\n');
          console.log('Algorithm: secp256k1');

          const wallet = WebChainSDK.Wallet.generate();

          console.log('=== WebChain Wallet ===');
          console.log('Address:', wallet.address);
          console.log('Public Key:', wallet.publicKey);

          if (argv.showPrivateKey) {
            console.log('Private Key:', wallet.privateKey);
            console.log('⚠️ NEVER share your private key.');
          } else {
            console.log('Private Key: [hidden]');
            console.log('ℹ️ Use --show-private-key to display it');
          }
        }
      )
      .command(
        'import <privateKey>',
        'Import wallet from private key',
        yargs => yargs.positional('privateKey', { type: 'string', describe: 'secp256k1 private key' }),
        async argv => {
          try {
            const wallet = WebChainSDK.Wallet.fromPrivateKey(argv.privateKey);
            console.log('✅ Wallet imported');
            console.log('Address:', wallet.address);
          } catch (err) {
            console.error('❌ Wallet import failed: invalid secp256k1 private key.');
            process.exitCode = 1;
          }
        }
      )
      .command(
        'restore-pqc <file>',
        'Recover the address from an encrypted PQC backup',
        yargs => yargs.positional('file', { type: 'string', describe: 'Encrypted wallet backup' }),
        async argv => {
          const fd = fs.openSync(argv.file, 'r');
          let encrypted;
          try {
            const stat = fs.fstatSync(fd);
            if (!stat.isFile() || stat.size > 16384) throw new Error('Invalid wallet backup.');
            const data = Buffer.alloc(16385);
            const size = fs.readSync(fd, data, 0, data.length, 0);
            if (size > 16384) throw new Error('Invalid wallet backup.');
            encrypted = data.subarray(0, size).toString('utf8');
          } finally { fs.closeSync(fd); }
          const wallet = PqcWallet.restore(encrypted, await askSecret('Backup passphrase (hidden): '));
          console.log('Algorithm: ML-DSA-65');
          console.log('Address:', wallet.address);
        }
      )
      .demandCommand(1);
  })

  
  .command('token-status', 'Read W8 WVM-20 CLI availability (no wallet or OTP)',
    yargs => yargs.strictOptions(), async () => {
      try {
        const { officialTokenTransport } = await import('../src/terminal/token-transfer.mjs');
        const result = await officialTokenTransport([]);
        if (!['validator_pqc_open','validator_pqc_stopped','validator_pqc_paused'].includes(result.state)) {
          throw new Error('Unrecognized WVM-20 gateway status.');
        }
        console.log('WVM-20 CLI:', result.state === 'validator_pqc_open' ? 'open for enrolled PQC validators' : 'not accepting sends');
        console.log('Read only. No wallet, OTP, or transfer used.');
      } catch (e) { console.error(e.message); process.exitCode = 1; }
    })
  .command('token-transfer [from] [to] [amount]', 'Send WVM-20 from an enrolled PQC validator or recover its receipt',
    yargs => yargs
      .positional('from', { type: 'string', describe: 'Enrolled validator wallet' })
      .positional('to', { type: 'string', describe: 'Exact recipient address' })
      .positional('amount', { type: 'string', describe: 'Exact decimal token amount (not ETK)' })
      .option('token-id', { type: 'number', describe: 'Canonical WVM-20 token ID' })
      .option('user-id', { type: 'number', describe: 'E-TALK validator account ID' })
      .option('pqc-backup', { type: 'string', describe: 'Existing encrypted validator JSON backup; stays local' })
      .option('recover', { type: 'string', describe: 'Read-only lookup of the pending receipt by sender' })
      .strictOptions(),
    async argv => {
      try {
        const token = await import('../src/terminal/token-transfer.mjs');
        let result;
        if (argv.recover !== undefined) {
          if ([argv.from,argv.to,argv.amount,argv.tokenId,argv.userId,argv.pqcBackup].some(v=>v!==undefined))
            throw new Error('Use --recover with the sender address only.');
          result=await token.readOriginalTokenReceipt(argv.recover.toLowerCase());
        } else {
          if (!process.stdin.isTTY || !process.stdout.isTTY)
            throw new Error('Use an interactive terminal for a live WVM-20 transfer.');
          if (typeof argv.from!=='string'||typeof argv.to!=='string'||typeof argv.amount!=='string')
            throw new Error('Supply sender, recipient, exact token amount, --token-id, --user-id and --pqc-backup.');
          result=await token.runTokenTransfer({...argv,from:argv.from.toLowerCase(),to:argv.to.toLowerCase()},
            {askSecret,review:async o=>{
              console.log('WVM-20 token #'+o.tokenId+' · Amount '+o.amount);
              console.log('Sender:',o.from,'· Validator:',o.userId);
              console.log('Recipient:',o.to);
              console.log('Check the exact amount, token ID and full recipient in the OTP email before using the code.');
              return (await askQuestion('Type PREPARE to continue: ')).trim()==='PREPARE';
            },confirm:async()=> (await askQuestion('Type SEND to submit this WVM-20 transfer: ')).trim()==='SEND'});
        }
        if(result.state==='confirmed'){
          console.log('Confirmed WVM-20 receipt:',result.txHash);
          console.log('Operation:',result.operationId);
          if(result.localRecoveryFileRetained)console.log('The local recovery file was kept; do not submit again.');
        }else if(result.state==='closed_no_debit'){
          printClosedTransfer(result);
        }else if(result.state==='cancelled'){
          console.log('Cancelled before submission. No transfer sent.');
        }else{
          console.log('WVM-20 receipt:',result.state,'· Operation:',result.operationId);
          console.log('Keep the recovery file. Do not start another transfer for this operation.');
          process.exitCode=1;
        }
      } catch (e) { console.error(e.message); process.exitCode=1; }
    })

  .command(
    'transfer [from] [to] [amount]',
    'Send authorized ETK, dry-run, or recover a receipt',
    yargs => {
      return yargs
        .positional('from', { describe: 'Sender address', type: 'string' })
        .positional('to', { describe: 'Recipient address', type: 'string' })
        .positional('amount', { describe: 'Amount of ETK', type: 'string' })
        .option('mode', { describe: 'Registered wallet signer', choices: ['legacy','pqc'] })
        .option('pqc-backup', { describe: 'Local encrypted E-TALK validator backup', type: 'string' })
        .option('recover', { describe: 'Read the saved receipt for this sender address only', type: 'string' })
        .option('private-key', {
          alias: 'k',
          describe: 'Sender private key (prefer the hidden prompt or a key file)',
          type: 'string'
        })
        .option('private-key-file', {
          describe: 'File containing private key',
          type: 'string'
        })
        .option('user-id', {
          alias: 'u',
          describe: 'User ID for OTP verification',
          type: 'number'
        })
        .option('rpc', {
          alias: 'r',
          describe: 'RPC URL (dry run only)'
        })
        .option('nonce', {
          describe: 'Manual nonce',
          type: 'number'
        })
        .option('dry-run', {
          describe: 'Create transaction but do not send',
          type: 'boolean',
          default: false
        });
    },
    async argv => {
      if (argv.recover || !argv.dryRun) {
        try {
          const transfer = await import('../src/terminal/transfer.mjs');
          if (argv.recover) {
            if (argv.from || argv.to || argv.amount || argv.dryRun || argv.mode || argv.rpc ||
                argv.privateKey || argv.privateKeyFile || argv.pqcBackup || argv.nonce !== undefined ||
                argv.userId !== undefined) throw new Error('Use --recover with the sender address only.');
            const receipt = await transfer.readOriginalReceipt(argv.recover.toLowerCase());
            if(receipt.status==='closed_no_debit')printClosedTransfer(receipt);
            else console.log('Confirmed receipt:', receipt.hash);
            return;
          }
          if (argv.rpc || argv.nonce !== undefined || argv.privateKey || argv.privateKeyFile ||
              (argv.mode==='legacy'&&argv.pqcBackup)) {
            throw new Error('Live send uses the official WebChain endpoint and hidden local input. Do not pass a private key or nonce.');
          }
          if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('Use an interactive terminal for a live transfer.');
          if (typeof argv.from !== 'string' || typeof argv.to !== 'string' || typeof argv.amount !== 'string')
            throw new Error('Supply sender, recipient, and exact ETK amount.');
          const units = WebChainSDK.utils.parseETKAmount(argv.amount).toString();
          const result = await transfer.runLiveTransfer({...argv,units,from:argv.from.toLowerCase(),to:argv.to.toLowerCase()},
            {askSecret,confirm:async i => {
              console.log('WebChain:', i.chainId, '· Wallet mode:', i.mode);
              console.log('Sender:', i.from, '· Account:', i.userId);
              console.log('Recipient:', i.to, '· Amount:', argv.amount, 'ETK');
              return (await askQuestion('Type SEND to continue: ')).trim() === 'SEND';
            }});
          if(result.status==='closed_no_debit')printClosedTransfer(result);
          else console.log('Confirmed receipt:', result.hash);
        } catch (e) { console.error(e.message); process.exitCode=1; }
        return;
      }
      if (argv.mode === 'pqc' || argv.pqcBackup) {
        console.error('The legacy raw-transaction dry run does not use a PQC backup. Use wallet restore-pqc for local recovery.');
        process.exitCode=1;
        return;
      }
      if (!Number.isSafeInteger(argv.userId) || argv.userId<1 || !argv.from || !argv.to || !argv.amount) {
        console.error('Supply a sender, recipient, amount, and --user-id.');
        process.exitCode=1;
        return;
      }
      const sdk = new WebChainSDK({ rpcUrl: argv.rpc || DEFAULT_RPC });
    
      
      if (
        !WebChainSDK.utils.isValidAddress(argv.from) ||
        !WebChainSDK.utils.isValidAddress(argv.to)
      ) {
        console.error('❌ Invalid WebChain EVM address format (0x...)');
        process.exit(1);
      }
    
      
      const amount = argv.amount;
      try {
        WebChainSDK.utils.parseETKAmount(amount);
      } catch (error) {
        console.error(error.message);
        process.exitCode = 1;
        return;
      }
    
      
      let privateKey = argv.privateKey;
    
      if (argv.privateKeyFile) {
        try {
          privateKey = fs.readFileSync(argv.privateKeyFile, 'utf8').trim();
        } catch {
          console.error('❌ Failed to read private key file');
          process.exit(1);
        }
      }
    
      if (!privateKey) {
        privateKey = (await askSecret('Enter private key (hidden): ')).trim();
      }
    
      
      if (!privateKey) {
        console.error('❌ Private key is required');
        process.exit(1);
      }
    
      if (!privateKey.startsWith('0x')) {
        privateKey = '0x' + privateKey;
      }
    
      if (privateKey.length !== 66) {
        console.error('❌ Invalid private key length');
        process.exit(1);
      }
    
      
      let derivedWallet;
      try {
        derivedWallet = WebChainSDK.Wallet.fromPrivateKey(privateKey);
      } catch (err) {
        console.error('❌ Invalid private key');
        process.exit(1);
      }
    
      if (derivedWallet.address.toLowerCase() !== argv.from.toLowerCase()) {
        console.error('❌ Private key does NOT match sender address');
        console.error('Derived address:', derivedWallet.address);
        console.error('Expected address:', argv.from);
        process.exit(1);
      }
    
      
      console.log('\n=== ETK Transfer ===');
      console.log('From:', argv.from);
      console.log('To:', argv.to);
      console.log('Amount:', amount, 'ETK');
      console.log('RPC:', argv.rpc);
    
      try {
        console.log('\n🔐 Creating transaction...');
        const tx = await sdk.createETKTransfer(
          privateKey,
          argv.to,
          amount,
          { nonce: argv.nonce }
        );
    
        console.log('✅ Transaction created');
        console.log('Hash:', tx.hash);
        console.log('Dry run complete. No request was submitted.');
      } catch (err) {
        console.error('❌ Transfer failed:', err.message);
        process.exit(1);
      }
    }
  )

  
  .command(
    'etk-balance <address>',
    'Check ETK balance',
    yargs => {
      return yargs
        .positional('address', { describe: 'Wallet address', type: 'string' })
        .option('rpc', {
          alias: 'r',
          describe: 'RPC URL',
          default: DEFAULT_RPC
        })
        .option('pending', {
          alias: 'p',
          describe: 'Include pending',
          type: 'boolean',
          default: false
        });
    },
    async argv => {
      const sdk = new WebChainSDK({ rpcUrl: argv.rpc });

      if (!WebChainSDK.utils.isValidAddress(argv.address)) {
        console.error('❌ Invalid WebChain address');
        return;
      }

      const balance = await sdk.getETKBalance(argv.address, argv.pending);
      console.log('ETK Balance:', balance, 'ETK');
      console.log('Address:', argv.address);
    }
  )
   
  
  .command(
    'validators',
    'List active validators',
    yargs => {
      return yargs.option('rpc', {
        alias: 'r',
        describe: 'RPC URL',
        default: DEFAULT_RPC
      });
    },
    async argv => {
      const sdk = new WebChainSDK({ rpcUrl: argv.rpc });

      console.log('Fetching validators...');

      try {
        const validators = await sdk.getETKValidators();

        console.log(`Found ${validators.length} validators\n`);

        validators.forEach((v, i) => {
          console.log(`${i + 1}. ${v.address}`);
          console.log(`   On-chain: ${v.onchainBalance ?? 0} ETK`);
          console.log(`   Off-chain: ${v.offchainBalance ?? 0} ETK`);
          console.log(
            `   Type: ${v.isSuperValidator ? 'Super Validator' : 'Validator'}`
          );
          console.log('');
        });
      } catch (err) {
        console.error('❌ Failed to fetch validators:', err.message);
      }
    }
  )

  
  .command(
    'chain',
    'Get chain info',
    yargs => {
      return yargs.option('rpc', {
        alias: 'r',
        describe: 'RPC URL',
        default: DEFAULT_RPC
      });
    },
    async argv => {
      const sdk = new WebChainSDK({ rpcUrl: argv.rpc });

      const [chainId, block, validators] = await Promise.all([
        sdk.getETKChainId(),
        sdk.getBlockNumber(),
        sdk.getETKValidators()
      ]);

      console.log('\n=== WebChain Network ===');
      console.log('RPC URL:', argv.rpc);
      console.log('Chain ID:', chainId);
      console.log('Block Height:', block);
      console.log('Validators:', validators.length);
    }
  )

  .command(
    'supply',
    'Get ETK supply',
    yargs => {
      return yargs.option('rpc', {
        alias: 'r',
        describe: 'RPC URL',
        default: DEFAULT_RPC
      });
    },
    async argv => {
      const sdk = new WebChainSDK({ rpcUrl: argv.rpc });
      const supply = await sdk.getETKSupply();

      console.log('\n=== ETK Supply ===');
      console.log('RPC URL:', argv.rpc);
      console.log('ETK Supply:', supply);
    }
  )

  .command('version', 'Show version', () => {
    console.log(`WebChain CLI v${pkg.version}`);
  })
  
  
  .command(
    'tx <hash>',
    'Get transaction details',
    yargs => {
      return yargs
        .positional('hash', {
          describe: 'Transaction hash (0x...)',
          type: 'string'
        })
        .option('rpc', {
          alias: 'r',
          describe: 'RPC URL',
          default: DEFAULT_RPC
        })
        .option('json', {
          describe: 'Output raw JSON',
          type: 'boolean',
          default: false
        });
    },
    async argv => {
      const sdk = new WebChainSDK({ rpcUrl: argv.rpc });

      if (!/^0x[0-9a-f]{64}$/i.test(argv.hash)) {
        console.error('❌ Invalid transaction hash');
        process.exitCode = 1;
        return;
      }

      try {
        const tx = await sdk.getTransactionByHash(argv.hash);
        const receipt = await sdk.getTransactionReceipt(argv.hash);

        if (!tx) {
          console.error('❌ Transaction not found');
          process.exitCode = 1;
          return;
        }

        if (argv.json) {
          console.log(JSON.stringify({ tx, receipt }, null, 2));
          return;
        }

        console.log('\n=== Transaction ===');
        console.log('Hash:', tx.hash);
        console.log('From:', tx.from);
        console.log('To:', tx.to || 'Contract Creation');
        console.log('Value:', WebChainSDK.utils.fromWei(tx.value), 'ETK');
        console.log('Nonce:', tx.nonce);
        console.log('Gas Used:', receipt?.gasUsed ?? (receipt ? 'Unknown' : 'Pending'));
        console.log('Block:', tx.blockNumber ?? 'Pending');
        const status = !receipt ? 'Pending'
          : [true, 1, '1', '0x1'].includes(receipt.status) ? 'Success'
          : [false, 0, '0', '0x0'].includes(receipt.status) ? 'Failed'
          : 'Unknown';
        console.log('Status:', status);
        console.log(
          'Explorer:',
          `https://e-talk.xyz/webchain/?tx=${tx.hash.replace('0x', '')}`
        );
      } catch (err) {
        console.error('❌ Error:', err.message);
        process.exitCode = 1;
      }
    }
  )

  
  .command(
    'block <id>',
    'Get block details',
    yargs => {
      return yargs
        .positional('id', {
          describe: 'Decimal or hex block height, block tag, or 32-byte block hash',
          type: 'string'
        })
        .option('rpc', {
          alias: 'r',
          describe: 'RPC URL',
          default: DEFAULT_RPC
        })
        .option('json', {
          describe: 'Output raw JSON',
          type: 'boolean',
          default: false
        });
    },
    async argv => {
      const sdk = new WebChainSDK({ rpcUrl: argv.rpc });
      const isHash = /^0x[0-9a-f]{64}$/i.test(argv.id);

      try {
        const block = isHash
          ? await sdk.getBlockByHash(argv.id)
          : await sdk.getBlockByNumber(argv.id);

        if (!block) {
          console.error('❌ Block not found');
          process.exitCode = 1;
          return;
        }

       
       if (argv.json) {
         console.log(JSON.stringify(block, null, 2));
         return;
        }

        const blockNumber =
          typeof block.number === 'string'
            ? parseInt(block.number, 16)
            : block.number;

        
        console.log('\n=== Block ===');
        console.log('Number:', blockNumber);
        console.log('Hash:', block.hash);
        console.log('Parent:', block.parentHash);
        console.log(
          'Timestamp:',
          new Date(parseInt(block.timestamp, 16) * 1000).toISOString()
        );
        console.log(
          'Transactions:',
          Array.isArray(block.transactions)
            ? block.transactions.length
            : 0
        );
        console.log('Gas Used:', '0 ETK (gas-free)');
        console.log('Validator:', 'WebChain Validators');
        console.log(
          'Explorer:',
          'https://e-talk.xyz/webchain/?tab=chain'
        );
      } catch (err) {
        console.error('❌ Error:', err.message);
        process.exitCode = 1;
      }
    }
  )

  .help()
  .alias('h', 'help')
  .demandCommand(1)
  .parse();