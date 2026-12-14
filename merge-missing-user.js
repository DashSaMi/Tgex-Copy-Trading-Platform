import { DatabaseSync } from 'node:sqlite';

const live = new DatabaseSync('data/tgex.sqlite');
const repairRo = new DatabaseSync('data/tgex.repair-backup.sqlite', { readonly: true });

const user = repairRo.prepare('SELECT * FROM users WHERE id = ?').get('DX-239296');
if (!user) {
  console.log('User DX-239296 not found in repair backup');
  process.exit(1);
}

const existing = live.prepare('SELECT id FROM users WHERE id = ? OR lower(email) = lower(?)').get(user.id, user.email);
if (existing) {
  console.log('User already exists in live DB:', existing.id);
  process.exit(0);
}

const cols = Object.keys(user);
const placeholders = cols.map(() => '?').join(', ');
const insert = live.prepare(`INSERT INTO users (${cols.join(', ')}) VALUES (${placeholders})`);
insert.run(...cols.map(c => user[c]));
console.log('Merged DX-239296 into live DB:', user.email, user.account_status);
console.log('Live users now:', live.prepare('SELECT COUNT(*) AS c FROM users').get().c);

// Also merge any rows only in repair not in live
const liveIds = new Set(live.prepare('SELECT id FROM users').all().map(r => r.id));
const repairUsers = repairRo.prepare('SELECT * FROM users').all();
let added = 0;
for (const u of repairUsers) {
  if (!liveIds.has(u.id)) {
    const cols2 = Object.keys(u);
    const ph = cols2.map(() => '?').join(', ');
    live.prepare(`INSERT INTO users (${cols2.join(', ')}) VALUES (${ph})`).run(...cols2.map(c => u[c]));
    added++;
  }
}
console.log('Total rows added from repair backup:', added);
live.close();
repairRo.close();
