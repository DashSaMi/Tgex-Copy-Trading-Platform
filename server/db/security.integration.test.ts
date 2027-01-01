// ============================================================
// TGEX — Post-remediation HTTP security integration tests
// (S-1 unauthenticated endpoints, S-2 legacy plaintext credentials,
//  S-3 cross-actor idempotency replay, S-4 financial ownership).
//
// SAFETY: never touches data/tgex.sqlite — DB_FILE is redirected to a
// throw-away SQLite file in the OS temp directory before importing the layer.
// A backup is taken before any migration test mutates the staging DB.
// ============================================================
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import net from 'node:net';
import http from 'node:http';
import { spawn } from 'node:child_process';
import express from 'express';

const STAGING_DB = path.join(os.tmpdir(), `tgex-security-${process.pid}-${Date.now()}.sqlite`);
process.env.DB_FILE = STAGING_DB;
assert.notEqual(path.resolve(STAGING_DB), path.resolve(process.cwd(), 'data', 'tgex.sqlite'));
const BACKUP_DB = `${STAGING_DB}.backup`;

const databaseMod = await import('./database');
const { initDatabase, getDb, migrateLegacyCredentials } = databaseMod;
const repo = await import('./repository');
const { createDbRouter } = await import('./router');

await initDatabase();

function backupStagingDb(): void {
  fs.copyFileSync(STAGING_DB, BACKUP_DB);
  assert.ok(fs.existsSync(BACKUP_DB), 'backup before migration test must exist');
}

function reset(): void {
  const db = getDb();
  for (const t of [
    'users', 'commission_ledger', 'exchange_sync_log', 'documents', 'user_rank_overrides',
    'deleted_users', 'placement_history', 'placement_closure', 'placement_requests',
    'positioning_rules', 'commission_periods', 'auth_sessions', 'user_credentials'
  ]) {
    db.exec(`DELETE FROM ${t}`);
  }
  repo.setMatrixPolicy({ basis: 'placement', compression: false, rollUp: false, windowLevels: 20 });
  repo.setPlatformSetting('PLACEMENT_REASSIGN_ENABLED', '0');
}

let seq = 0;
function addActive(o: {
  id?: string;
  email?: string;
  sponsorId?: string;
  placementParentId?: string;
  rank?: string;
  profitUsdt?: number;
  activeCapitalUsdt?: number;
  role?: 'user' | 'admin';
}) {
  seq += 1;
  const id = o.id || `SEC-${seq}`;
  return repo.upsertUser(
    {
      id,
      email: o.email || `${id.toLowerCase()}@sec.test`,
      fullName: id,
      username: id,
      role: o.role || 'user',
      sponsorId: o.sponsorId || '',
      sponsorName: o.sponsorId || '',
      placementParentId: o.placementParentId || '',
      placementName: o.placementParentId || '',
      placementStatus: 'ACTIVE',
      placementOffset: 1,
      rank: o.rank || 'استارتر (Starter)',
      kycStatus: 'approved',
      accountStatus: 'active',
      accountMode: 'live',
      activeCapitalUsdt: o.activeCapitalUsdt ?? 100,
      profitUsdt: o.profitUsdt ?? 0
    },
    { trustedPlacementWrite: true }
  );
}

function addPending(id: string, sponsorId: string) {
  return repo.upsertUser({
    id,
    email: `${id.toLowerCase()}@sec.test`,
    fullName: id,
    username: id,
    sponsorId,
    sponsorName: sponsorId,
    rank: 'استارتر (Starter)',
    accountStatus: 'active',
    activeCapitalUsdt: 100
  });
}

function tokenFor(userId: string, token = `tok_${userId}`): string {
  repo.createAuthSession(token, null, userId, 60 * 60 * 1000);
  return token;
}

const ADMIN_TOKEN = 'admin-token';
const verifyAdmin = (req: any) =>
  req.headers.authorization === `Bearer ${ADMIN_TOKEN}` ? { sub: 'admin@tgex.test', role: 'super_admin' } : null;

const app = express();
app.use(express.json());
app.use('/api/db', createDbRouter({ verifyAdmin }));
const server = app.listen(0);
const port = (server.address() as any).port;
const base = `http://127.0.0.1:${port}/api/db`;

const headers = (token?: string) => ({
  'Content-Type': 'application/json',
  ...(token ? { Authorization: `Bearer ${token}` } : {})
});

async function call(method: string, route: string, body?: any, token?: string) {
  const res = await fetch(`${base}${route}`, {
    method,
    headers: headers(token),
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });
  const json: any = await res.json().catch(() => null);
  return { status: res.status, body: json };
}

after(() => {
  try { server.close(); } catch { /* ignore */ }
  for (const f of [STAGING_DB, `${STAGING_DB}-journal`, BACKUP_DB, `${BACKUP_DB}-journal`]) {
    try { fs.rmSync(f, { force: true }); } catch { /* ignore */ }
  }
});

