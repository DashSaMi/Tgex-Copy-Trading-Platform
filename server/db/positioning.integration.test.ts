// ============================================================
// TGEX — Positioning system integration tests (SQLite + HTTP router).
//
// SAFETY: never touches data/tgex.sqlite — DB_FILE is redirected to a
// throw-away SQLite file in the OS temp directory before importing the layer.
// ============================================================
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import express from 'express';

const STAGING_DB = path.join(os.tmpdir(), `tgex-positioning-${process.pid}-${Date.now()}.sqlite`);
process.env.DB_FILE = STAGING_DB;
assert.notEqual(path.resolve(STAGING_DB), path.resolve(process.cwd(), 'data', 'tgex.sqlite'));

const databaseMod = await import('./database');
const { initDatabase, getDb, backfillPlacementData } = databaseMod;
const repo = await import('./repository');
const engine = await import('../../src/services/db/commissionEngine');
const { createDbRouter } = await import('./router');

await initDatabase();

function reset(): void {
  const db = getDb();
  for (const t of [
    'users',
    'commission_ledger',
    'exchange_sync_log',
    'documents',
    'user_rank_overrides',
    'deleted_users',
    'placement_history',
    'placement_closure',
    'placement_requests',
    'positioning_rules',
    'commission_periods',
    'auth_sessions',
    'user_credentials'
  ]) {
    db.exec(`DELETE FROM ${t}`);
  }
  repo.setMatrixPolicy({ basis: 'placement', compression: false, rollUp: false, windowLevels: 20 });
  repo.setPlatformSetting('PLACEMENT_REASSIGN_ENABLED', '0');
}

let seq = 0;
/** Trusted fixture writer: creates an already-ACTIVE placed member directly. */
function addActive(o: {
  id?: string;
  email?: string;
  sponsorId?: string;
  placementParentId?: string;
  placementOffset?: number;
  rank?: string;
  profitUsdt?: number;
  volumeUsdt?: number;
  activeCapitalUsdt?: number;
}) {
  seq += 1;
  const id = o.id || `TST-${seq}`;
  return repo.upsertUser(
    {
      id,
      email: o.email || `${id.toLowerCase()}@pos.test`,
      fullName: id,
      username: id,
      sponsorId: o.sponsorId || '',
      sponsorName: o.sponsorId || '',
      placementParentId: o.placementParentId || '',
      placementName: o.placementParentId || '',
      placementStatus: 'ACTIVE',
      placementOffset: o.placementOffset ?? 1,
      rank: o.rank || 'استارتر (Starter)',
      kycStatus: 'approved',
      accountStatus: 'active',
      accountMode: 'live',
      activeCapitalUsdt: o.activeCapitalUsdt ?? 100,
      volumeUsdt: o.volumeUsdt ?? 0,
      profitUsdt: o.profitUsdt ?? 0
    },
    { trustedPlacementWrite: true }
  );
}

/** Simulates registration: a new member created through the normal (untrusted) upsert path. */
function registerPending(o: { id: string; sponsorId: string; profitUsdt?: number }) {
  return repo.upsertUser({
    id: o.id,
    email: `${o.id.toLowerCase()}@pos.test`,
    fullName: o.id,
    username: o.id,
    sponsorId: o.sponsorId,
    sponsorName: o.sponsorId,
    rank: 'استارتر (Starter)',
    accountStatus: 'active',
    activeCapitalUsdt: 100,
    profitUsdt: o.profitUsdt ?? 0,
    // A hostile client may try to inject placement fields — they must be ignored:
    placementParentId: o.sponsorId,
    placementStatus: 'ACTIVE',
    placementOffset: 7,
    placementDepth: 99
  } as any);
}

function tokenFor(userId: string, token = `tok_${userId}`): string {
  repo.createAuthSession(token, null, userId, 60 * 60 * 1000);
  return token;
}

after(() => {
  try { fs.rmSync(STAGING_DB, { force: true }); } catch { /* ignore */ }
  try { fs.rmSync(`${STAGING_DB}-journal`, { force: true }); } catch { /* ignore */ }
});

// ============================================================
// 1. Phase 1 — migration / backfill
// ============================================================
test('migration: backfillPlacementData fills derived depths + closure without touching relationships and is idempotent', () => {
  reset();
  const db = getDb();
  const now = new Date().toISOString();
  const insert = db.prepare(
    `INSERT INTO users (id, full_name, username, email, sponsor_id, placement_parent_id, placement_offset, placement_status, placement_depth, account_status)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVE', NULL, 'active')`
  );
  insert.run('M-A', 'A', 'ma', 'ma@m.test', 'TGEX-ROOT', 'TGEX-ROOT-01', 1);
  insert.run('M-B', 'B', 'mb', 'mb@m.test', 'M-A', 'M-A', 1);
  insert.run('M-C', 'C', 'mc', 'mc@m.test', 'M-A', 'M-B', 3);

  const first = backfillPlacementData(db);
  assert.equal(first.scanned, 3);
  assert.equal(first.depthsFilled, 3);
  assert.equal(first.anomalies.valid, true);
  const rows = db.prepare('SELECT id, placement_parent_id, placement_offset, placement_depth FROM users ORDER BY id').all() as any[];
  assert.deepEqual(rows.map(r => [r.id, r.placement_parent_id, r.placement_offset, r.placement_depth]), [
    ['M-A', 'TGEX-ROOT-01', 1, 0],
    ['M-B', 'M-A', 1, 1],
    ['M-C', 'M-B', 3, 4]
  ]);
  const closure = db.prepare('SELECT ancestor_id, descendant_id, depth FROM placement_closure WHERE descendant_id = ? ORDER BY depth').all('M-C') as any[];
  assert.deepEqual(closure.map(c => [c.ancestor_id, c.depth]), [['M-C', 0], ['M-B', 3], ['M-A', 4]]);

  // Second run is a no-op on depths (idempotent) and keeps relationships intact.
  const second = backfillPlacementData(db);
  assert.equal(second.depthsFilled, 0);
  const after2 = db.prepare('SELECT id, placement_parent_id, placement_depth FROM users ORDER BY id').all() as any[];
  assert.deepEqual(
    after2.map(r => [r.id, r.placement_parent_id, r.placement_depth]),
    rows.map(r => [r.id, r.placement_parent_id, r.placement_depth])
  );
});

