// npm run check:launch [-- <file>]: are the settings for the live build filled in? (.env.production)
// The build does not fail on a missing one, it quietly uses the local development value instead.
import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

const file = process.argv[2] ?? '.env.production';
if (!existsSync(file)) {
  console.error(`${file} does not exist. Copy .env.production.example to it first.`);
  process.exit(1);
}
const env = parseEnv(readFileSync(file, 'utf8'));
const value = (key) => env[key]?.trim() ?? '';
const liveUrl = (key) => /^https:\/\/(?!localhost|127\.)[^/]+$/.test(value(key));

const problems = [];
if (!liveUrl('NEXT_PUBLIC_API_URL')) problems.push('NEXT_PUBLIC_API_URL: the live address of the API, with https:// and without a slash at the end');
if (!liveUrl('NEXT_PUBLIC_SITE_URL')) problems.push('NEXT_PUBLIC_SITE_URL: the live address of the website, with https:// and without a slash at the end');
if (value('NEXT_PUBLIC_APP_ENV') !== 'production') problems.push('NEXT_PUBLIC_APP_ENV: must be "production", otherwise search engines are turned away');
if (!['{z}', '{x}', '{y}'].every((part) => value('NEXT_PUBLIC_MAP_TILE_URL').includes(part)))
  problems.push('NEXT_PUBLIC_MAP_TILE_URL: the tile address of your map provider, with {z}, {x} and {y}');
if (!value('NEXT_PUBLIC_SUPPORT_EMAIL').includes('@')) problems.push('NEXT_PUBLIC_SUPPORT_EMAIL: a mailbox somebody reads');
if (value('NEXT_PUBLIC_COMPANY_INFO').split('|').length < 4) problems.push('NEXT_PUBLIC_COMPANY_INFO: company name|CVR number|address|email');
if (value('NEXT_PUBLIC_LEGAL_APPROVED') !== 'true')
  problems.push('NEXT_PUBLIC_LEGAL_APPROVED: "true" once the legal pages are approved; until then they show a draft notice');

if (problems.length) {
  console.error(`Review these settings in ${file}:\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
console.log('Website settings are filled in.');