// ============================================================
// 1. Unauthenticated reads are blocked; only /health is public.
// ============================================================
test('S-1 #1: unauthenticated requests cannot read snapshots, users, documents, ledgers or withdrawals', async () => {
  reset();
  addActive({ id: 'U1', profitUsdt: 1000 });
  repo.putDocument('admin_audit_logs', [{ secret: 'x' }]);
  repo.putDocument('user_credentials', { 'victim@sec.test': 'PlaintextPassword' });
  repo.setRankOverride('U1', 'rank_senior_leader');

  const health = await call('GET', '/health');
  assert.equal(health.status, 200);
  assert.equal(health.body.users, undefined, 'health must not leak user count');

  const readRoutes = [
    '/snapshot', '/users', '/users/U1', '/users/U1/network', '/commission-levels',
    '/ledger', '/withdrawals', '/documents', '/rank-overrides',
    '/placement/options', '/placement/pending', '/placement/history/U1',
    '/placement/rules', '/placement/policy', '/commissions/periods'
  ];
  for (const route of readRoutes) {
    const r = await call('GET', route);
    assert.equal(r.status, 401, `GET ${route} must require authentication`);
    assert.equal(r.body?.success, false);
  }
});

// ============================================================
// 2. Unauthenticated (and client) user creation cannot inject balances.
// ============================================================
test('S-1 #2 / S-4: unauthenticated users cannot create accounts with financial balances', async () => {
  reset();
  const noAuth = await call('POST', '/users', {
    id: 'EVIL-1', email: 'evil@sec.test', profitUsdt: 50000, activeCapitalUsdt: 99999, totalEarningsUsdt: 777
  });
  assert.equal(noAuth.status, 401);
  assert.equal(repo.getUserById('EVIL-1'), null);

  // Even an admin HTTP client cannot inject financial fields through the generic upsert.
  const adminCreate = await call('POST', '/users', {
    id: 'ADM-1', email: 'adm1@sec.test', sponsorId: 'TGEX-ROOT',
    profitUsdt: 50000, activeCapitalUsdt: 99999, totalEarningsUsdt: 777,
    rank: 'رهبر ارشد (Senior Leader)', placementStatus: 'ACTIVE'
  }, ADMIN_TOKEN);
  assert.equal(adminCreate.status, 200);
  const created = adminCreate.body.data;
  assert.equal(created.profitUsdt, 0, 'client-supplied profitUsdt must be ignored');
  assert.equal(created.activeCapitalUsdt, 0, 'client-supplied activeCapitalUsdt must be ignored');
  assert.equal(created.totalEarningsUsdt, 0, 'client-supplied totalEarningsUsdt must be ignored');
  assert.equal(created.placementStatus, 'PENDING_PLACEMENT', 'new users stay PENDING_PLACEMENT');
  assert.equal(created.placementParentId, '');
});

// ============================================================
// 3. Ordinary users cannot modify another user's financial info.
// ============================================================
test('S-4 #3: ordinary users cannot modify another user\'s financial information', async () => {
  reset();
  const u1 = addActive({ id: 'U1', email: 'u1@sec.test', profitUsdt: 1000, activeCapitalUsdt: 500 });
  const u2 = addActive({ id: 'U2', email: 'u2@sec.test', profitUsdt: 2000, activeCapitalUsdt: 600 });
  const u1Token = tokenFor(u1.id);

  assert.equal((await call('PUT', '/users', { users: [{ id: 'U2', profitUsdt: 999999 }] }, u1Token)).status, 401);
  assert.equal((await call('POST', '/users', { id: 'U3', email: 'u3@sec.test', profitUsdt: 999999 }, u1Token)).status, 401);
  assert.equal((await call('GET', '/users/U2', undefined, u1Token)).status, 401);
  assert.equal((await call('GET', '/users/U2/network', undefined, u1Token)).status, 401);
  assert.equal((await call('DELETE', '/users/U2', undefined, u1Token)).status, 401);

  // Scoped snapshot and ledger for a normal user reveal only their own private rows.
  const snap = await call('GET', '/snapshot', undefined, u1Token);
  assert.equal(snap.status, 200);
  assert.deepEqual(snap.body.users.map((u: any) => u.id), ['U1']);
  assert.equal(snap.body.rankOverrides && Object.keys(snap.body.rankOverrides).length, 0);
  const ledger = await call('GET', '/ledger?beneficiary=U2', undefined, u1Token);
  assert.equal(ledger.status, 200);
  assert.ok(ledger.body.data.every((r: any) => r.beneficiaryId === 'U1' || r.sourceUserId === 'U1'));

  // Direct clientWrite upsert for U1 cannot change U1's own financial fields either.
  repo.upsertUser({ id: u1.id, email: u1.email, profitUsdt: 777777, totalEarningsUsdt: 888888, rank: 'رهبر ارشد' }, { clientWrite: true });
  const afterU1 = repo.getUserById('U1')!;
  assert.equal(afterU1.profitUsdt, u1.profitUsdt);
  assert.equal(afterU1.totalEarningsUsdt, u1.totalEarningsUsdt);
  assert.equal(afterU1.rank, u1.rank);
  assert.equal(repo.getUserById('U2')!.profitUsdt, u2.profitUsdt);
});

