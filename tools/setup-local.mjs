import { createHash, randomBytes } from 'node:crypto';

const setup = randomBytes(32).toString('hex');
const backup = randomBytes(16).toString('hex');
const hash = value => createHash('sha256').update(value).digest('hex');
process.env.OWNER_SETUP_HASH = hash(setup);
process.env.OWNER_SETUP_UNTIL = String(Date.now() + 30 * 60_000);
process.env.OWNER_BACKUP_HASH = hash(backup);
await import('../preview.mjs');
console.log('First local owner only. Existing accounts keep their passwords.');
console.log('Private link for operator@localhost.invalid (30 minutes)\nhttp://127.0.0.1:4189/team?owner=1#setup=' + setup);
console.log('Keep this one-time recovery code private (valid for 90 days after setup)\n' + backup);