// ============================================================
// 2. Phase 2 — protected fields & pending registration
// ============================================================
test('registration: new members enter PENDING_PLACEMENT and client-supplied placement fields are ignored', () => {
  reset();
  addActive({ id: 'S1', rank: 'مشاور (Advisor)' });
  const p = registerPending({ id: 'P1', sponsorId: 'S1' });
  assert.equal(p.sponsorId, 'S1', 'sponsor relationship is kept');
  assert.equal(p.placementStatus, 'PENDING_PLACEMENT');
  assert.equal(p.placementParentId, '', 'placement parent must not be auto-assigned');
  assert.equal(p.placementDepth, null);
  assert.equal(p.placementOffset, 1, 'client-supplied offset ignored');
});

test('security: generic upserts can never modify sponsor or placement fields of an existing member', () => {
  reset();
  addActive({ id: 'S1' });
  const p = registerPending({ id: 'P1', sponsorId: 'S1' });
  repo.upsertPositioningRule({ rankId: 'rank_starter', maxPlacementDepth: 20 }, 'admin');
  const out = repo.assignPlacement({
    actorId: 'S1', actorRole: 'sponsor', targetUserId: 'P1', level: 4, requestId: 'req-sec-1'
  });
  assert.equal(out.ok, true);
  assert.equal(out.placement!.depth, 4);

  // A hostile bulk push (what PUT /api/db/users does) tries to move P1 and change sponsor.
  repo.bulkUpsertUsers([
    { id: 'P1', email: 'p1@pos.test', fullName: 'HACKED', sponsorId: 'ATTACKER', placementParentId: 'ATTACKER', placementOffset: 9, placementDepth: 1, placementStatus: 'PENDING_PLACEMENT', rank: 'Senior Leader' }
  ]);
  const after = repo.getUserById('P1')!;
  assert.equal(after.fullName, 'HACKED', 'ordinary profile fields still update');
  assert.equal(after.sponsorId, 'S1', 'sponsor is immutable');
  assert.equal(after.placementParentId, 'S1', 'placement parent cannot be changed by a bulk push');
  assert.equal(after.placementOffset, 4, 'placement offset cannot be changed by a bulk push');
  assert.equal(after.placementDepth, 4, 'placement depth cannot be changed by a bulk push');
  assert.equal(after.placementStatus, 'ACTIVE');
  assert.equal(p.placementStatus, 'PENDING_PLACEMENT');
});

// ============================================================
// 3. Phase 3/4 — placement workflow + commission integration
// ============================================================
test('placement: sponsor assigns a pending referral; depth, closure, history and commission follow placement', () => {
  reset();
  // A (Senior Manager, 20 levels) sponsors B; B (Advisor, 15 levels) sponsors C.
  addActive({ id: 'A', rank: 'مدیر ارشد (Senior Manager)' });
  repo.setRankOverride('A', 'rank_senior_manager', 'admin');
  repo.upsertPositioningRule({ rankId: 'rank_senior_manager', maxPlacementDepth: 20 }, 'admin');
  const B = registerPending({ id: 'B', sponsorId: 'A' });
  assert.equal(B.placementStatus, 'PENDING_PLACEMENT');

  const assigned = repo.assignPlacement({
    actorId: 'A', actorRole: 'sponsor', targetUserId: 'B', level: 15, requestId: 'req-A-B'
  });
  assert.equal(assigned.ok, true, JSON.stringify(assigned));
  assert.equal(assigned.placement!.depth, 15);
  assert.equal(assigned.placement!.label, 'O');
  const bAfter = repo.getUserById('B')!;
  assert.equal(bAfter.placementStatus, 'ACTIVE');
  assert.equal(bAfter.placementParentId, 'A');
  assert.equal(bAfter.placementOffset, 15);
  assert.equal(bAfter.placementDepth, 15);
  assert.equal(bAfter.globalPosition, 'O');
  assert.equal(bAfter.placedBy, 'A');
  assert.ok(bAfter.placedAt);

  // Closure: B sits 15 below A.
  const closure = getDb().prepare('SELECT ancestor_id, descendant_id, depth FROM placement_closure WHERE descendant_id = ? ORDER BY depth').all('B') as any[];
  assert.deepEqual(closure.map(c => [c.ancestor_id, c.depth]), [['B', 0], ['A', 15]]);

  // History recorded.
  const history = repo.getPlacementHistory('B');
  assert.equal(history.length, 1);
  assert.equal(history[0].action, 'INITIAL_PLACEMENT');
  assert.equal(history[0].newParentId, 'A');
  assert.equal(history[0].newDepth, 15);
  assert.equal(history[0].localLevel, 15);
  assert.equal(history[0].actorId, 'A');
  assert.equal(history[0].requestId, 'req-A-B');

  // Now B becomes an eligible Advisor with profit, and places C at local level 1.
  repo.setRankOverride('B', 'rank_advisor', 'admin');
  repo.upsertPositioningRule({ rankId: 'rank_advisor', maxPlacementDepth: 15 }, 'admin');
  repo.upsertUser({ id: 'B', email: 'b@pos.test', profitUsdt: 0, activeCapitalUsdt: 100, volumeUsdt: 100 } as any);
  registerPending({ id: 'C', sponsorId: 'B', profitUsdt: 1000 });
  const cAssigned = repo.assignPlacement({ actorId: 'B', actorRole: 'sponsor', targetUserId: 'C', level: 1, requestId: 'req-B-C' });
  assert.equal(cAssigned.ok, true, JSON.stringify(cAssigned));
  assert.equal(cAssigned.placement!.depth, 16, '15 + 1 = 16');
  assert.equal(cAssigned.placement!.label, 'P');

  repo.recalculateAllNetworkEarnings();
  const a = repo.getUserById('A')!;
  // C (profit 1000): direct 3% → B (sponsor) = 30; matrix → B at local L1 = 30; A at local L16 = 0.2% = 2.
  assert.equal(repo.getCommissionLedger('B').filter(r => r.sourceType === 'direct_referral').reduce((s, r) => s + r.amountUsdt, 0), 30);
  assert.equal(repo.getCommissionLedger('B').filter(r => r.sourceType === 'level_commission').reduce((s, r) => s + r.amountUsdt, 0), 30);
  assert.equal(repo.getCommissionLedger('A').filter(r => r.sourceType === 'level_commission').reduce((s, r) => s + r.amountUsdt, 0), 2);
  const aMatrixRow = repo.getCommissionLedger('A').filter(r => r.sourceType === 'level_commission')[0];
  assert.equal(aMatrixRow.levelNumber, 16);
  const aRaw = getDb()
    .prepare("SELECT basis, placement_depth, idempotency_key FROM commission_ledger WHERE beneficiary_id = 'A' AND source_type = 'level_commission'")
    .get() as any;
  assert.equal(aRaw.basis, 'placement');
  assert.equal(aRaw.placement_depth, 0);
  assert.ok(typeof aRaw.idempotency_key === 'string' && aRaw.idempotency_key.includes('A|level_commission'));
  assert.ok(a.totalEarningsUsdt >= 2);
});

