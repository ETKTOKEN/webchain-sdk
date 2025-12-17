#!/usr/bin/env node

const yargs = require('yargs/yargs');
const { hideBin } = require('yargs/helpers');
const readline = require('readline');
const fs = require('fs');
const path = require('path');

const WebChainSDK = require('../src/index');
const pkg = require('../package.json');

const DEFAULT_RPC =
  process.env.WEBCHAIN_RPC || 'https://rpc.webchain.e-talk.xyz';

const cli = yargs(hideBin(process.argv));

/**
 * Helper to ask for input (⚠️ input is visible)
 */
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

cli
  .scriptName('webchain')
  .usage('$0 <command> [options]')

  /* =========================
     WALLET COMMANDS
  ========================== */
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
          }),
        async argv => {
          console.log('🔐 Generating wallet...\n');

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
        {},
        async argv => {
          try {
            const wallet = WebChainSDK.Wallet.fromPrivateKey(argv.privateKey);
            console.log('✅ Wallet imported');
            console.log('Address:', wallet.address);
          } catch (err) {
            console.error('❌ Error:', err.message);
          }
        }
      )
      .demandCommand(1);
  })

  /* =========================
     ETK TRANSFER
  ========================== */
  .command(
    'transfer <from> <to> <amount>',
    'Transfer ETK tokens',
    yargs => {
      return yargs
        .positional('from', { describe: 'Sender address', type: 'string' })
        .positional('to', { describe: 'Recipient address', type: 'string' })
        .positional('amount', { describe: 'Amount of ETK', type: 'string' })
        .option('private-key', {
          alias: 'k',
          describe: 'Sender private key',
          type: 'string'
        })
        .option('private-key-file', {
          describe: 'File containing private key',
          type: 'string'
        })
        .option('user-id', {
          alias: 'u',
          describe: 'User ID for OTP verification',
          type: 'number',
          demandOption: true
        })
        .option('otp', {
          alias: 'o',
          describe: 'OTP code (if already received)',
          type: 'string'
        })
        .option('rpc', {
          alias: 'r',
          describe: 'RPC URL',
          default: DEFAULT_RPC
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
      const sdk = new WebChainSDK({ rpcUrl: argv.rpc });
    
      // Validate addresses
      if (
        !WebChainSDK.utils.isValidAddress(argv.from) ||
        !WebChainSDK.utils.isValidAddress(argv.to)
      ) {
        console.error('❌ Invalid WebChain EVM address format (0x...)');
        process.exit(1);
      }
    
      // Validate amount
      const amount = parseFloat(argv.amount);
      if (isNaN(amount) || amount <= 0) {
        console.error('❌ Invalid ETK amount');
        process.exit(1);
      }
    
      /* =========================
         PRIVATE KEY HANDLING
      ========================= */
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
        console.log('⚠️ Private key input is visible');
        privateKey = (await askQuestion('Enter private key: ')).trim();
      }
    
      // Normalize private key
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
    
      /* =========================
         VERIFY PRIVATE KEY MATCHES FROM
      ========================= */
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
    
      /* =========================
         TRANSFER INFO
      ========================= */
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
    
        if (argv.dryRun) {
          console.log('\n🧪 Dry run complete');
          console.log(tx.raw.substring(0, 100) + '...');
          return;
        }
    
        if (!argv.otp) {
          console.log('\n📱 Requesting OTP...');
          
          try {
            const validation = await sdk.validateWallet(argv.userId, argv.from);
            
            if (validation.valid) {
              console.log('✅ Wallet validation successful');
              console.log(`Wallet ${argv.from} belongs to user ${argv.userId}`);
            } else {
              console.error('❌ Wallet validation failed');
              
              // Smart error messages 
              if (validation.error === 'User not found') {
                console.error(`Error: User ID ${argv.userId} does not exist`);
              } else if (validation.error === 'User has no wallet registered') {
                console.error(`Error: User ${argv.userId} has no wallet registered`);
              } else if (validation.error === 'Invalid wallet address format') {
                console.error(`Error: Invalid wallet address format: ${argv.from}`);
              } else if (validation.error) {
                console.error(`Error: ${validation.error}`);
              } else if (validation.expected_wallet) {
                console.error(`Expected: ${validation.expected_wallet}`);
                console.error(`Got: ${validation.provided_wallet || argv.from}`);
              } else {
                console.error(`Wallet ${argv.from} does not belong to user ${argv.userId}`);
              }
              
              process.exit(1);
            }
            
          } catch (error) {
            console.error('❌ Wallet validation error:', error.message);
            process.exit(1);
          }
          
          // Then request OTP 
          const res = await sdk.sendETKTransactionWithOTP(tx.raw, argv.userId, null, privateKey);
          
          if (res === 'pending_otp') {
            argv.otp = (await askQuestion('Enter OTP: ')).trim();
          } else {
            console.log('✅ Transaction sent');
            console.log(
              'Explorer:',
              `https://e-talk.xyz/webchain/?tx=${res.replace('0x', '')}`
            );
            return;
          }
        }
    
        console.log('\n📤 Submitting transaction...');
        
        const txHash = await sdk.sendETKTransactionWithOTP(
          tx.raw,
          argv.userId,
          argv.otp,
          privateKey
        );
    
        console.log('✅ Transaction submitted');
        console.log(
          'Explorer:',
          `https://e-talk.xyz/webchain/?tx=${txHash.replace('0x', '')}`
        );
      } catch (err) {
        console.error('❌ Transfer failed:', err.message);
        process.exit(1);
      }
    }
  )

  /* =========================
     ETK BALANCE (ONLY)
  ========================== */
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
   
  /* =========================
   VALIDATORS COMMANDS
  ========================= */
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

  /* =========================
     META COMMANDS
  ========================= */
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
  
  /* =========================
   TRANSACTION DETAILS
  ========================= */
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

      if (!argv.hash.startsWith('0x')) {
        console.error('❌ Invalid transaction hash');
        return;
      }

      try {
        const tx = await sdk.getTransaction(argv.hash);
        const receipt = await sdk.getTransactionReceipt(argv.hash);

        if (!tx) {
          console.error('❌ Transaction not found');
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
        console.log('Gas Used:', receipt?.gasUsed || 'Pending');
        console.log('Block:', tx.blockNumber ?? 'Pending');
        console.log('Status:', receipt ? (receipt.status ? 'Success' : 'Failed') : 'Pending');
        console.log(
          'Explorer:',
          `https://e-talk.xyz/webchain/?tx=${tx.hash.replace('0x', '')}`
        );
      } catch (err) {
        console.error('❌ Error:', err.message);
      }
    }
  )

  /* =========================
   BLOCK DETAILS
  ========================= */
  .command(
    'block <id>',
    'Get block details',
    yargs => {
      return yargs
        .positional('id', {
          describe: 'Block number or block hash',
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
      const isHash = argv.id.startsWith('0x');

      try {
        const block = isHash
          ? await sdk.getBlockByHash(argv.id)
          : await sdk.getBlockByNumber(argv.id);

        if (!block) {
          console.error('❌ Block not found');
          return;
        }

       // Raw JSON output
       if (argv.json) {
         console.log(JSON.stringify(block, null, 2));
         return;
        }

        const blockNumber =
          typeof block.number === 'string'
            ? parseInt(block.number, 16)
            : block.number;

        /* =========================
           OUTPUT
        ========================= */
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
      }
    }
  )

  .help()
  .alias('h', 'help')
  .demandCommand(1)
  .parse();