// ============================================================
// 4. Ordinary users cannot access admin-only endpoints.
// ============================================================
test('S-1 #4: a valid user session is never treated as admin authorization', async () => {
  reset();
  const u1 = addActive({ id: 'U1', profitUsdt: 100 });
  const u1Token = tokenFor(u1.id);
  const adminRoutes: Array<[string, string, any?]> = [
    ['GET', '/users'],
    ['GET', '/users/U1'],
    ['GET', '/users/U1/network'],
    ['POST', '/users', { id: 'X', email: 'x@sec.test' }],
    ['PUT', '/users', { users: [] }],
    ['DELETE', '/users/U1'],
    ['POST', '/users/restore', { keys: ['U1'] }],
    ['POST', '/recalculate'],
    ['GET', '/rank-overrides'],
    ['PUT', '/rank-overrides', { key: 'u1', rankId: 'rank_leader' }],
    ['PUT', '/documents', { documents: { blog_posts: [] } }],
    ['PUT', '/withdrawals', { withdrawals: [] }],
    ['PUT', '/placement/rules', { rankId: 'rank_starter', maxPlacementDepth: 3 }],
    ['GET', '/placement/rules'],
    ['PUT', '/placement/policy', { basis: 'sponsor' }],
    ['POST', '/commissions/periods/2026-12/finalize', {}],
    ['POST', '/callex/apply', { email: 'u1@sec.test', total_deposits: 1, total_copytrade_profit: 1 }],
    ['POST', '/callex/test-seed', { email: 'u1@sec.test', depositUsdt: 1, profitUsdt: 1 }],
    ['POST', '/callex/resolve-pending', { email: 'u1@sec.test', action: 'dismiss' }]
  ];
  for (const [method, route, body] of adminRoutes) {
    const r = await call(method, route, body, u1Token);
    assert.equal(r.status, 401, `${method} ${route} must NOT be authorized by a user session`);
    assert.equal(r.body?.code, 'ADMIN_AUTH_REQUIRED', `${method} ${route} must report ADMIN_AUTH_REQUIRED`);
  }
  // A valid user session still works on its own scoped endpoints.
  assert.equal((await call('GET', '/placement/options', undefined, u1Token)).status, 200);
  assert.equal((await call('GET', '/commissions/periods', undefined, u1Token)).status, 200);
});

// ============================================================
// 5. Users cannot overwrite credentials or obtain another session.
// ============================================================
test('S-2 #5: credential documents are unreachable; users cannot hijack another session', async () => {
  reset();
  const victim = addActive({ id: 'VICTIM', email: 'victim@sec.test' });
  const attacker = addActive({ id: 'ATTACKER', email: 'attacker@sec.test' });
  repo.setUserCredential(victim.id, victim.email, 'RealSecretPass', 'user');
  const attackerToken = tokenFor(attacker.id);

  assert.equal(repo.verifyUserPassword('victim@sec.test', 'RealSecretPass')?.id, 'VICTIM');
  assert.equal(repo.verifyUserPassword('victim@sec.test', 'ForgedPass'), null);

  // Document APIs cannot read or write credential / session keys (for any role),
  // and ordinary users cannot write admin registries or audit logs.
  for (const key of ['user_credentials', 'auth_session', 'auth_session_cPROBEA']) {
    const r = await call('PUT', `/documents/${key}`, { value: { 'victim@sec.test': 'ForgedPass' } }, attackerToken);
    assert.equal(r.status, 403, `PUT /documents/${key} must be forbidden`);
    const adminPut = await call('PUT', `/documents/${key}`, { value: { 'victim@sec.test': 'ForgedPass' } }, ADMIN_TOKEN);
    assert.equal(adminPut.status, 403, `admin PUT /documents/${key} must be forbidden`);
  }
  assert.equal((await call('PUT', '/documents/admin_audit_logs', { value: [] }, attackerToken)).status, 403);
  const docs = await call('GET', '/documents', undefined, attackerToken);
  assert.equal(docs.status, 200, 'ordinary user sees only public documents');
  assert.equal(docs.body.data?.['user_credentials'], undefined);
  assert.equal(docs.body.data?.['admin_audit_logs'], undefined);
  const snap = await call('GET', '/snapshot', undefined, attackerToken);
  assert.equal(snap.body.documents?.['user_credentials'], undefined);
  assert.equal(snap.body.documents?.['admin_audit_logs'], undefined);
  assert.equal(Object.keys(snap.body.documents || {}).some(k => k.startsWith('auth_session')), false);

  // Bulk document PUT by admin also cannot reintroduce the legacy credential doc.
  await call('PUT', '/documents', { documents: { user_credentials: { 'victim@sec.test': 'ForgedPass' } } }, ADMIN_TOKEN);
  assert.equal(repo.verifyUserPassword('victim@sec.test', 'ForgedPass'), null);
  assert.equal(repo.getAllDocuments()['user_credentials'], undefined);
  assert.equal(repo.getUserCredential(victim.id)?.password_hash.includes('ForgedPass'), false);
});