test('placement: 15 + 6 = 21 → D is outside A\'s 20-level window but inside B\'s own window (SQL ledger)', () => {
  reset();
  addActive({ id: 'A', rank: 'مدیر ارشد (Senior Manager)' });
  repo.setRankOverride('A', 'rank_senior_manager', 'admin');
  repo.upsertPositioningRule({ rankId: 'rank_senior_manager', maxPlacementDepth: 20 }, 'admin');
  registerPending({ id: 'B', sponsorId: 'A' });
  repo.assignPlacement({ actorId: 'A', actorRole: 'sponsor', targetUserId: 'B', level: 15, requestId: 'r1' });
  repo.setRankOverride('B', 'rank_advisor', 'admin');
  repo.upsertPositioningRule({ rankId: 'rank_advisor', maxPlacementDepth: 15 }, 'admin');
  repo.upsertUser({ id: 'B', email: 'b@pos.test', activeCapitalUsdt: 100, volumeUsdt: 100 } as any);
  registerPending({ id: 'D', sponsorId: 'B', profitUsdt: 1000 });
  const dRes = repo.assignPlacement({ actorId: 'B', actorRole: 'sponsor', targetUserId: 'D', level: 6, requestId: 'r2' });
  assert.equal(dRes.ok, true, JSON.stringify(dRes));
  assert.equal(dRes.placement!.depth, 21);
  assert.equal(dRes.placement!.label, 'U');

  repo.recalculateAllNetworkEarnings();
  const aLedger = repo.getCommissionLedger('A').filter(r => r.periodKey === engine.settlementPeriodKey());
  const bLedger = repo.getCommissionLedger('B').filter(r => r.periodKey === engine.settlementPeriodKey());
  assert.equal(aLedger.filter(r => r.sourceType === 'level_commission').length, 0, 'A must not receive matrix commission from D (level 21)');
  const bMatrix = bLedger.filter(r => r.sourceType === 'level_commission');
  assert.equal(bMatrix.length, 1);
  assert.equal(bMatrix[0].levelNumber, 6);
  assert.equal(bMatrix[0].amountUsdt, 8, 'L6 = 0.8% of 1000');
  assert.equal(bLedger.filter(r => r.sourceType === 'direct_referral')[0].amountUsdt, 30, 'direct follows the sponsor B');
});

test('placement: direct commission follows the sponsor even when the placement parent differs', () => {
  reset();
  addActive({ id: 'A', rank: 'مدیر ارشد (Senior Manager)' });
  repo.setRankOverride('A', 'rank_senior_manager', 'admin');
  repo.upsertPositioningRule({ rankId: 'rank_senior_manager', maxPlacementDepth: 20 }, 'admin');
  // B is sponsored AND placed by A.
  registerPending({ id: 'B', sponsorId: 'A' });
  assert.equal(repo.assignPlacement({ actorId: 'A', actorRole: 'sponsor', targetUserId: 'B', level: 1, requestId: 'p1' }).ok, true);
  repo.setRankOverride('B', 'rank_advisor', 'admin');
  repo.upsertPositioningRule({ rankId: 'rank_advisor', maxPlacementDepth: 15 }, 'admin');
  repo.upsertUser({ id: 'B', email: 'b@pos.test', activeCapitalUsdt: 100, volumeUsdt: 100 } as any);
  // C is sponsored by A but placed under B (inside A's network → allowed for sponsor A).
  registerPending({ id: 'C', sponsorId: 'A', profitUsdt: 1000 });
  const cRes = repo.assignPlacement({ actorId: 'A', actorRole: 'sponsor', targetUserId: 'C', parentId: 'B', level: 1, requestId: 'p2' });
  assert.equal(cRes.ok, true, JSON.stringify(cRes));
  assert.equal(cRes.placement!.depth, 2);

  repo.recalculateAllNetworkEarnings();
  const period = engine.settlementPeriodKey();
  const ledger = repo.getCommissionLedger(undefined, period);
  const directA = ledger.filter(r => r.beneficiaryId === 'A' && r.sourceType === 'direct_referral');
  assert.equal(directA.length, 1);
  assert.equal(directA[0].amountUsdt, 30, 'A is C\'s real sponsor → direct 3%');
  const matrixB = ledger.filter(r => r.beneficiaryId === 'B' && r.sourceType === 'level_commission');
  assert.equal(matrixB.length, 1);
  assert.equal(matrixB[0].levelNumber, 1, 'B is C\'s placement parent → matrix L1');
  assert.equal(matrixB[0].amountUsdt, 30);
  const matrixA = ledger.filter(r => r.beneficiaryId === 'A' && r.sourceType === 'level_commission');
  assert.equal(matrixA.length, 1);
  assert.equal(matrixA[0].levelNumber, 2, 'A earns L2 via the placement path');
  assert.equal(matrixA[0].amountUsdt, 20);
});

