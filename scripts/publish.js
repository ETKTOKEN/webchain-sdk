#!/usr/bin/env node

const { execSync } = require('child_process');
const { readFileSync, writeFileSync, existsSync } = require('fs');
const { resolve } = require('path');
const readline = require('readline');
const chalk = require('chalk');

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

console.log(chalk.blue.bold('🚀 WebChain SDK Publishing Tool\n'));

// Check if we're in the right directory
const packagePath = resolve(__dirname, '../package.json');
if (!existsSync(packagePath)) {
  console.error(chalk.red('❌ Error: package.json not found!'));
  console.error(chalk.yellow('Make sure you are in the webchain-sdk directory.'));
  process.exit(1);
}

const packageJson = JSON.parse(readFileSync(packagePath, 'utf8'));
console.log(chalk.cyan(`📦 Package: ${packageJson.name}`));
console.log(chalk.cyan(`📋 Version: ${packageJson.version}\n`));

async function askQuestion(question) {
  return new Promise((resolve) => {
    rl.question(chalk.yellow(`❓ ${question} (y/N): `), (answer) => {
      resolve(answer.toLowerCase() === 'y' || answer.toLowerCase() === 'yes');
    });
  });
}

async function runCommand(command, description) {
  console.log(chalk.gray(`\n▶️  ${description}...`));
  try {
    execSync(command, { stdio: 'inherit', cwd: resolve(__dirname, '..') });
    console.log(chalk.green(`✅ ${description} completed`));
    return true;
  } catch (error) {
    console.error(chalk.red(`❌ ${description} failed`));
    return false;
  }
}

async function publish() {
  // Step 1: Check npm login status
  console.log(chalk.cyan('\n🔐 Checking npm login status...'));
  try {
    execSync('npm whoami', { stdio: 'pipe' });
    console.log(chalk.green('✅ Logged in to npm'));
  } catch (error) {
    console.error(chalk.red('❌ Not logged in to npm'));
    const shouldLogin = await askQuestion('Would you like to login to npm now?');
    if (shouldLogin) {
      await runCommand('npm login', 'npm login');
    } else {
      console.log(chalk.yellow('⚠️  You must be logged in to publish.'));
      rl.close();
      return;
    }
  }

  // Step 2: Run tests
  const runTests = await askQuestion('Run tests before publishing?');
  if (runTests) {
    const testsPassed = await runCommand('npm test', 'Running tests');
    if (!testsPassed) {
      console.error(chalk.red('❌ Tests failed. Aborting publish.'));
      rl.close();
      return;
    }
  }

  // Step 3: Build the package
  console.log(chalk.cyan('\n🔨 Building package...'));
  const buildSuccess = await runCommand('npm run build', 'Building package');
  if (!buildSuccess) {
    console.error(chalk.red('❌ Build failed. Aborting publish.'));
    rl.close();
    return;
  }

  // Step 4: Check if files exist
  console.log(chalk.cyan('\n📁 Verifying build files...'));
  const requiredFiles = [
    'src/index.js',
    'src/client.js',
    'src/wallet.js',
    'src/transactions.js',
    'src/contracts.js',
    'src/validators.js',
    'src/utils.js',
    'bin/webchain-cli.js'
  ];

  let allFilesExist = true;
  for (const file of requiredFiles) {
    const filePath = resolve(__dirname, '..', file);
    if (existsSync(filePath)) {
      console.log(chalk.green(`  ✅ ${file}`));
    } else {
      console.log(chalk.red(`  ❌ ${file} (missing)`));
      allFilesExist = false;
    }
  }

  if (!allFilesExist) {
    console.error(chalk.red('\n❌ Missing required files. Cannot publish.'));
    rl.close();
    return;
  }

  // Step 5: Dry run (optional)
  const dryRun = await askQuestion('Perform dry run first?');
  if (dryRun) {
    console.log(chalk.cyan('\n🧪 Performing dry run...'));
    const dryRunSuccess = await runCommand('npm publish --dry-run', 'Dry run');
    if (!dryRunSuccess) {
      console.error(chalk.red('❌ Dry run failed.'));
      rl.close();
      return;
    }
  }

  // Step 6: Confirm publishing
  console.log(chalk.yellow.bold(`\n⚠️  READY TO PUBLISH: ${packageJson.name}@${packageJson.version}`));
  console.log(chalk.yellow('This will make the package publicly available on npmjs.org\n'));
  
  const confirmPublish = await askQuestion('Are you sure you want to publish?');
  if (!confirmPublish) {
    console.log(chalk.yellow('Publishing cancelled.'));
    rl.close();
    return;
  }

  // Step 7: Publish
  console.log(chalk.cyan('\n🚀 Publishing to npm...'));
  const publishSuccess = await runCommand('npm publish --access public', 'Publishing to npm');
  
  if (publishSuccess) {
    console.log(chalk.green.bold(`\n🎉 SUCCESS! Published ${packageJson.name}@${packageJson.version}`));
    console.log(chalk.blue(`Package URL: https://www.npmjs.com/package/${packageJson.name}`));
    
    // Step 8: Update git tag (optional)
    const tagVersion = await askQuestion('Create git tag for this version?');
    if (tagVersion) {
      await runCommand(`git tag v${packageJson.version}`, 'Creating git tag');
      await runCommand(`git push origin v${packageJson.version}`, 'Pushing git tag');
    }
  } else {
    console.error(chalk.red('\n❌ Publishing failed.'));
  }

  rl.close();
}

// Handle script exit
process.on('SIGINT', () => {
  console.log(chalk.yellow('\n\n⚠️  Publishing cancelled by user.'));
  rl.close();
  process.exit(0);
});

// Start the publishing process
publish();