// ============================================================
// 6. Legacy plaintext credentials cannot authenticate after migration.
// ============================================================
test('S-2 #6: legacy plaintext credentials migrate to scrypt once; plaintext doc is deleted', async () => {
  reset();
  backupStagingDb();
  const u1 = addActive({ id: 'U1', email: 'legacy1@sec.test' });
  const u2 = addActive({ id: 'U2', email: 'legacy2@sec.test' });
  const db = getDb();
  db.prepare('INSERT INTO documents (doc_key, doc_value) VALUES (?, ?)').run(
    'user_credentials',
    JSON.stringify({ 'legacy1@sec.test': 'SamanLegacy1', 'legacy2@sec.test': 'SamanLegacy2', 'orphan@sec.test': 'no-user' })
  );

  const first = migrateLegacyCredentials(db);
  assert.equal(first.migrated, 2);
  assert.equal(first.skipped, 1, 'orphan email must be skipped, not turned into an orphan credential');
  assert.equal(first.deleted, true);
  assert.equal(getDb().prepare("SELECT COUNT(*) AS c FROM documents WHERE doc_key = 'user_credentials'").get().c, 0);
  assert.equal(repo.getUserCredential('orphan@sec.test'), null);

  const c1 = repo.getUserCredential(u1.id)!;
  const c2 = repo.getUserCredential(u2.id)!;
  assert.match(c1.password_hash, /^[0-9a-f]{32}:[0-9a-f]{128}$/, 'stored as salt:scryptHex');
  assert.equal(c1.password_hash.includes('SamanLegacy1'), false, 'plaintext password never stored');
  assert.equal(c2.password_hash.includes('SamanLegacy2'), false);

  assert.equal(repo.verifyUserPassword('legacy1@sec.test', 'SamanLegacy1')?.id, 'U1', 'migrated user can still log in');
  assert.equal(repo.verifyUserPassword('legacy2@sec.test', 'SamanLegacy2')?.id, 'U2');
  assert.equal(repo.verifyUserPassword('legacy1@sec.test', 'ForgedPass'), null);

  // Re-adding a plaintext doc with a forged password cannot authenticate after migration.
  db.prepare('INSERT INTO documents (doc_key, doc_value) VALUES (?, ?)').run(
    'user_credentials', JSON.stringify({ 'legacy1@sec.test': 'ForgedPass' })
  );
  assert.equal(repo.verifyUserPassword('legacy1@sec.test', 'ForgedPass'), null, 'plaintext fallback removed');
  const second = migrateLegacyCredentials(db);
  assert.equal(second.migrated, 0, 'already-migrated scrypt credentials are never overwritten');
  assert.equal(repo.verifyUserPassword('legacy1@sec.test', 'ForgedPass'), null, 'forged legacy doc cannot hijack migrated account');
  assert.equal(repo.verifyUserPassword('legacy1@sec.test', 'SamanLegacy1')?.id, 'U1', 'original migrated password still works');
  assert.ok(fs.existsSync(BACKUP_DB), 'backup of staging DB exists before migration');
});

// ============================================================
// 7. Financial recalculation ignores client-supplied financial values.
// ============================================================
test('S-4 #7: recalculation uses only trusted server-side profit; finalized periods stay immutable', async () => {
  reset();
  const root = addActive({ id: 'ROOTX', rank: 'مدیر ارشد (Senior Manager)', profitUsdt: 0 });
  const child = addActive({
    id: 'CHILD', sponsorId: 'ROOTX', placementParentId: 'ROOTX', profitUsdt: 1000, activeCapitalUsdt: 100
  });
  // Admin tries to push a fabricated profit via the generic user upsert, then recalculates.
  await call('PUT', '/users', { users: [{ id: 'CHILD', email: 'child@sec.test', profitUsdt: 999999, totalEarningsUsdt: 888888 }] }, ADMIN_TOKEN);
  assert.equal(repo.getUserById('CHILD')!.profitUsdt, 1000, 'fabricated client profit ignored');

  const recalc = await call('POST', '/recalculate', undefined, ADMIN_TOKEN);
  assert.equal(recalc.status, 200);
  assert.equal(repo.getUserById('CHILD')!.profitUsdt, 1000);
  const ledger = await call('GET', '/ledger', undefined, ADMIN_TOKEN);
  assert.ok(ledger.body.data.some((r: any) => r.sourceUserId === 'CHILD' && r.baseProfitUsdt === 1000));
  assert.equal(ledger.body.data.every((r: any) => r.baseProfitUsdt !== 999999), true);
  assert.ok(repo.getUserById('ROOTX')!.totalEarningsUsdt > 0, 'trusted server profit generated commission');
  assert.ok(child.profitUsdt === 1000);
});