// ============================================================
// 4. Authorization, validation, idempotency, atomicity
// ============================================================
test('placement authorization: non-sponsor cannot assign; admin override is audited', () => {
  reset();
  addActive({ id: 'S1' });
  addActive({ id: 'OTHER' });
  repo.upsertPositioningRule({ rankId: 'rank_starter', maxPlacementDepth: 10 }, 'admin');
  registerPending({ id: 'P1', sponsorId: 'S1' });

  const unauth = repo.assignPlacement({ actorId: 'OTHER', actorRole: 'sponsor', targetUserId: 'P1', level: 1, requestId: 'ua-1' });
  assert.equal(unauth.ok, false);
  assert.equal(unauth.status, 403);
  assert.equal(unauth.code, 'NOT_THE_SPONSOR');
  // No partial state: target still pending, no closure, only a REJECTED_ATTEMPT audit row.
  const still = repo.getUserById('P1')!;
  assert.equal(still.placementStatus, 'PENDING_PLACEMENT');
  assert.equal(still.placementParentId, '');
  assert.equal(getDb().prepare('SELECT COUNT(*) c FROM placement_closure WHERE descendant_id = ?').get('P1').c, 0);
  const hist = repo.getPlacementHistory('P1');
  assert.equal(hist.length, 1);
  assert.equal(hist[0].action, 'REJECTED_ATTEMPT');
  assert.equal(hist[0].actorId, 'OTHER');

  // Admin override bypasses the sponsor rule (and is labelled ADMIN_OVERRIDE).
  const admin = repo.assignPlacement({
    actorId: 'admin@tgex.test', actorRole: 'admin', override: true, targetUserId: 'P1', level: 3, requestId: 'adm-1', reason: 'support ticket'
  });
  assert.equal(admin.ok, true, JSON.stringify(admin));
  assert.equal(repo.getUserById('P1')!.placementDepth, 3);
  const h2 = repo.getPlacementHistory('P1');
  assert.equal(h2[0].action, 'ADMIN_OVERRIDE');
  assert.equal(h2[0].actorRole, 'admin');
  assert.equal(h2[0].reason, 'support ticket');
});

test('placement validation: no rule → fail closed; invalid level / parent / capacity / global depth rejected', () => {
  reset();
  addActive({ id: 'S1' });
  registerPending({ id: 'P1', sponsorId: 'S1' });

  // No positioning rule configured for rank_starter → fail closed.
  const noRule = repo.assignPlacement({ actorId: 'S1', actorRole: 'sponsor', targetUserId: 'P1', level: 1, requestId: 'v0' });
  assert.equal(noRule.ok, false);
  assert.equal(noRule.status, 403);
  assert.equal(noRule.code, 'NO_ACTIVE_POSITIONING_RULE');

  repo.upsertPositioningRule({ rankId: 'rank_starter', maxPlacementDepth: 5, maxGlobalDepth: 8, maxDirectPlacements: 1 }, 'admin');
  // level 0 / negative / non-integer
  for (const bad of [0, -2, 1.5]) {
    const r = repo.assignPlacement({ actorId: 'S1', actorRole: 'sponsor', targetUserId: 'P1', level: bad, requestId: `v-bad-${bad}` });
    assert.equal(r.ok, false);
    assert.equal(r.code, 'INVALID_LEVEL');
  }
  // exceeds rank placement depth
  const tooDeep = repo.assignPlacement({ actorId: 'S1', actorRole: 'sponsor', targetUserId: 'P1', level: 6, requestId: 'v-deep' });
  assert.equal(tooDeep.ok, false);
  assert.equal(tooDeep.code, 'PLACEMENT_DEPTH_EXCEEDS_RULE');
  // missing parent
  const noParent = repo.assignPlacement({ actorId: 'S1', actorRole: 'sponsor', targetUserId: 'P1', parentId: 'NOPE', level: 1, requestId: 'v-parent' });
  assert.equal(noParent.ok, false);
  assert.equal(noParent.code, 'PARENT_NOT_FOUND');
  // parent outside the sponsor's own network
  addActive({ id: 'S2' });
  const otherNet = repo.assignPlacement({ actorId: 'S1', actorRole: 'sponsor', targetUserId: 'P1', parentId: 'S2', level: 1, requestId: 'v-othernet' });
  assert.equal(otherNet.ok, false);
  assert.equal(otherNet.code, 'PARENT_NOT_IN_SPONSOR_NETWORK');
  // global depth rule: level 5 under S1 is allowed (depth 5 <= 8), but then placing a child at level 4 under that node exceeds 8.
  const ok1 = repo.assignPlacement({ actorId: 'S1', actorRole: 'sponsor', targetUserId: 'P1', level: 5, requestId: 'v-ok1' });
  assert.equal(ok1.ok, true, JSON.stringify(ok1));
  assert.equal(ok1.placement!.depth, 5);
  // P1 is ACTIVE now; S1 (starter rule max 1 direct placement) tries to place P2 under itself → capacity reached.
  registerPending({ id: 'P2', sponsorId: 'S1' });
  const cap = repo.assignPlacement({ actorId: 'S1', actorRole: 'sponsor', targetUserId: 'P2', level: 1, requestId: 'v-cap' });
  assert.equal(cap.ok, false);
  assert.equal(cap.code, 'PARENT_CAPACITY_REACHED');
  // still pending after all rejections
  assert.equal(repo.getUserById('P1')!.placementStatus, 'ACTIVE');
  assert.equal(repo.getUserById('P2')!.placementStatus, 'PENDING_PLACEMENT');
});

