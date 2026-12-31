import {readFileSync, writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';

// Generate the untracked configuration only in a clean release checkout.
const sha = process.env.GITHUB_SHA ?? '';
const id = process.env.HAMMONY_D1_ID ?? '';
assert.match(sha, /^[a-f0-9]{40}$/);
if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)) {
  throw new Error('Production requires the existing HAMMONY_D1_ID secret.');
}
const config = JSON.parse(readFileSync('wrangler.jsonc', 'utf8'));
assert.equal(config.name, 'hammony');
assert.equal(config.assets.directory, './.local/cloud-assets');
assert.equal(config.d1_databases.length, 1);
const db = config.d1_databases[0];
assert.equal(db.binding, 'DB');
assert.equal(db.database_name, 'hammony');
Object.assign(db, {database_id:id, jurisdiction:'eu'});
writeFileSync('wrangler.live.jsonc', JSON.stringify(config, null, 2), {flag:'wx', mode:0o600});
writeFileSync(config.assets.directory + '/release.txt', sha + '\n');