// ============================================================
// 8. Unauthorized Callex operations are rejected.
// ============================================================
test('S-4 #8: unauthorized Callex operations cannot inject profit', async () => {
  reset();
  const u1 = addActive({ id: 'U1', profitUsdt: 100 });
  const u1Token = tokenFor(u1.id);
  const callexRoutes: Array<[string, any]> = [
    ['/callex/apply', { email: 'u1@sec.test', total_deposits: 50000, total_copytrade_profit: 999999 }],
    ['/callex/test-seed', { email: 'u1@sec.test', depositUsdt: 50000, profitUsdt: 999999 }],
    ['/callex/resolve-pending', { email: 'u1@sec.test', action: 'dismiss' }]
  ];
  for (const [route, body] of callexRoutes) {
    assert.equal((await call('POST', route, body)).status, 401, `unauth POST ${route} rejected`);
    assert.equal((await call('POST', route, body, u1Token)).status, 401, `user POST ${route} rejected`);
  }
  assert.equal(repo.getUserById('U1')!.profitUsdt, 100, 'profit unchanged by unauthorized Callex calls');
  // Authorized admin Callex call still works.
  assert.equal((await call('POST', '/callex/test-seed', { email: 'u1@sec.test', depositUsdt: 10, profitUsdt: 25 }, ADMIN_TOKEN)).status, 200);
  assert.equal(repo.getUserById('U1')!.profitUsdt, 25);
});

// ============================================================
// 8b. Withdrawals are limited to commission / network-building earnings.
// ============================================================
test('S-4 #8b: withdrawals cannot touch Callex deposits or copy-trading profit', async () => {
  reset();
  const u = addActive({ id: 'WD1', email: 'wd1@sec.test', profitUsdt: 1000 });
  const token = tokenFor(u.id);
  getDb().prepare('DELETE FROM withdrawals WHERE user_id = ?').run(u.id);
  // Only $10 commission is withdrawable, despite $50k deposit + $50k copy profit.
  getDb().prepare(
    'UPDATE users SET total_earnings_usdt = ?, callex_deposits_usdt = ?, callex_copy_profit_usdt = ?, callex_total_balance_usdt = ? WHERE id = ?'
  ).run(10, 50000, 50000, 100000, u.id);

  const body = (id: string, amountUsdt: number) => ({
    id,
    userId: u.id,
    walletAddress: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
    amountUsdt,
    networkType: 'USDT (TRC20)'
  });

  const over = await call('POST', '/withdrawals', body('wreq_over', 100), token);
  assert.equal(over.status, 400, 'deposit/copy profit is not withdrawable');
  assert.equal(over.body?.code, 'INSUFFICIENT_WITHDRAWABLE_BALANCE');

  const first = await call('POST', '/withdrawals', body('wreq_1', 6), token);
  assert.equal(first.status, 200);
  assert.equal(first.body?.data?.amountUsdt, 6);

  const replay = await call('POST', '/withdrawals', body('wreq_1', 6), token);
  assert.equal(replay.status, 409, 'a member cannot overwrite an existing withdrawal by replaying its id');

  const second = await call('POST', '/withdrawals', body('wreq_2', 5), token);
  assert.equal(second.status, 400, 'pending withdrawal locks the remaining commission balance');

  const remaining = await call('POST', '/withdrawals', body('wreq_3', 4), token);
  assert.equal(remaining.status, 200);

  const exhausted = await call('POST', '/withdrawals', body('wreq_4', 1), token);
  assert.equal(exhausted.status, 400);

  getDb().prepare('DELETE FROM withdrawals WHERE user_id = ?').run(u.id);
});

// ============================================================
// 9. Cross-actor placement request replay is rejected.
// ============================================================
test('S-3 #9: placement requestId is bound to actor and target; same-actor retry still works', async () => {
  reset();
  const sponsor = addActive({ id: 'SP', rank: 'مشاور (Advisor)' });
  const other = addActive({ id: 'OTHER', rank: 'مشاور (Advisor)' });
  const p1 = addPending('P1', 'SP');
  const p2 = addPending('P2', 'SP');
  repo.upsertPositioningRule({ rankId: 'rank_advisor', maxPlacementDepth: 12 }, 'admin@tgex.test');
  const spToken = tokenFor(sponsor.id);
  const otherToken = tokenFor(other.id);

  const ok = await call('POST', '/placement/assign', {
    targetUserId: p1.id, level: 3, requestId: 'req-bound-1'
  }, spToken);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.placement.depth, 3);

  // Same actor + same target + same requestId → idempotent replay.
  const same = await call('POST', '/placement/assign', {
    targetUserId: p1.id, level: 9, requestId: 'req-bound-1'
  }, spToken);
  assert.equal(same.status, 200);
  assert.equal(same.body.idempotentReplay, true);
  assert.equal(same.body.placement.depth, 3);

  // Different actor with the same requestId → 403, no outcome leaked.
  const crossActor = await call('POST', '/placement/assign', {
    targetUserId: p1.id, level: 1, requestId: 'req-bound-1'
  }, otherToken);
  assert.equal(crossActor.status, 403);
  assert.equal(crossActor.body.code, 'REQUEST_ACTOR_MISMATCH');
  assert.equal(crossActor.body.placement, undefined);

  // Same actor but different target with the same requestId → 403.
  const crossTarget = await call('POST', '/placement/assign', {
    targetUserId: p2.id, level: 1, requestId: 'req-bound-1'
  }, spToken);
  assert.equal(crossTarget.status, 403);
  assert.equal(crossTarget.body.code, 'REQUEST_ACTOR_MISMATCH');
  assert.equal(repo.getUserById('P2')!.placementStatus, 'PENDING_PLACEMENT');
});