test('placement: self-parent cycle is rejected; reassignment is disabled by default and leaf-only when enabled', () => {
  reset();
  addActive({ id: 'S1', rank: 'مدیر ارشد (Senior Manager)' });
  repo.setRankOverride('S1', 'rank_senior_manager', 'admin');
  repo.upsertPositioningRule({ rankId: 'rank_senior_manager', maxPlacementDepth: 20 }, 'admin');
  registerPending({ id: 'P1', sponsorId: 'S1' });
  registerPending({ id: 'P2', sponsorId: 'S1' });

  const self = repo.assignPlacement({ actorId: 'S1', actorRole: 'sponsor', targetUserId: 'P1', parentId: 'P1', level: 1, requestId: 'c-self' });
  assert.equal(self.ok, false);
  assert.equal(self.code, 'CYCLE');

  assert.equal(repo.assignPlacement({ actorId: 'S1', actorRole: 'sponsor', targetUserId: 'P1', level: 2, requestId: 'c-ok1' }).ok, true);
  // Default policy: reassignment disabled.
  const disabled = repo.assignPlacement({ actorId: 'admin', actorRole: 'admin', override: true, targetUserId: 'P1', level: 1, requestId: 'c-reassign-0' });
  assert.equal(disabled.ok, false);
  assert.equal(disabled.code, 'REASSIGN_DISABLED');

  // Enable reassignment: P1 has a child P2 → not a leaf → rejected.
  repo.setPlatformSetting('PLACEMENT_REASSIGN_ENABLED', '1');
  assert.equal(repo.assignPlacement({ actorId: 'S1', actorRole: 'sponsor', targetUserId: 'P2', parentId: 'P1', level: 1, requestId: 'c-ok2' }).ok, true);
  const nonLeaf = repo.assignPlacement({ actorId: 'admin', actorRole: 'admin', override: true, targetUserId: 'P1', level: 1, requestId: 'c-reassign-nonleaf' });
  assert.equal(nonLeaf.ok, false);
  assert.equal(nonLeaf.code, 'NOT_A_LEAF');

  // A leaf (P2) can be reassigned by admin; a REPLACEMENT history row is appended, never overwritten.
  const leaf = repo.assignPlacement({ actorId: 'admin', actorRole: 'admin', override: true, targetUserId: 'P2', parentId: 'S1', level: 3, requestId: 'c-reassign-leaf', reason: 'correction' });
  assert.equal(leaf.ok, true, JSON.stringify(leaf));
  assert.equal(leaf.placement!.depth, 3);
  const hist = repo.getPlacementHistory('P2').map(h => h.action);
  assert.ok(hist.includes('INITIAL_PLACEMENT'));
  assert.ok(hist.includes('REPLACEMENT'));
  assert.equal(repo.getPlacementHistory('P2').filter(h => h.action === 'INITIAL_PLACEMENT').length, 1, 'history is append-only');
});

test('placement idempotency: repeating a requestId returns the same outcome without duplicate history', () => {
  reset();
  addActive({ id: 'S1' });
  repo.upsertPositioningRule({ rankId: 'rank_starter', maxPlacementDepth: 10 }, 'admin');
  registerPending({ id: 'P1', sponsorId: 'S1' });

  const first = repo.assignPlacement({ actorId: 'S1', actorRole: 'sponsor', targetUserId: 'P1', level: 2, requestId: 'idem-1' });
  assert.equal(first.ok, true);
  assert.equal(first.idempotentReplay, false);
  const second = repo.assignPlacement({ actorId: 'S1', actorRole: 'sponsor', targetUserId: 'P1', level: 9, requestId: 'idem-1' });
  assert.equal(second.ok, true);
  assert.equal(second.idempotentReplay, true);
  assert.equal(second.placement!.level, 2, 'replay returns the original outcome, not the new payload');
  assert.equal(repo.getUserById('P1')!.placementDepth, 2);
  assert.equal(repo.getPlacementHistory('P1').filter(h => h.action === 'INITIAL_PLACEMENT').length, 1);
  assert.equal(getDb().prepare('SELECT COUNT(*) c FROM placement_requests WHERE request_id = ?').get('idem-1').c, 1);
});

