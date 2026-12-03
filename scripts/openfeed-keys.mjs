// Creates the three secret values Kinexus needs for OpenFeed bank feeds and saves each one
// to its own text file in ./openfeed-keys (git-ignored), ready to copy into Vercel.
// Run with:  pnpm openfeed:keys
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = join(process.cwd(), 'openfeed-keys');
if (existsSync(join(dir, 'OPENFEED_APP_PRIVATE_KEY.txt'))) {
  console.log('\nKeys already exist in the "openfeed-keys" folder — not overwriting them.');
  console.log('If you really want new ones, delete that folder first and run this again.\n');
  process.exit(0);
}
mkdirSync(dir, { recursive: true });

function privatePem() {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  // One line with \n so it pastes cleanly into Vercel.
  return privateKey.export({ type: 'pkcs8', format: 'pem' }).toString().trim().replace(/\r?\n/g, '\\n');
}

const files = {
  'OPENFEED_APP_PRIVATE_KEY.txt': privatePem(),
  'OPENFEED_DPOP_PRIVATE_KEY.txt': privatePem(),
  'OPENFEED_TOKEN_KEY.txt': randomBytes(32).toString('base64'),
};
for (const [name, value] of Object.entries(files)) writeFileSync(join(dir, name), value, 'utf8');
writeFileSync(
  join(dir, 'README.txt'),
  'Each .txt file here is one secret setting for Vercel.\n' +
    'The file name (without .txt) is the setting NAME. The file contents are the VALUE.\n' +
    'Never share these files, email them, or upload them anywhere except Vercel settings.\n' +
    'Keep a backup in your password manager. If you lose them, run the key maker again and redo the setup.\n',
  'utf8',
);

console.log('\nDone! Your keys are in the "openfeed-keys" folder:');
for (const name of Object.keys(files)) console.log(`  - ${name}`);
console.log('\nNext: follow step 2 in docs/openfeed-bank-feed.md\n');