// ============================================================
// 10. Legitimate sponsor placement and admin operations still work.
// ============================================================
test('S-3 #10: legitimate sponsor placement, admin override, policy and finalization continue working', async () => {
  reset();
  const sponsor = addActive({ id: 'SP', rank: 'مشاور (Advisor)' });
  const p1 = addPending('P1', 'SP');
  const p2 = addPending('P2', 'SP');
  repo.upsertPositioningRule({ rankId: 'rank_advisor', maxPlacementDepth: 12 }, 'admin@tgex.test');
  const spToken = tokenFor(sponsor.id);

  const pending = await call('GET', '/placement/pending', undefined, spToken);
  assert.equal(pending.status, 200);
  assert.equal(pending.body.data.pending.length, 2);

  const assign = await call('POST', '/placement/assign', { targetUserId: 'P1', level: 4, requestId: 'legit-1' }, spToken);
  assert.equal(assign.status, 200);
  assert.equal(assign.body.placement.depth, 4);
  assert.equal(assign.body.data.placementStatus, 'ACTIVE');
  assert.equal(assign.body.data.sponsorId, 'SP');

  const override = await call('POST', '/placement/assign', {
    targetUserId: 'P2', level: 2, requestId: 'legit-admin-1', override: true
  }, ADMIN_TOKEN);
  assert.equal(override.status, 200);
  assert.equal(override.body.placement.depth, 2);

  const policy = await call('PUT', '/placement/policy', { basis: 'placement', reassignEnabled: false }, ADMIN_TOKEN);
  assert.equal(policy.status, 200);
  assert.equal(policy.body.data.policy.basis, 'placement');

  const currentPeriod = (await import('../../src/services/db/commissionEngine')).settlementPeriodKey();
  const finalize = await call('POST', `/commissions/periods/${currentPeriod}/finalize`, { note: 'audit' }, ADMIN_TOKEN);
  assert.equal(finalize.status, 200);
  assert.equal(finalize.body.data.status, 'finalized');
  const recalc = await call('POST', '/recalculate', undefined, ADMIN_TOKEN);
  assert.deepEqual(recalc.body.result, { periodKey: currentPeriod, skipped: true, reason: 'PERIOD_FINALIZED' });
});

// ============================================================
// 11. Real server.ts HTTP login after credential migration.
// ============================================================
function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const p = (srv.address() as any).port;
      srv.close(() => resolve(p));
    });
  });
}

test('S-2 #11: real /api/auth/session accepts migrated password, rejects forged password and secrets via /api/db/*', async () => {
  reset();
  const u1 = addActive({ id: 'REAL1', email: 'real1@sec.test', profitUsdt: 100 });
  getDb().prepare('INSERT INTO documents (doc_key, doc_value) VALUES (?, ?)').run(
    'user_credentials', JSON.stringify({ 'real1@sec.test': 'LegacyRealPass1' })
  );
  const migration = migrateLegacyCredentials(getDb());
  assert.equal(migration.migrated, 1);
  assert.equal(repo.getUserCredential(u1.id)?.password_hash.includes('LegacyRealPass1'), false);

  const livePort = await getFreePort();
  const child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    cwd: process.cwd(),
    env: { ...process.env, DB_FILE: STAGING_DB, PORT: String(livePort), ADMIN_SESSION_SECRET: 'test-secret' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let stderr = '';
  child.stderr?.on('data', (d: Buffer) => { stderr += d.toString(); });
  const liveBase = `http://127.0.0.1:${livePort}`;
  const waitUntilReady = async () => {
    for (let i = 0; i < 100; i++) {
      try {
        const r = await fetch(`${liveBase}/api/health`);
        if (r.ok) return;
      } catch { /* not listening yet */ }
      await new Promise(r => setTimeout(r, 100));
    }
    throw new Error(`server did not start: ${stderr.slice(-1000)}`);
  };

  try {
    await waitUntilReady();
    const unauth = await fetch(`${liveBase}/api/db/snapshot`);
    assert.equal(unauth.status, 401, 'real server blocks unauthenticated snapshot');
    const forged = await fetch(`${liveBase}/api/auth/session`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'real1@sec.test', password: 'ForgedPass' })
    });
    assert.equal(forged.status, 401, 'real server rejects forged password');
    const realLogin = await fetch(`${liveBase}/api/auth/session`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'real1@sec.test', password: 'LegacyRealPass1' })
    });
    assert.equal(realLogin.status, 200, 'real server accepts migrated password');
    const loginBody: any = await realLogin.json();
    assert.ok(loginBody.token?.startsWith('us_'));
    const snap = await fetch(`${liveBase}/api/db/snapshot`, { headers: { Authorization: `Bearer ${loginBody.token}` } });
    assert.equal(snap.status, 200);
    const snapBody: any = await snap.json();
    assert.deepEqual(snapBody.users.map((u: any) => u.id), ['REAL1']);
    assert.equal(snapBody.documents?.['user_credentials'], undefined);
  } finally {
    child.kill('SIGTERM');
    await new Promise(r => { child.once('exit', r); setTimeout(r, 2000); });
  }
});