test('ledger safety: a finalized period is never rewritten by later recalculations', () => {
  reset();
  addActive({ id: 'S1', rank: 'مدیر ارشد (Senior Manager)' });
  repo.setRankOverride('S1', 'rank_senior_manager', 'admin');
  repo.upsertPositioningRule({ rankId: 'rank_senior_manager', maxPlacementDepth: 20 }, 'admin');
  registerPending({ id: 'P1', sponsorId: 'S1', profitUsdt: 1000 });
  assert.equal(repo.assignPlacement({ actorId: 'S1', actorRole: 'sponsor', targetUserId: 'P1', level: 1, requestId: 'f-1' }).ok, true);

  const period = engine.settlementPeriodKey();
  repo.recalculateAllNetworkEarnings(period);
  const before = getDb().prepare('SELECT * FROM commission_ledger WHERE period_key = ? ORDER BY id').all(period) as any[];
  assert.ok(before.length > 0);

  repo.finalizeCommissionPeriod(period, 'admin@tgex.test', 'month closed');
  // Profit changes after finalization — the finalized period must stay untouched.
  repo.upsertUser({ id: 'P1', email: 'p1@pos.test', profitUsdt: 5000 } as any);
  const res = repo.recalculateAllNetworkEarnings(period);
  assert.equal(res.skipped, true);
  assert.equal(res.reason, 'PERIOD_FINALIZED');
  const after = getDb().prepare('SELECT * FROM commission_ledger WHERE period_key = ? ORDER BY id').all(period) as any[];
  assert.deepEqual(after.map(r => [r.id, r.amount_usdt]), before.map(r => [r.id, r.amount_usdt]));
  // Ledger rows carry idempotency keys + basis + depth snapshot.
  assert.ok(before.every(r => typeof r.idempotency_key === 'string' && r.idempotency_key.length > 0));
  assert.ok(before.every(r => r.basis === 'placement'));
  assert.equal(new Set(before.map(r => r.idempotency_key)).size, before.length, 'idempotency keys are unique');
});

test('pending members are excluded from recalculation (no ledger rows for or from them)', () => {
  reset();
  addActive({ id: 'S1', rank: 'مدیر ارشد (Senior Manager)' });
  repo.setRankOverride('S1', 'rank_senior_manager', 'admin');
  registerPending({ id: 'P1', sponsorId: 'S1', profitUsdt: 1000 });
  repo.recalculateAllNetworkEarnings();
  const ledger = getDb().prepare('SELECT * FROM commission_ledger').all() as any[];
  assert.equal(ledger.length, 0, 'a pending member neither generates nor receives commission');
  assert.equal(repo.getUserById('P1')!.totalEarningsUsdt, 0);
  assert.equal(repo.getUserById('S1')!.totalEarningsUsdt, 0);
});

// ============================================================
// 5. HTTP router — session auth, pending list, assign, rules, policy
// ============================================================
test('HTTP: placement endpoints require a real session; sponsor assigns, admin manages rules/policy', async () => {
  reset();
  addActive({ id: 'S1', email: 's1@pos.test', rank: 'مشاور (Advisor)' });
  addActive({ id: 'OTHER', email: 'other@pos.test' });
  repo.setUserCredential('S1', 's1@pos.test', 'Pass1234!', 'user');
  registerPending({ id: 'P1', sponsorId: 'S1' });
  const s1Token = tokenFor('S1');
  const otherToken = tokenFor('OTHER', 'tok_other');

  const app = express();
  app.use(express.json());
  app.use(
    '/api/db',
    createDbRouter({
      verifyAdmin: (req) => {
        const h = req.headers.authorization || '';
        if (h === 'Bearer admin-token') return { sub: 'admin@tgex.test', role: 'super_admin' };
        return null;
      }
    })
  );
  const server = app.listen(0);
  const port = (server.address() as any).port;
  const base = `http://127.0.0.1:${port}/api/db`;
  const jsonHeaders = (token: string) => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${token}` });

  try {
    // No session → 401.
    const noAuth = await fetch(`${base}/placement/pending`);
    assert.equal(noAuth.status, 401);

    // Sponsor sees their pending referral + options (no rule yet → maxPlacementDepth null).
    const pendingRes = await fetch(`${base}/placement/pending`, { headers: jsonHeaders(s1Token) });
    assert.equal(pendingRes.status, 200);
    const pendingBody: any = await pendingRes.json();
    assert.equal(pendingBody.data.pending.length, 1);
    assert.equal(pendingBody.data.pending[0].id, 'P1');
    assert.equal(pendingBody.data.options.maxPlacementDepth, null);

    // Non-sponsor cannot assign.
    const forbidden = await fetch(`${base}/placement/assign`, {
      method: 'POST',
      headers: jsonHeaders(otherToken),
      body: JSON.stringify({ targetUserId: 'P1', level: 1, requestId: 'http-f1' })
    });
    assert.equal(forbidden.status, 403);
    assert.equal((await forbidden.json()).code, 'NOT_THE_SPONSOR');

    // Assign before any rule → fail closed (403).
    const noRule = await fetch(`${base}/placement/assign`, {
      method: 'POST',
      headers: jsonHeaders(s1Token),
      body: JSON.stringify({ targetUserId: 'P1', level: 2, requestId: 'http-norule' })
    });
    assert.equal(noRule.status, 403);
    assert.equal((await noRule.json()).code, 'NO_ACTIVE_POSITIONING_RULE');

    // Admin defines a positioning rule (admin token required).
    const ruleNoAuth = await fetch(`${base}/placement/rules`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rankId: 'rank_advisor', maxPlacementDepth: 12 })
    });
    assert.equal(ruleNoAuth.status, 401);
    const ruleRes = await fetch(`${base}/placement/rules`, {
      method: 'PUT',
      headers: jsonHeaders('admin-token'),
      body: JSON.stringify({ rankId: 'rank_advisor', maxPlacementDepth: 12 })
    });
    assert.equal(ruleRes.status, 200);
    const ruleBody: any = await ruleRes.json();
    assert.equal(ruleBody.data.maxPlacementDepth, 12);

    // Options now expose the rule limit; the sponsor assigns level 6.
    const optionsRes = await fetch(`${base}/placement/options`, { headers: jsonHeaders(s1Token) });
    const optionsBody: any = await optionsRes.json();
    assert.equal(optionsBody.data.maxPlacementDepth, 12);
    assert.equal(optionsBody.data.source, 'rank');

    const assignRes = await fetch(`${base}/placement/assign`, {
      method: 'POST',
      headers: jsonHeaders(s1Token),
      body: JSON.stringify({ targetUserId: 'P1', level: 6, requestId: 'http-assign-1' })
    });
    assert.equal(assignRes.status, 200);
    const assignBody: any = await assignRes.json();
    assert.equal(assignBody.success, true);
    assert.equal(assignBody.placement.depth, 6);
    assert.equal(assignBody.placement.label, 'F');
    assert.equal(assignBody.data.placementStatus, 'ACTIVE');
    assert.equal(assignBody.data.sponsorId, 'S1', 'sponsor relationship preserved');

    // Replay with the same requestId → idempotent.
    const replayRes = await fetch(`${base}/placement/assign`, {
      method: 'POST',
      headers: jsonHeaders(s1Token),
      body: JSON.stringify({ targetUserId: 'P1', level: 1, requestId: 'http-assign-1' })
    });
    const replayBody: any = await replayRes.json();
    assert.equal(replayRes.status, 200);
    assert.equal(replayBody.idempotentReplay, true);
    assert.equal(replayBody.placement.depth, 6);

    // History is readable by the sponsor and the member, not by strangers.
    const histRes = await fetch(`${base}/placement/history/P1`, { headers: jsonHeaders(s1Token) });
    assert.equal(histRes.status, 200);
    const histBody: any = await histRes.json();
    assert.ok(histBody.data.some((h: any) => h.action === 'INITIAL_PLACEMENT'));
    const strangerHist = await fetch(`${base}/placement/history/P1`, { headers: jsonHeaders(otherToken) });
    assert.equal(strangerHist.status, 403);

    // Policy endpoint: admin-only writes; default is placement basis with no compression/roll-up.
    const policyRes = await fetch(`${base}/placement/policy`, { headers: jsonHeaders(s1Token) });
    const policyBody: any = await policyRes.json();
    assert.deepEqual(policyBody.data.policy, { basis: 'placement', compression: false, rollUp: false, windowLevels: 20 });
    const policyWriteNoAuth = await fetch(`${base}/placement/policy`, {
      method: 'PUT',
      headers: jsonHeaders(s1Token),
      body: JSON.stringify({ basis: 'sponsor' })
    });
    assert.equal(policyWriteNoAuth.status, 401);
    const policyWrite = await fetch(`${base}/placement/policy`, {
      method: 'PUT',
      headers: jsonHeaders('admin-token'),
      body: JSON.stringify({ basis: 'placement', compression: false, rollUp: false, reassignEnabled: true })
    });
    assert.equal(policyWrite.status, 200);
    assert.equal((await policyWrite.json()).data.settings.PLACEMENT_REASSIGN_ENABLED, '1');

    // Admin override via HTTP with an admin token (not a user session).
    registerPending({ id: 'P2', sponsorId: 'S1' });
    const overrideRes = await fetch(`${base}/placement/assign`, {
      method: 'POST',
      headers: jsonHeaders('admin-token'),
      body: JSON.stringify({ targetUserId: 'P2', level: 2, requestId: 'http-override-1', override: true, reason: 'admin placement' })
    });
    assert.equal(overrideRes.status, 200);
    const overrideBody: any = await overrideRes.json();
    assert.equal(overrideBody.placement.depth, 2);
    const adminHistory = repo.getPlacementHistory('P2');
    assert.equal(adminHistory[0].action, 'ADMIN_OVERRIDE');
    assert.equal(adminHistory[0].actorId, 'admin@tgex.test');
  } finally {
    server.close();
  }
});

test('user session: verifyUserPassword accepts a scrypt credential and rejects wrong passwords', () => {
  reset();
  addActive({ id: 'U1', email: 'u1@pos.test' });
  repo.setUserCredential('U1', 'u1@pos.test', 'S3cret-pass', 'user');
  assert.equal(repo.verifyUserPassword('u1@pos.test', 'S3cret-pass')?.id, 'U1');
  assert.equal(repo.verifyUserPassword('u1@pos.test', 'wrong'), null);
  assert.equal(repo.verifyUserPassword('missing@pos.test', 'S3cret-pass'), null);
});

test('local position: owner 0/20, offset-2 member is Local B/2 on ancestor dashboard, with Global C unchanged', () => {
  reset();
  addActive({ id: 'APEX' });
  addActive({ id: 'WEB', sponsorId: 'APEX', placementParentId: 'APEX', placementOffset: 1 });
  addActive({ id: 'SAMI', sponsorId: 'WEB', placementParentId: 'WEB', placementOffset: 2 });

  const onWeb = repo.getLocalPositionForViewer('WEB', 'SAMI')!;
  assert.equal(onWeb.isInLocalNetwork, true);
  assert.equal(onWeb.localLevel, 2);
  assert.equal(onWeb.localPosition, 'B');
  assert.equal(onWeb.globalLevel, 3);
  assert.equal(onWeb.globalPosition, 'C');

  const onOwn = repo.getLocalPositionForViewer('SAMI', 'SAMI')!;
  assert.equal(onOwn.isRoot, true);
  assert.equal(onOwn.localLevel, 0);
  assert.equal(onOwn.localPosition, '');
  assert.equal(onOwn.globalLevel, 3, 'global seat does not change with the viewer');
  assert.equal(onOwn.globalPosition, 'C');

  const webOwn = repo.getLocalPositionForViewer('WEB', 'WEB')!;
  assert.equal(webOwn.localLevel, 0);
  assert.equal(webOwn.localPosition, '');
  assert.equal(webOwn.globalPosition, 'A');

  const onApex = repo.getLocalPositionForViewer('APEX', 'SAMI')!;
  assert.equal(onApex.localLevel, 3);
  assert.equal(onApex.localPosition, 'C');
  assert.equal(onApex.globalPosition, 'C');
});

test('owner is 0/20 and the first placed member below the owner is 1/20', () => {
  reset();
  addActive({ id: 'APEX' });
  addActive({ id: 'OWNER', sponsorId: 'APEX', placementParentId: 'APEX', placementOffset: 1 });
  addActive({ id: 'FIRST', sponsorId: 'OWNER', placementParentId: 'OWNER', placementOffset: 1 });

  const owner = repo.getLocalPositionForViewer('OWNER', 'OWNER')!;
  assert.equal(owner.isRoot, true);
  assert.equal(owner.localLevel, 0);
  assert.equal(owner.localPosition, '');
  assert.equal(owner.commissionLevel, 0);

  const first = repo.getLocalPositionForViewer('OWNER', 'FIRST')!;
  assert.equal(first.isRoot, false);
  assert.equal(first.isInLocalNetwork, true);
  assert.equal(first.localLevel, 1);
  assert.equal(first.localPosition, 'A');
  assert.equal(first.commissionLevel, 1);

  // The owner is never a member of their own 20-layer commission matrix.
  const ownerLevels = repo.getRelative20LevelsForUser('OWNER');
  assert.equal(ownerLevels.levels.length, 20);
  assert.ok(ownerLevels.levels.every(l => !l.members.some(m => m.id === 'OWNER')));
  const firstMatrix = ownerLevels.levels.find(l => l.levelNumber === 1)!;
  assert.equal(firstMatrix.commissionRatePercent, 3);
  assert.deepEqual(firstMatrix.members.map(m => m.id), ['FIRST']);
});

test('viewer snapshots include full global ancestry; global E5 and referral attribution stay viewer-relative', () => {
  reset();
  addActive({ id: 'APEX' });
  addActive({ id: 'WEB', sponsorId: 'APEX', placementParentId: 'APEX', placementOffset: 1 });
  addActive({ id: 'LET', sponsorId: 'WEB', placementParentId: 'WEB', placementOffset: 1 });
  addActive({ id: 'SAMI', sponsorId: 'WEB', placementParentId: 'WEB', placementOffset: 2 });
  addActive({ id: 'TEAM', sponsorId: 'LET', placementParentId: 'LET', placementOffset: 3 });

  // Every viewer snapshot carries the full ancestry chain to the apex.
  for (const id of ['WEB', 'LET', 'SAMI', 'TEAM']) {
    const snap = repo.getSnapshotForUser(repo.getUserById(id)!);
    const ids = new Set(snap.networkUsers.map(u => u.id));
    assert.ok(ids.has('APEX'), `${id} snapshot must include apex`);
    assert.ok(ids.has('WEB'), `${id} snapshot must include WEB ancestor`);
  }

  const teamOnWeb = repo.getLocalPositionForViewer('WEB', 'TEAM')!;
  assert.equal(teamOnWeb.globalLevel, 5);
  assert.equal(teamOnWeb.globalPosition, 'E');
  assert.equal(teamOnWeb.localLevel, 4);
  assert.equal(teamOnWeb.localPosition, 'D');
  assert.equal(teamOnWeb.referralStatus, 'indirect');

  const teamOnLet = repo.getLocalPositionForViewer('LET', 'TEAM')!;
  assert.equal(teamOnLet.globalLevel, 5, 'global position must not change with the viewer');
  assert.equal(teamOnLet.globalPosition, 'E');
  assert.equal(teamOnLet.localLevel, 3);
  assert.equal(teamOnLet.localPosition, 'C');
  assert.equal(teamOnLet.referralStatus, 'direct');
  assert.equal(teamOnLet.referrerUsername, 'LET');

  assert.equal(repo.getLocalPositionForViewer('WEB', 'SAMI')!.referralStatus, 'direct');
  assert.equal(repo.getLocalPositionForViewer('WEB', 'LET')!.referralStatus, 'direct');
  assert.equal(repo.getLocalPositionForViewer('usr_WEB', 'SAMI')!.referralStatus, 'direct');

  // Commission percentages stay attached to the correct local layers:
  // WEB local 1/20 = 3%, 2/20 = 2%, 4/20 = 1.2%; LET local 3/20 = 1.6%.
  const webLevels = repo.getRelative20LevelsForUser('WEB').levels;
  const webByNum = new Map(webLevels.map(l => [l.levelNumber, l]));
  assert.equal(webByNum.get(1)!.commissionRatePercent, 3);
  assert.deepEqual(webByNum.get(1)!.members.map(m => m.id), ['LET']);
  assert.equal(webByNum.get(2)!.commissionRatePercent, 2);
  assert.deepEqual(webByNum.get(2)!.members.map(m => m.id), ['SAMI']);
  assert.equal(webByNum.get(3)!.users, 0);
  assert.equal(webByNum.get(4)!.commissionRatePercent, 1.2);
  assert.deepEqual(webByNum.get(4)!.members.map(m => m.id), ['TEAM']);
  const letLevels = repo.getRelative20LevelsForUser('LET').levels;
  const letByNum = new Map(letLevels.map(l => [l.levelNumber, l]));
  assert.equal(letByNum.get(3)!.commissionRatePercent, 1.6);
  assert.deepEqual(letByNum.get(3)!.members.map(m => m.id), ['TEAM']);
});