// ============================================================
// 12. Admin session persistence across browser refresh (HttpOnly cookie)
// ============================================================
test('admin session persists via HttpOnly cookie across refresh, validates on restore, and revokes on logout', async () => {
  reset();
  const livePort = await getFreePort();
  const adminEmail = 'admin-session@sec.test';
  const adminPassword = 'AdminSessionPass1!';
  const child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      DB_FILE: STAGING_DB,
      PORT: String(livePort),
      ADMIN_SESSION_SECRET: 'test-admin-session-secret',
      ADMIN_EMAIL: adminEmail,
      ADMIN_PASSWORD: adminPassword
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let stderr = '';
  child.stderr?.on('data', (d: Buffer) => { stderr += d.toString(); });
  const liveBase = `http://127.0.0.1:${livePort}`;
  const waitUntilReady = async () => {
    for (let i = 0; i < 100; i++) {
      try {
        const r = await fetch(`${liveBase}/api/health`);
        if (r.ok) return;
      } catch { /* not listening yet */ }
      await new Promise(r => setTimeout(r, 100));
    }
    throw new Error(`server did not start: ${stderr.slice(-1000)}`);
  };

  try {
    await waitUntilReady();
    const login = await fetch(`${liveBase}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: adminEmail, password: adminPassword })
    });
    assert.equal(login.status, 200);
    const loginBody: any = await login.json();
    assert.equal(loginBody.success, true);
    assert.ok(loginBody.token);
    assert.equal(loginBody.admin.email, adminEmail);
    const setCookie = login.headers.get('set-cookie') || '';
    assert.match(setCookie, /tgex_admin_session=/);
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Strict/i);
    assert.match(setCookie, /Path=\//i);
    const cookiePair = setCookie.split(';')[0];
    assert.ok(cookiePair.startsWith('tgex_admin_session='));

    // Simulate a browser refresh: memory is gone, only the HttpOnly cookie remains.
    const restored = await fetch(`${liveBase}/api/admin/session`, {
      headers: { Cookie: cookiePair }
    });
    assert.equal(restored.status, 200);
    const restoredBody: any = await restored.json();
    assert.equal(restoredBody.success, true);
    assert.equal(restoredBody.token, loginBody.token);
    assert.equal(restoredBody.admin.email, adminEmail);
    assert.equal(restoredBody.admin.role, 'super_admin');

    // Cookie alone authenticates admin APIs too (no token in browser storage).
    const verified = await fetch(`${liveBase}/api/admin/verify`, { headers: { Cookie: cookiePair } });
    assert.equal(verified.status, 200);
    assert.equal((await verified.json()).valid, true);
    const snapshot = await fetch(`${liveBase}/api/db/snapshot`, { headers: { Cookie: cookiePair } });
    assert.equal(snapshot.status, 200);

    // No cookie / tampered cookie cannot restore a session.
    assert.equal((await fetch(`${liveBase}/api/admin/session`)).status, 401);
    assert.equal((await fetch(`${liveBase}/api/admin/session`, { headers: { Cookie: 'tgex_admin_session=forged.token' } })).status, 401);

    // Explicit logout revokes the token and clears the cookie.
    const logout = await fetch(`${liveBase}/api/admin/logout`, {
      method: 'POST',
      headers: { Cookie: cookiePair }
    });
    assert.equal(logout.status, 200);
    const clearCookie = logout.headers.get('set-cookie') || '';
    assert.match(clearCookie, /tgex_admin_session=;/);
    assert.equal((await fetch(`${liveBase}/api/admin/session`, { headers: { Cookie: cookiePair } })).status, 401);
    assert.equal((await fetch(`${liveBase}/api/admin/verify`, { headers: { Authorization: `Bearer ${loginBody.token}` } })).status, 401);
  } finally {
    child.kill('SIGTERM');
    await new Promise(r => { child.once('exit', r); setTimeout(r, 2000); });
  }
});

// ============================================================
// 13. Real /api/exchange/user-summary split: live visit vs admin weekly sync.
// ============================================================
test('exchange user-summary: live visits refresh deposits/balance only; weekly mode requires admin and updates profit', async () => {
  reset();
  const liveUser = addActive({ id: 'EXLIVE', email: 'live-route@sec.test', profitUsdt: 1100 });
  getDb().prepare(
    `UPDATE users SET callex_deposits_usdt = 500, callex_copy_profit_usdt = 1100,
      callex_cumulative_profit_usdt = 1100, callex_total_balance_usdt = 1600,
      callex_week_profit_usdt = 1100, profit_usdt = 1100,
      callex_prev_cumulative_usdt = 1100, callex_last_period_key = ?,
      callex_week_key = '2000-W01', callex_weekly_profit_usdt = 500,
      callex_weekly_total_profit_usdt = 1100, callex_synced_at = '2026-12-31T00:00:00.000Z'
     WHERE id = ?`
  ).run(new Date().toISOString().slice(0, 7), liveUser.id);

  const mockCallex = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      success: true,
      data: {
        email: 'live-route@sec.test',
        total_deposits: 750,
        total_copytrade_profit: 5000,
        total_balance: 5750
      }
    }));
  });
  await new Promise<void>((resolve) => mockCallex.listen(0, '127.0.0.1', () => resolve()));
  const mockPort = (mockCallex.address() as any).port;

  const livePort = await getFreePort();
  const adminEmail = 'exchange-admin@sec.test';
  const adminPassword = 'ExchangeAdminPass1!';
  const child = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      DB_FILE: STAGING_DB,
      PORT: String(livePort),
      ADMIN_SESSION_SECRET: 'test-exchange-secret',
      ADMIN_EMAIL: adminEmail,
      ADMIN_PASSWORD: adminPassword,
      EXCHANGE_API_KEY: 'test-callex-token',
      EXCHANGE_API_URL: `http://127.0.0.1:${mockPort}/summary`
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let stderr = '';
  child.stderr?.on('data', (d: Buffer) => { stderr += d.toString(); });
  const liveBase = `http://127.0.0.1:${livePort}`;
  const waitUntilReady = async () => {
    for (let i = 0; i < 100; i++) {
      try {
        const r = await fetch(`${liveBase}/api/health`);
        if (r.ok) return;
      } catch { /* not listening yet */ }
      await new Promise(r => setTimeout(r, 100));
    }
    throw new Error(`server did not start: ${stderr.slice(-1000)}`);
  };

  try {
    await waitUntilReady();

    // Member visit / dashboard live sync: no admin auth, deposit + balance only.
    const liveRes = await fetch(`${liveBase}/api/exchange/user-summary`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'live-route@sec.test' })
    });
    assert.equal(liveRes.status, 200);
    const liveBody: any = await liveRes.json();
    assert.equal(liveBody.mode, 'live');
    assert.equal(liveBody.registered, true);

    const adminLogin = await fetch(`${liveBase}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: adminEmail, password: adminPassword })
    });
    assert.equal(adminLogin.status, 200);
    const adminToken = (await adminLogin.json()).token;
    assert.ok(adminToken);

    const fetchStoredUser = async () => {
      const r = await fetch(`${liveBase}/api/db/users/${liveUser.id}`, {
        headers: { Authorization: `Bearer ${adminToken}` }
      });
      assert.equal(r.status, 200);
      return (await r.json()).data;
    };

    const afterLive = await fetchStoredUser();
    assert.equal(afterLive.callexDepositsUsdt, 750, 'live sync updates deposits');
    assert.equal(afterLive.callexTotalBalanceUsdt, 5750, 'live sync updates account balance');
    assert.equal(afterLive.callexCopyProfitUsdt, 1100, 'live sync preserves copy-trading profit');
    assert.equal(afterLive.callexWeeklyProfitUsdt, 500, 'live sync preserves current-week profit');
    assert.equal(afterLive.callexWeeklyTotalProfitUsdt, 1100, 'live sync preserves cumulative weekly profit');
    assert.equal(afterLive.callexWeekProfitUsdt, 1100, 'live sync preserves monthly commission basis');

    // Weekly profit mode is rejected without an admin token.
    const unauthWeekly = await fetch(`${liveBase}/api/exchange/user-summary`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'live-route@sec.test', mode: 'weekly' })
    });
    assert.equal(unauthWeekly.status, 401);

    // Admin weekly sync updates copy-trading profit, current-week and cumulative weekly profit.
    const weeklyRes = await fetch(`${liveBase}/api/exchange/user-summary`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ email: 'live-route@sec.test', mode: 'weekly' })
    });
    assert.equal(weeklyRes.status, 200);
    const weeklyBody: any = await weeklyRes.json();
    assert.equal(weeklyBody.mode, 'weekly');

    const afterWeekly = await fetchStoredUser();
    assert.equal(afterWeekly.callexCopyProfitUsdt, 5000);
    assert.equal(afterWeekly.callexWeeklyProfitUsdt, 3900, '5000 − 1100 = 3900 current week');
    assert.equal(afterWeekly.callexWeeklyTotalProfitUsdt, 5000, '1100 + 3900 = 5000 cumulative weekly');
    assert.equal(afterWeekly.callexWeekProfitUsdt, 5000, 'monthly period accumulation updated');
  } finally {
    child.kill('SIGTERM');
    await new Promise(r => { child.once('exit', r); setTimeout(r, 2000); });
    await new Promise<void>((resolve) => mockCallex.close(() => resolve()));
  }
});
