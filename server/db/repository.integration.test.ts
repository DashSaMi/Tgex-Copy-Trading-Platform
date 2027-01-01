// ============================================================
// TGEX — Isolated integration tests for the SQL-backed commission,
// settlement, rank-approval and registration paths.
//
// SAFETY: These tests NEVER touch data/tgex.sqlite. They point DB_FILE at a
// throw-away SQLite file inside the OS temp directory and reset it per test.
//
// Run with:  npx tsx --test server/db/repository.integration.test.ts
// ============================================================
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import express from 'express';

// --- Redirect the data layer to an isolated staging DB BEFORE importing it. ---
const STAGING_DB = path.join(os.tmpdir(), `tgex-staging-${process.pid}-${Date.now()}.sqlite`);
process.env.DB_FILE = STAGING_DB;

// Dynamic imports so the module-level DB_FILE above is observed.
const databaseMod = await import('./database');
const { initDatabase, getDb } = databaseMod;
const repo = await import('./repository');
const engine = await import('../../src/services/db/commissionEngine');
const { databaseService, buildNetworkEarningsRows, hydrateDatabaseFromSnapshot, LEVEL_COMMISSION_RATES } = await import('../../src/services/db/databaseService');
const { createDbRouter } = await import('./router');

// Hard guard: refuse to run if the staging path ever resolves to the real DB.
assert.notEqual(path.resolve(STAGING_DB), path.resolve(process.cwd(), 'data', 'tgex.sqlite'));
assert.ok(
  path.resolve(STAGING_DB).startsWith(path.resolve(os.tmpdir())),
  'staging DB must live in the OS temp dir, never in the project data/ folder'
);

await initDatabase();

const PERIOD = engine.settlementPeriodKey();
const PREV_MONTH = engine.previousSettlementPeriodKey(PERIOD)!;
const TWO_MONTHS_AGO = engine.previousSettlementPeriodKey(PREV_MONTH)!;

/** Wipe the mutable tables (keeps the seeded commission levels / rank tiers). */
function resetStaging(): void {
  const db = getDb();
  db.exec('DELETE FROM users');
  db.exec('DELETE FROM commission_ledger');
  db.exec('DELETE FROM exchange_sync_log');
  db.exec('DELETE FROM documents');
  db.exec('DELETE FROM user_rank_overrides');
  db.exec('DELETE FROM deleted_users');
  db.exec('DELETE FROM placement_history');
  db.exec('DELETE FROM placement_closure');
  db.exec('DELETE FROM placement_requests');
  db.exec('DELETE FROM positioning_rules');
  db.exec('DELETE FROM commission_periods');
  db.exec('DELETE FROM auth_sessions');
  // Reset the explicit matrix policy to the platform default (placement basis,
  // no compression, no roll-up) so tests never leak policy into each other.
  repo.setMatrixPolicy({ basis: 'placement', compression: false, rollUp: false, windowLevels: 20 });
  repo.setPlatformSetting('PLACEMENT_REASSIGN_ENABLED', '0');
}

let seq = 0;
function addUser(o: {
  id?: string;
  email?: string;
  sponsorId?: string;
  placementParentId?: string;
  rank?: string;
  profitUsdt?: number;
  volumeUsdt?: number;
  activeCapitalUsdt?: number;
  callexLastPeriodKey?: string | null;
  callexPrevCumulativeUsdt?: number;
  callexWeekProfitUsdt?: number;
  callexWeekKey?: string | null;
  callexWeeklyProfitUsdt?: number;
  callexWeeklyTotalProfitUsdt?: number;
  callexDepositsUsdt?: number;
  callexCopyProfitUsdt?: number;
  callexCumulativeProfitUsdt?: number;
  callexTotalBalanceUsdt?: number;
  callexSyncedAt?: string;
  totalEarningsUsdt?: number;
}) {
  seq += 1;
  const id = o.id || `TST-${seq}`;
  return repo.upsertUser({
    id,
    email: o.email || `${id.toLowerCase()}@staging.test`,
    fullName: id,
    username: id,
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
    volumeUsdt: o.volumeUsdt ?? 0,
    profitUsdt: o.profitUsdt ?? 0,
    totalEarningsUsdt: o.totalEarningsUsdt ?? 0,
    callexDepositsUsdt: o.callexDepositsUsdt ?? 0,
    callexCopyProfitUsdt: o.callexCopyProfitUsdt ?? 0,
    callexCumulativeProfitUsdt: o.callexCumulativeProfitUsdt ?? 0,
    callexTotalBalanceUsdt: o.callexTotalBalanceUsdt ?? 0,
    callexSyncedAt: o.callexSyncedAt,
    callexLastPeriodKey: o.callexLastPeriodKey ?? null,
    callexPrevCumulativeUsdt: o.callexPrevCumulativeUsdt ?? 0,
    callexWeekProfitUsdt: o.callexWeekProfitUsdt ?? 0,
    callexWeekKey: o.callexWeekKey ?? null,
    callexWeeklyProfitUsdt: o.callexWeeklyProfitUsdt ?? 0,
    callexWeeklyTotalProfitUsdt: o.callexWeeklyTotalProfitUsdt ?? 0
  }, { trustedPlacementWrite: true });
}

function ledgerRows() {
  return getDb().prepare('SELECT * FROM commission_ledger ORDER BY id').all() as any[];
}

after(() => {
  try { fs.rmSync(STAGING_DB, { force: true }); } catch { /* ignore */ }
  try { fs.rmSync(`${STAGING_DB}-journal`, { force: true }); } catch { /* ignore */ }
});

// ============================================================
// 1. Direct + matrix attribution, SQL recalculation and the ledger
// ============================================================
test('integration: SQL recalculation writes direct + level + leadership ledger rows', () => {
  resetStaging();
  // Sponsor unlocks 20 levels and holds leadership points (Senior Manager = 20).
  addUser({ id: 'TST-S', rank: 'مدیر ارشد (Senior Manager)' });
  repo.setRankOverride('TST-S', 'rank_senior_manager', 'test-admin@tgex.test');
  addUser({ id: 'TST-R1', sponsorId: 'TST-S', placementParentId: 'TST-S', profitUsdt: 1000 });

  repo.recalculateAllNetworkEarnings();

  const rows = ledgerRows();
  const direct = rows.find(r => r.beneficiary_id === 'TST-S' && r.source_type === 'direct_referral');
  const matrix = rows.find(r => r.beneficiary_id === 'TST-S' && r.source_type === 'level_commission');
  const pool = rows.find(r => r.beneficiary_id === 'TST-S' && r.source_type === 'leadership_pool');

  // Direct commission = 3% of the eligible direct source's realised profit.
  assert.ok(direct, 'a direct_referral ledger row must exist for the real sponsor');
  assert.equal(direct!.source_user_id, 'TST-R1');
  assert.equal(direct!.amount_usdt, 30);

  // Matrix level 1 (letter A) = 3% of the eligible member's profit.
  assert.ok(matrix, 'a level_commission ledger row must exist');
  assert.equal(matrix!.level_number, 1);
  assert.equal(matrix!.level_letter, 'A');
  assert.equal(matrix!.amount_usdt, 30);

  // Leadership pool = 3% of total eligible profit, allocated by points (S holds 20).
  assert.ok(pool, 'a leadership_pool ledger row must exist');
  assert.equal(pool!.amount_usdt, 30);

  // Persisted earnings on the user row.
  const s = repo.getUserById('TST-S')!;
  assert.equal(s.totalEarningsUsdt, 90);

  // Engine ↔ DB consistency: the ledger equals the pure-engine computation when
  // driven by the same rank-based unlocking / leadership-point rules.
  const users = repo.getAllUsers() as any[];
  const expected = engine.computeSystemCommissions(users, {
    levels: repo.getCommissionLevels().map((l: any) => ({ levelNumber: l.levelNumber, letter: l.letter, rate: l.rate, tierGroup: l.tierGroup, req: l.req })),
    overrides: {},
    unlockedSpanFor: (u: any, o?: string) => databaseMod.getUnlockedDownlineDepthForRank(u.rank, o),
    leadershipPointsFor: (u: any, o?: string) => engine.leadershipPointsForRank(u.rank, o)
  });
  const expS = expected.users.get('TST-S')!;
  assert.equal(expS.totalCommissionUsdt, 90);
  const ledgerTotalForS = rows.filter(r => r.beneficiary_id === 'TST-S' && r.origin === 'engine').reduce((a, r) => a + r.amount_usdt, 0);
  assert.equal(Math.round(ledgerTotalForS * 100) / 100, expS.totalCommissionUsdt);

  // Contract 20% cap: never exceed the marketing budget for the period.
  const eligibleProfit = 1000;
  const cap = Math.round(eligibleProfit * 0.20 * 100) / 100;
  const totalPayout = rows.filter(r => r.origin === 'engine').reduce((a, r) => a + r.amount_usdt, 0);
  assert.ok(totalPayout <= cap + 0.01, `payout ${totalPayout} must stay within the 20% cap ${cap}`);
});

// ============================================================
// 2. Recalculation idempotency + origin protection
// ============================================================
test('integration: recalculation is idempotent and protects manual + historical rows', () => {
  resetStaging();
  addUser({ id: 'TST-S', rank: 'مدیر ارشد (Senior Manager)' });
  addUser({ id: 'TST-R1', sponsorId: 'TST-S', placementParentId: 'TST-S', profitUsdt: 1000 });

  const db = getDb();
  // A manually imported ledger row for this period that must be preserved.
  db.prepare(
    `INSERT INTO commission_ledger (beneficiary_id, source_user_id, source_type, amount_usdt, period_key, status, origin)
     VALUES ('TST-S', '', 'manual_adjustment', 12.34, ?, 'approved', 'manual')`
  ).run(PERIOD);
  // A historical (legacy weekly) engine row that must also be preserved.
  db.prepare(
    `INSERT INTO commission_ledger (beneficiary_id, source_user_id, source_type, amount_usdt, period_key, status, origin)
     VALUES ('TST-S', '', 'level_commission', 7.77, '2026-W50', 'paid', 'engine')`
  ).run();

  repo.recalculateAllNetworkEarnings();
  const firstCount = ledgerRows().length;
  const firstEngineTotal = ledgerRows().filter(r => r.origin === 'engine' && r.period_key === PERIOD).reduce((a, r) => a + r.amount_usdt, 0);

  // Re-run: engine rows for THIS period are replaced, not duplicated.
  repo.recalculateAllNetworkEarnings();
  const secondCount = ledgerRows().length;
  const secondEngineTotal = ledgerRows().filter(r => r.origin === 'engine' && r.period_key === PERIOD).reduce((a, r) => a + r.amount_usdt, 0);

  assert.equal(secondCount, firstCount, 're-running the recalculation must not duplicate ledger rows');
  assert.equal(secondEngineTotal, firstEngineTotal, 'the engine payout for the period must be stable');

  const rows = ledgerRows();
  assert.ok(rows.some(r => r.origin === 'manual' && r.amount_usdt === 12.34), 'manual rows must be preserved');
  assert.ok(rows.some(r => r.period_key === '2026-W50' && r.amount_usdt === 7.77), 'historical weekly rows must be preserved');
});

// ============================================================
// 3. Monthly settlement — Callex boundary handling at the DB boundary
// ============================================================
test('integration: Callex boundary — initial import attributes the whole delta', () => {
  resetStaging();
  addUser({ id: 'TST-U1', email: 'u1@staging.test' });

  const u = repo.applyCallexSummary('u1@staging.test', { total_deposits: 0, total_copytrade_profit: 1000 })!;
  assert.equal(u.callexSyncStatus, 'initial');
  assert.equal(u.callexWeekProfitUsdt, 1000);
  assert.equal(u.callexPendingReviewProfitUsdt, 0);
  assert.equal(u.profitUsdt, 1000);
});

test('integration: Callex boundary — a second sync in the same month accumulates (idempotent)', () => {
  resetStaging();
  addUser({ id: 'TST-U2', email: 'u2@staging.test', callexLastPeriodKey: PERIOD, callexPrevCumulativeUsdt: 1000, callexWeekProfitUsdt: 1000 });

  const a = repo.applyCallexSummary('u2@staging.test', { total_deposits: 0, total_copytrade_profit: 1500 })!;
  assert.equal(a.callexSyncStatus, 'ok');
  assert.equal(a.callexWeekProfitUsdt, 1500);

  // Same cumulative again → delta 0, no duplication.
  const b = repo.applyCallexSummary('u2@staging.test', { total_deposits: 0, total_copytrade_profit: 1500 })!;
  assert.equal(b.callexWeekProfitUsdt, 1500);
  assert.equal(b.callexSyncStatus, 'ok');
});

test('integration: Callex boundary — crossing exactly one month is a flagged "carryover"', () => {
  resetStaging();
  addUser({ id: 'TST-U3', email: 'u3@staging.test', callexLastPeriodKey: PREV_MONTH, callexPrevCumulativeUsdt: 1000, callexWeekProfitUsdt: 1000 });

  const u = repo.applyCallexSummary('u3@staging.test', { total_deposits: 0, total_copytrade_profit: 1200 })!;
  assert.equal(u.callexSyncStatus, 'carryover');
  assert.equal(u.callexWeekProfitUsdt, 200); // ONLY the new delta — prior month's profit is not re-counted
  assert.equal(u.callexPendingReviewProfitUsdt, 0);
});

test('integration: Callex boundary — a 2+ month gap is HELD OUT, never silently attributed', () => {
  resetStaging();
  addUser({ id: 'TST-U4', email: 'u4@staging.test', callexLastPeriodKey: TWO_MONTHS_AGO, callexPrevCumulativeUsdt: 1000, callexWeekProfitUsdt: 1000 });

  const u = repo.applyCallexSummary('u4@staging.test', { total_deposits: 0, total_copytrade_profit: 1600 })!;
  assert.equal(u.callexSyncStatus, 'gap_review');
  assert.equal(u.callexWeekProfitUsdt, 0, 'an unknown cross-month delta must NOT be attributed to this month');
  assert.equal(u.callexPendingReviewProfitUsdt, 600, 'the delta is held out for explicit admin review');
});

test('integration: Callex boundary — a legacy weekly key is always an unreviewable gap', () => {
  resetStaging();
  addUser({ id: 'TST-U5', email: 'u5@staging.test', callexLastPeriodKey: '2026-W50', callexPrevCumulativeUsdt: 500, callexWeekProfitUsdt: 0 });

  const u = repo.applyCallexSummary('u5@staging.test', { total_deposits: 0, total_copytrade_profit: 900 })!;
  assert.equal(u.callexSyncStatus, 'gap_review');
  assert.equal(u.callexWeekProfitUsdt, 0);
  assert.equal(u.callexPendingReviewProfitUsdt, 400);
});

test('integration: admin resolution — accept applies the held amount, dismiss discards it', () => {
  resetStaging();
  addUser({ id: 'TST-U6', email: 'u6@staging.test', callexLastPeriodKey: TWO_MONTHS_AGO, callexPrevCumulativeUsdt: 1000, callexWeekProfitUsdt: 0 });
  const gapped = repo.applyCallexSummary('u6@staging.test', { total_deposits: 0, total_copytrade_profit: 1600 })!;
  assert.equal(gapped.callexPendingReviewProfitUsdt, 600);

  const accepted = repo.resolveCallexPendingReview('u6@staging.test', 'accept')!;
  assert.equal(accepted.callexPendingReviewProfitUsdt, 0);
  assert.equal(accepted.callexSyncStatus, 'ok');
  assert.equal(accepted.callexWeekProfitUsdt, 600, 'accepting attributes the pending amount to the current period');

  // Dismiss path clears the pending amount without attributing it.
  resetStaging();
  addUser({ id: 'TST-U7', email: 'u7@staging.test', callexLastPeriodKey: TWO_MONTHS_AGO, callexPrevCumulativeUsdt: 1000, callexWeekProfitUsdt: 0 });
  repo.applyCallexSummary('u7@staging.test', { total_deposits: 0, total_copytrade_profit: 1600 });
  const dismissed = repo.resolveCallexPendingReview('u7@staging.test', 'dismiss')!;
  assert.equal(dismissed.callexPendingReviewProfitUsdt, 0);
  assert.equal(dismissed.callexSyncStatus, 'ok');
  assert.equal(dismissed.callexWeekProfitUsdt, 0, 'dismissing must not attribute the amount');
});

test('integration: Callex sync is persisted to the sync log with the boundary status', () => {
  resetStaging();
  addUser({ id: 'TST-U8', email: 'u8@staging.test', callexLastPeriodKey: TWO_MONTHS_AGO, callexPrevCumulativeUsdt: 1000, callexWeekProfitUsdt: 0 });
  repo.applyCallexSummary('u8@staging.test', { total_deposits: 0, total_copytrade_profit: 1600 });

  const log = getDb().prepare('SELECT * FROM exchange_sync_log WHERE email = ? ORDER BY id DESC LIMIT 1').get('u8@staging.test') as any;
  assert.ok(log, 'the Callex sync must be logged');
  assert.equal(log.period_key, PERIOD);
  assert.equal(log.status, 'gap_review');
  assert.equal(log.total_copytrade_profit, 1600);
});

// ============================================================
// 3b. Weekly "سود هفته" — all profit − all profit up to last week
// ============================================================
test('integration: weekly Callex profit = cumulative now − cumulative at last weekly sync', () => {
  resetStaging();
  // Same monthly period (so monthly logic is a plain accumulation), but the last
  // WEEKLY sync was a previous week with a cumulative of 1000.
  addUser({
    id: 'TST-W1',
    email: 'w1@staging.test',
    callexLastPeriodKey: PERIOD,
    callexPrevCumulativeUsdt: 1000,
    callexWeekProfitUsdt: 1000,
    callexWeekKey: '2000-W01',
    callexWeeklyProfitUsdt: 500
  });

  const u = repo.applyCallexSummary('w1@staging.test', { total_deposits: 0, total_copytrade_profit: 1800 })!;
  assert.equal(u.callexWeeklyProfitUsdt, 800, 'weekly = 1800 − 1000 = 800 (new week, resets to the fresh delta)');
  assert.equal(u.callexWeekKey, engine.settlementWeekKey(), 'the weekly key advances to the current ISO week');
  // The monthly basis is untouched by the weekly figure.
  assert.equal(u.callexWeekProfitUsdt, 1800, 'monthly accumulation is unaffected by weekly tracking');
});

test('integration: pressing the weekly Callex sync twice in the same week is a no-op (idempotent)', () => {
  resetStaging();
  addUser({
    id: 'TST-W2',
    email: 'w2@staging.test',
    callexLastPeriodKey: PERIOD,
    callexPrevCumulativeUsdt: 1000,
    callexWeekProfitUsdt: 1000,
    callexWeekKey: '2000-W01',
    callexWeeklyProfitUsdt: 0
  });

  // First press: weekly delta = 1800 − 1000 = 800.
  const first = repo.applyCallexSummary('w2@staging.test', { total_deposits: 0, total_copytrade_profit: 1800 })!;
  assert.equal(first.callexWeeklyProfitUsdt, 800);
  const weekKeyAfterFirst = first.callexWeekKey;

  // Accidental second press with the SAME cumulative: delta 0, week figure preserved.
  const second = repo.applyCallexSummary('w2@staging.test', { total_deposits: 0, total_copytrade_profit: 1800 })!;
  assert.equal(second.callexWeeklyProfitUsdt, 800, 're-pressing within the same week must not double-count');
  assert.equal(second.callexWeekKey, weekKeyAfterFirst, 'the same week keeps its stored figure');
  assert.equal(second.callexWeekProfitUsdt, 1800, 'the monthly figure is likewise unchanged');

  // More profit earned later the SAME week: the weekly figure only grows by the new delta.
  const third = repo.applyCallexSummary('w2@staging.test', { total_deposits: 0, total_copytrade_profit: 1900 })!;
  assert.equal(third.callexWeeklyProfitUsdt, 900, 'weekly accumulates 800 + (1900 − 1800) = 900 within the week');
});

test('integration: cumulative weekly Callex profit = week 1 + week 2 + week 3 ...', () => {
  resetStaging();
  // Week 1: first admin sync records the initial profit as week 1.
  addUser({ id: 'TST-WT1', email: 'wt1@staging.test' });
  const week1 = repo.applyCallexSummary('wt1@staging.test', { total_deposits: 1000, total_copytrade_profit: 600 })!;
  assert.equal(week1.callexWeeklyProfitUsdt, 600);
  assert.equal(week1.callexWeeklyTotalProfitUsdt, 600);

  // Week 2: previous week had $600 cumulative; new cumulative $1100 => +$500.
  resetStaging();
  addUser({
    id: 'TST-WT2',
    email: 'wt2@staging.test',
    callexLastPeriodKey: PERIOD,
    callexPrevCumulativeUsdt: 600,
    callexWeekProfitUsdt: 600,
    callexCumulativeProfitUsdt: 600,
    callexCopyProfitUsdt: 600,
    callexWeekKey: '2000-W01',
    callexWeeklyProfitUsdt: 600,
    callexWeeklyTotalProfitUsdt: 600
  });
  const week2 = repo.applyCallexSummary('wt2@staging.test', { total_deposits: 1000, total_copytrade_profit: 1100 })!;
  assert.equal(week2.callexWeeklyProfitUsdt, 500);
  assert.equal(week2.callexWeeklyTotalProfitUsdt, 1100, 'week 1 ($600) + week 2 ($500) = $1100');

  // Pressing again in the same week with the same cumulative must not double-count.
  const repeat = repo.applyCallexSummary('wt2@staging.test', { total_deposits: 1000, total_copytrade_profit: 1100 })!;
  assert.equal(repeat.callexWeeklyProfitUsdt, 500);
  assert.equal(repeat.callexWeeklyTotalProfitUsdt, 1100);

  // Profit grows later in the same week: only the new increment is added.
  const grown = repo.applyCallexSummary('wt2@staging.test', { total_deposits: 1000, total_copytrade_profit: 1200 })!;
  assert.equal(grown.callexWeeklyProfitUsdt, 600);
  assert.equal(grown.callexWeeklyTotalProfitUsdt, 1200);

  // Simulate a new week boundary while keeping the stored previous cumulative ($1200).
  getDb().prepare("UPDATE users SET callex_week_key = '2000-W01' WHERE id = 'TST-WT2'").run();
  const week3 = repo.applyCallexSummary('wt2@staging.test', { total_deposits: 1000, total_copytrade_profit: 1350 })!;
  assert.equal(week3.callexWeeklyProfitUsdt, 150);
  assert.equal(week3.callexWeeklyTotalProfitUsdt, 1350, 'week 1 + week 2 + week 3 = $1350');
});

test('integration: live Callex snapshot updates deposit/balance only and preserves weekly profit', () => {
  resetStaging();
  addUser({
    id: 'TST-LIVE',
    email: 'live@staging.test',
    profitUsdt: 1100,
    totalEarningsUsdt: 42,
    volumeUsdt: 500,
    callexDepositsUsdt: 500,
    callexCopyProfitUsdt: 1100,
    callexCumulativeProfitUsdt: 1100,
    callexTotalBalanceUsdt: 1600,
    callexLastPeriodKey: PERIOD,
    callexPrevCumulativeUsdt: 1100,
    callexWeekProfitUsdt: 1100,
    callexWeekKey: '2000-W01',
    callexWeeklyProfitUsdt: 500,
    callexWeeklyTotalProfitUsdt: 1100,
    callexSyncedAt: '2027-01-01T00:00:00.000Z'
  });

  const live = repo.applyCallexLiveSnapshot('live@staging.test', {
    total_deposits: 750,
    total_balance: 5000,
    registered: true,
    syncedAt: '2027-01-02T00:00:00.000Z'
  })!;
  assert.equal(live.callexDepositsUsdt, 750, 'deposit updates live');
  assert.equal(live.volumeUsdt, 750, 'volume mirrors the live deposit');
  assert.equal(live.callexTotalBalanceUsdt, 5000, 'account balance updates live');
  assert.equal(live.callexSyncedAt, '2027-01-02T00:00:00.000Z');
  assert.equal(live.callexCopyProfitUsdt, 1100, 'copy-trading profit stays at the weekly-synced value');
  assert.equal(live.callexCumulativeProfitUsdt, 1100);
  assert.equal(live.callexWeekProfitUsdt, 1100, 'monthly commission basis untouched');
  assert.equal(live.profitUsdt, 1100);
  assert.equal(live.callexWeeklyProfitUsdt, 500, 'current-week profit untouched');
  assert.equal(live.callexWeeklyTotalProfitUsdt, 1100, 'cumulative weekly profit untouched');
  assert.equal(live.totalEarningsUsdt, 42, 'commissions untouched');

  const unlinked = repo.applyCallexLiveSnapshot('live@staging.test', {
    total_deposits: 0,
    total_balance: 0,
    registered: false,
    syncedAt: '2027-01-03T00:00:00.000Z'
  })!;
  assert.equal(unlinked.callexDepositsUsdt, 750, 'an unregistered lookup never zeros stored deposits');
  assert.equal(unlinked.callexTotalBalanceUsdt, 5000);
  assert.equal(unlinked.callexCopyProfitUsdt, 1100);
});

// ============================================================
// 4. Rank qualification — management-approval workflow + engine cap
// ============================================================
test('integration: an unapproved Leader is capped (pool split) until management approves', () => {
  resetStaging();
  // L1 would be Leader (30 pts) but needs management approval; L2 is an
  // already-qualified Senior Manager (20 pts). P1 produces the eligible profit.
  addUser({ id: 'TST-L1', email: 'l1@staging.test', rank: 'راهبر (Leader)' });
  repo.setRankOverride('TST-L1', 'rank_leader', 'test-admin@tgex.test');
  addUser({ id: 'TST-L2', email: 'l2@staging.test', rank: 'مدیر ارشد (Senior Manager)' });
  repo.setRankOverride('TST-L2', 'rank_senior_manager', 'test-admin@tgex.test');
  addUser({ id: 'TST-P1', email: 'p1@staging.test', sponsorId: 'TST-L1', placementParentId: 'TST-L1', rank: 'استارتر (Starter)', profitUsdt: 1000 });

  repo.recalculateAllNetworkEarnings();
  const poolOf = (id: string) => {
    const rows = ledgerRows().filter(r => r.beneficiary_id === id && r.source_type === 'leadership_pool');
    return rows.reduce((a, r) => a + r.amount_usdt, 0);
  };
  // Pool = 3% of 1000 = 30. Capped: L1(20) & L2(20) => 15 / 15.
  assert.equal(poolOf('TST-L1'), 15);
  assert.equal(poolOf('TST-L2'), 15);

  // Authorized admin grants the Leader qualification.
  const rec = repo.recordRankApproval({ userId: 'TST-L1', rankId: 'rank_leader', status: 'approved' }, 'admin@tgex.test');
  assert.equal(rec.status, 'approved');
  assert.equal(rec.approvedBy, 'admin@tgex.test');
  assert.ok(rec.approvedAt, 'the decision timestamp must be recorded');

  repo.recalculateAllNetworkEarnings();
  // Now L1(30) & L2(20) => 18 / 12.
  assert.equal(poolOf('TST-L1'), 18);
  assert.equal(poolOf('TST-L2'), 12);
});

test('integration: a rejected approval record does not unlock the capped rank', () => {
  resetStaging();
  addUser({ id: 'TST-L1', email: 'l1@staging.test', rank: 'راهبر (Leader)' });
  repo.setRankOverride('TST-L1', 'rank_leader', 'test-admin@tgex.test');
  addUser({ id: 'TST-L2', email: 'l2@staging.test', rank: 'مدیر ارشد (Senior Manager)' });
  repo.setRankOverride('TST-L2', 'rank_senior_manager', 'test-admin@tgex.test');
  addUser({ id: 'TST-P1', email: 'p1@staging.test', sponsorId: 'TST-L1', placementParentId: 'TST-L1', profitUsdt: 1000 });

  repo.recordRankApproval({ userId: 'TST-L1', rankId: 'rank_leader', status: 'rejected' }, 'admin@tgex.test');
  repo.recalculateAllNetworkEarnings();

  const poolOf = (id: string) => ledgerRows()
    .filter(r => r.beneficiary_id === id && r.source_type === 'leadership_pool')
    .reduce((a, r) => a + r.amount_usdt, 0);
  assert.equal(poolOf('TST-L1'), 15, 'a rejected leader stays capped at Senior Manager points');

  const records = repo.getRankApprovalRecords();
  assert.equal(records.filter(r => r.userId === 'TST-L1').length, 1);
  assert.equal(records[0].status, 'rejected');
});

test('integration: approvals are persisted and the latest decision wins', () => {
  resetStaging();
  addUser({ id: 'TST-L1', email: 'l1@staging.test', rank: 'راهبر (Leader)' });

  repo.recordRankApproval({ userId: 'TST-L1', rankId: 'rank_leader', status: 'approved' }, 'admin-a@tgex.test');
  repo.recordRankApproval({ userId: 'TST-L1', rankId: 'rank_leader', status: 'rejected' }, 'admin-b@tgex.test');

  const current = repo.getRankApprovalRecords().filter(r => r.userId === 'TST-L1' && !r.id.includes('superseded'));
  assert.equal(current.length, 1, 'exactly one current decision per (user, rank)');
  assert.equal(current[0].status, 'rejected');
  assert.equal(current[0].approvedBy, 'admin-b@tgex.test');

  // The superseded decision is retained for the audit trail.
  const superseded = repo.getRankApprovalRecords().filter(r => r.userId === 'TST-L1' && r.id.includes('superseded'));
  assert.equal(superseded.length, 1);
  assert.equal(superseded[0].status, 'approved');

  // Persistence: the record survives a fresh read from the documents store.
  const raw = repo.getAllDocuments()[repo.RANK_APPROVALS_DOC_KEY];
  assert.ok(raw && Array.isArray(raw.records));
});

// ============================================================
// 5. Sponsor / Placement / Spillover — the actual registration resolution
//    (authService.register -> databaseService.resolveSponsorAndPlacement)
// ============================================================
test('integration: referral 1..20 are placed directly under the sponsor (sponsor preserved)', () => {
  resetStaging();
  const sponsor = addUser({ id: 'TST-S', rank: 'مدیر ارشد (Senior Manager)' });
  for (let i = 1; i <= 19; i++) addUser({ id: `TST-C${i}`, sponsorId: 'TST-S', placementParentId: 'TST-S' });

  const roster = repo.getAllUsers() as any[];
  const resolved = databaseService.resolveSponsorAndPlacement('TST-S', undefined, roster);
  assert.equal(resolved.sponsorId, 'TST-S');
  assert.equal(resolved.placementParentId, 'TST-S', 'with a free frontline slot the new node sits under the sponsor');
});

test('integration: the 21st referral is placed by spillover but keeps the real sponsor', () => {
  resetStaging();
  addUser({ id: 'TST-S', rank: 'مدیر ارشد (Senior Manager)' });
  for (let i = 1; i <= 20; i++) addUser({ id: `TST-C${i}`, sponsorId: 'TST-S', placementParentId: 'TST-S' });

  const roster = repo.getAllUsers() as any[];
  const resolved = databaseService.resolveSponsorAndPlacement('TST-S', undefined, roster);

  assert.equal(resolved.sponsorId, 'TST-S', 'spillover must never rewrite the permanent sponsor');
  assert.equal(engine.getPlacementChildren(roster as any, 'TST-S').length, 20, 'the sponsor frontline stays capped at 20');
  assert.notEqual(resolved.placementParentId, 'TST-S', 'the 21st referral must spill over below the frontline');
  assert.equal(resolved.placementParentId, 'TST-C1', 'spillover picks the first descendant with a free slot');

  // Persist exactly as registration does, then read back.
  const r21 = repo.upsertUser({
    id: 'TST-R21',
    email: 'r21@staging.test',
    fullName: 'TST-R21',
    username: 'TST-R21',
    sponsorId: resolved.sponsorId,
    placementParentId: resolved.placementParentId,
    placementStatus: 'ACTIVE',
    placementOffset: 1,
    rank: 'استارتر (Starter)',
    kycStatus: 'approved',
    accountStatus: 'active'
  }, { trustedPlacementWrite: true });
  assert.equal(r21.sponsorId, 'TST-S', 'sponsorId must be persisted unchanged');
  assert.equal(r21.placementParentId, 'TST-C1', 'placementParentId must be persisted as the spillover target');

  // Direct (sponsor) tree and structural (placement) tree must stay separate.
  const after = repo.getAllUsers() as any[];
  assert.ok(engine.getDirectReferrals(after as any, 'TST-S').some(u => u.id === 'TST-R21'), 'the 21st referral is still S direct referral');
  assert.ok(engine.collectPlacementSubtree(after as any, 'TST-C1').some(u => u.id === 'TST-R21'), 'and it sits in C1 structural subtree');
  // C1 is NOT the sponsor of R21.
  assert.equal(engine.getDirectReferrals(after as any, 'TST-C1').some(u => u.id === 'TST-R21'), false);
});

test('integration: the 22nd referral spills over past a full leg', () => {
  resetStaging();
  addUser({ id: 'TST-S', rank: 'مدیر ارشد (Senior Manager)' });
  for (let i = 1; i <= 20; i++) addUser({ id: `TST-C${i}`, sponsorId: 'TST-S', placementParentId: 'TST-S' });
  // Fill C1 completely so spillover must move on to C2.
  for (let j = 1; j <= 20; j++) addUser({ id: `TST-C1x${j}`, sponsorId: 'TST-S', placementParentId: 'TST-C1' });

  const roster = repo.getAllUsers() as any[];
  const resolved = databaseService.resolveSponsorAndPlacement('TST-S', undefined, roster);
  assert.equal(resolved.sponsorId, 'TST-S');
  assert.equal(resolved.placementParentId, 'TST-C2', 'spillover skips the full C1 leg and lands in C2');
});

test('integration: anonymous registration (no referral code) falls back to the root sponsor', () => {
  resetStaging();
  addUser({ id: 'DX-482917', rank: 'مدیر ارشد (Senior Manager)' });
  const roster = repo.getAllUsers() as any[];
  const resolved = databaseService.resolveSponsorAndPlacement(undefined, undefined, roster);
  assert.equal(resolved.sponsorId, 'DX-482917');
});

test('integration: registering the same referral twice never creates a duplicate', () => {
  resetStaging();
  addUser({ id: 'TST-S', rank: 'مدیر ارشد (Senior Manager)' });
  const payload = {
    id: 'TST-DUP',
    email: 'dup@staging.test',
    fullName: 'TST-DUP',
    username: 'TST-DUP',
    sponsorId: 'TST-S',
    placementParentId: 'TST-S',
    placementStatus: 'ACTIVE' as const,
    placementOffset: 1,
    rank: 'استارتر (Starter)',
    kycStatus: 'approved' as const,
    accountStatus: 'active' as const
  };
  repo.upsertUser(payload, { trustedPlacementWrite: true });
  repo.upsertUser({ ...payload, fullName: 'TST-DUP UPDATED' }, { trustedPlacementWrite: true });

  const rows = repo.getAllUsers().filter(u => u.id === 'TST-DUP');
  assert.equal(rows.length, 1, 'upsert must never duplicate a user row');
  assert.equal(rows[0].fullName, 'TST-DUP UPDATED');
  assert.equal(rows[0].sponsorId, 'TST-S', 'the sponsor must not be rewritten by a re-upsert');
});

// ============================================================
// 6. The real HTTP router path (registration upsert + Callex resolution)
// ============================================================
test('integration: the DB router serves registration, spillover and Callex resolution over HTTP', async () => {
  resetStaging();
  addUser({ id: 'TST-S', rank: 'مدیر ارشد (Senior Manager)' });
  for (let i = 1; i <= 20; i++) addUser({ id: `TST-C${i}`, sponsorId: 'TST-S', placementParentId: 'TST-S' });

  const app = express();
  app.use(express.json());
  app.use('/api/db', createDbRouter({
    verifyAdmin: (req) => (req.headers.authorization === 'Bearer admin-token' ? { sub: 'admin@tgex.test', role: 'super_admin' } : null)
  }));
  const server = app.listen(0);
  const port = (server.address() as any).port;
  const base = `http://127.0.0.1:${port}/api/db`;
  const adminHeaders = { 'Content-Type': 'application/json', Authorization: 'Bearer admin-token' };

  try {
    // Registration through POST /users (admin-authorized): the sponsor relationship
    // is stored, but placement fields supplied by the client are IGNORED (protected
    // fields) and the new member enters PENDING_PLACEMENT until the sponsor assigns
    // a seat. The same endpoint now requires admin authorization (S-1).
    const noAuthRes = await fetch(`${base}/users`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: 'TST-HTTP21', email: 'http21@staging.test' })
    });
    assert.equal(noAuthRes.status, 401);
    const roster = repo.getAllUsers() as any[];
    const resolved = databaseService.resolveSponsorAndPlacement('TST-S', undefined, roster);
    const postRes = await fetch(`${base}/users`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        id: 'TST-HTTP21',
        email: 'http21@staging.test',
        fullName: 'TST-HTTP21',
        username: 'TST-HTTP21',
        sponsorId: resolved.sponsorId,
        placementParentId: resolved.placementParentId
      })
    });
    assert.equal(postRes.status, 200);
    const postBody: any = await postRes.json();
    assert.equal(postBody.success, true);
    assert.equal(postBody.data.sponsorId, 'TST-S');
    assert.equal(postBody.data.placementParentId, '', 'client-supplied placementParentId must be ignored');
    assert.equal(postBody.data.placementStatus, 'PENDING_PLACEMENT', 'new members enter PENDING_PLACEMENT');
    assert.equal(postBody.data.placementDepth, null);

    // The persisted user is visible through GET /users/:id.
    const getRes = await fetch(`${base}/users/TST-HTTP21`, { headers: adminHeaders });
    const getBody: any = await getRes.json();
    assert.equal(getBody.data.id, 'TST-HTTP21');
    assert.equal(getBody.data.sponsorId, 'TST-S');
    assert.equal(getBody.data.placementStatus, 'PENDING_PLACEMENT');

    // Callex pending-review resolution is exposed on the router (admin only).
    addUser({ id: 'TST-U9', email: 'u9@staging.test', callexLastPeriodKey: TWO_MONTHS_AGO, callexPrevCumulativeUsdt: 1000 });
    repo.applyCallexSummary('u9@staging.test', { total_deposits: 0, total_copytrade_profit: 1600 });
    const resolveRes = await fetch(`${base}/callex/resolve-pending`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ email: 'u9@staging.test', action: 'accept' })
    });
    assert.equal(resolveRes.status, 200);
    const resolveBody: any = await resolveRes.json();
    assert.equal(resolveBody.data.callexPendingReviewProfitUsdt, 0);
    assert.equal(resolveBody.data.callexWeekProfitUsdt, 600);

    // A malformed action is rejected.
    const badRes = await fetch(`${base}/callex/resolve-pending`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({ email: 'u9@staging.test', action: 'nonsense' })
    });
    assert.equal(badRes.status, 400);
  } finally {
    server.close();
  }
});

// ============================================================
// 7. Admin "branch & network earnings" table (pure join + engine totals)
// ============================================================
test('integration: network-earnings table reports branch depth, subtree size and per-member commission', () => {
  resetStaging();
  // Placement (structural branch): ROOT → A → B → C
  // Sponsor (permanent referral): ROOT→A, ROOT→B, A→C
  const root = addUser({ id: 'TST-ROOT' });
  const a = addUser({ id: 'TST-A', sponsorId: 'TST-ROOT', placementParentId: 'TST-ROOT', profitUsdt: 1000 });
  const b = addUser({ id: 'TST-B', sponsorId: 'TST-ROOT', placementParentId: 'TST-A', profitUsdt: 400 });
  const c = addUser({ id: 'TST-C', sponsorId: 'TST-A', placementParentId: 'TST-B', profitUsdt: 200 });

  const users = [root, a, b, c];
  const config = {
    levels: LEVEL_COMMISSION_RATES.map(l => ({
      levelNumber: l.levelNumber,
      letter: l.letter,
      rate: l.rate,
      tierGroup: l.tierGroup,
      req: l.req
    })),
    unlockedSpanFor: () => 20,
    leadershipPointsFor: () => 20
  };
  const result = engine.computeSystemCommissions(users, config as any);
  const rows = buildNetworkEarningsRows(users, result);
  const byId = new Map(rows.map(r => [r.id, r]));

  // Structural depth follows the PLACEMENT tree.
  assert.equal(byId.get('TST-ROOT')!.depth, 0);
  assert.equal(byId.get('TST-A')!.depth, 1);
  assert.equal(byId.get('TST-B')!.depth, 2);
  assert.equal(byId.get('TST-C')!.depth, 3);

  // Subtree (branch) sizes.
  assert.equal(byId.get('TST-ROOT')!.networkSize, 3);
  assert.equal(byId.get('TST-A')!.networkSize, 2);
  assert.equal(byId.get('TST-B')!.networkSize, 1);
  assert.equal(byId.get('TST-C')!.networkSize, 0);

  // Direct referrals follow the SPONSOR tree, independent of placement.
  assert.equal(byId.get('TST-ROOT')!.directReferralsCount, 2);
  assert.equal(byId.get('TST-A')!.directReferralsCount, 1);

  // Sponsor is preserved and stays separate from the placement parent.
  assert.equal(byId.get('TST-B')!.sponsorId, 'TST-ROOT');
  assert.equal(byId.get('TST-B')!.placementParentId, 'TST-A');

  // Direct commission follows the REAL sponsor: A sponsors C → 3% of 200 = 6.
  assert.equal(byId.get('TST-A')!.directCommissionUsdt, 6);
  // ROOT directly sponsors A (1000) + B (400) → 3% = 42.
  assert.equal(byId.get('TST-ROOT')!.directCommissionUsdt, 42);

  // The table's per-member numbers exactly equal the engine's per-user result.
  for (const u of users) {
    const c2 = result.users.get(u.id)!;
    assert.equal(byId.get(u.id)!.totalCommissionUsdt, c2.totalCommissionUsdt);
    assert.equal(byId.get(u.id)!.matrixCommissionUsdt, c2.matrixCommissionUsdt);
    assert.equal(byId.get(u.id)!.leadershipPoolUsdt, c2.leadershipPoolUsdt);
  }
  assert.ok(byId.get('TST-ROOT')!.matrixCommissionUsdt > 0, 'the root must earn matrix commission from its downline');
});

// ============================================================
// 8. Client ↔ Server parity + relational eligibility guards
// ============================================================
test('integration: client databaseService mirrors server management-approval cap and relational eligibility', () => {
  resetStaging();
  // Leader without management approval (capped to Senior Manager = 20 pts),
  // Senior Manager (20 pts), one eligible direct (+1000 profit), one pending KYC direct (+500), one negative profit direct (-200).
  const l1 = addUser({ id: 'TST-CL1', rank: 'راهبر (Leader)' });
  repo.setRankOverride('TST-CL1', 'rank_leader', 'test-admin@tgex.test');
  const sm = addUser({ id: 'TST-SM1', rank: 'مدیر ارشد (Senior Manager)' });
  repo.setRankOverride('TST-SM1', 'rank_senior_manager', 'test-admin@tgex.test');
  const okChild = addUser({ id: 'TST-OK', sponsorId: 'TST-CL1', placementParentId: 'TST-CL1', profitUsdt: 1000 });
  const pendingChild = repo.upsertUser({
    id: 'TST-PEND',
    email: 'pend@staging.test',
    fullName: 'TST-PEND',
    username: 'TST-PEND',
    sponsorId: 'TST-CL1',
    placementParentId: 'TST-CL1',
    placementStatus: 'ACTIVE',
    placementOffset: 1,
    rank: 'استارتر (Starter)',
    kycStatus: 'pending',
    accountStatus: 'active',
    profitUsdt: 500
  }, { trustedPlacementWrite: true });
  const negChild = addUser({ id: 'TST-NEG', sponsorId: 'TST-CL1', placementParentId: 'TST-CL1', profitUsdt: -200 });

  repo.recalculateAllNetworkEarnings();
  const serverCL1 = repo.getUserById('TST-CL1')!;
  const serverSM1 = repo.getUserById('TST-SM1')!;

  // Hydrate client cache from server snapshot with totalEarningsUsdt zeroed out to prove live client computation matches server.
  const snap = repo.getSnapshot();
  hydrateDatabaseFromSnapshot({
    ...snap,
    users: snap.users.map((u: any) => ({ ...u, totalEarningsUsdt: 0, currentMonthEarningsUsdt: 0 }))
  });

  const rel = databaseService.getUserRelationalData('TST-CL1')!;
  const relSM = databaseService.getUserRelationalData('TST-SM1')!;
  // Both server and client cap unapproved Leader CL1 to 20 pts => 15.00 pool split with SM1 (20:20 of 30.00 pool),
  // plus 30.00 direct (only okChild) + 30.00 matrix (only okChild) = 75.00.
  assert.equal(serverCL1.totalEarningsUsdt, 75);
  assert.equal(rel.totalEarningsUsdt, serverCL1.totalEarningsUsdt);
  assert.equal(relSM.totalEarningsUsdt, serverSM1.totalEarningsUsdt);

  // Direct referrals dashboard must return 0 for pending KYC and negative profit children.
  const directs = databaseService.getDirectReferralsForDashboard('TST-CL1');
  assert.equal(directs.find(d => d.id === 'TST-OK')!.commissionEarnedUsdt, 30);
  assert.equal(directs.find(d => d.id === 'TST-PEND')!.commissionEarnedUsdt, 0);
  assert.equal(directs.find(d => d.id === 'TST-NEG')!.commissionEarnedUsdt, 0);

  // Granting management approval updates both server and client identically (30:20 of 30.00 pool => 18.00 vs 12.00).
  repo.recordRankApproval({ userId: 'TST-CL1', rankId: 'rank_leader', status: 'approved' }, 'admin@tgex.test');
  repo.recalculateAllNetworkEarnings();
  hydrateDatabaseFromSnapshot(repo.getSnapshot());
  assert.equal(repo.getUserById('TST-CL1')!.totalEarningsUsdt, 78);
  assert.equal(databaseService.getUserRelationalData('TST-CL1')!.totalEarningsUsdt, 78);
  assert.equal(databaseService.getUserRelationalData('TST-SM1')!.totalEarningsUsdt, 12);
});

test('integration: legacy policy (sponsor chain + compression + roll-up) still sums identically in ledger and user totals', () => {
  resetStaging();
  // Explicitly select the legacy interpretation for this scenario — compression
  // and roll-up are configurable flags, never silently implied.
  repo.setMatrixPolicy({ basis: 'sponsor', compression: true, rollUp: true });
  // ROOT (Senior Manager -> 20 lvls, 20 pts) -> INACT (pending, compressed) -> ST1 (Starter, 3 lvls) -> M1 (Starter) -> M2 (Starter) -> LEAF ($1000 profit)
  addUser({ id: 'TST-ROOT', rank: 'مدیر ارشد (Senior Manager)' });
  repo.setRankOverride('TST-ROOT', 'rank_senior_manager', 'test-admin@tgex.test');
  repo.upsertUser({
    id: 'TST-INACT',
    email: 'inact@staging.test',
    fullName: 'TST-INACT',
    username: 'TST-INACT',
    sponsorId: 'TST-ROOT',
    placementParentId: 'TST-ROOT',
    placementStatus: 'ACTIVE',
    placementOffset: 1,
    rank: 'استارتر (Starter)',
    kycStatus: 'pending',
    accountStatus: 'active',
    profitUsdt: 0
  }, { trustedPlacementWrite: true });
  addUser({ id: 'TST-ST1', sponsorId: 'TST-INACT', placementParentId: 'TST-INACT', rank: 'استارتر (Starter)' });
  addUser({ id: 'TST-M1', sponsorId: 'TST-ST1', placementParentId: 'TST-ST1', rank: 'استارتر (Starter)' });
  addUser({ id: 'TST-M2', sponsorId: 'TST-M1', placementParentId: 'TST-M1', rank: 'استارتر (Starter)' });
  addUser({ id: 'TST-LEAF', sponsorId: 'TST-M2', placementParentId: 'TST-M2', rank: 'استارتر (Starter)', profitUsdt: 1000 });

  repo.recalculateAllNetworkEarnings();

  const rootUser = repo.getUserById('TST-ROOT')!;
  const m2User = repo.getUserById('TST-M2')!;
  const m1User = repo.getUserById('TST-M1')!;
  const st1User = repo.getUserById('TST-ST1')!;
  const rows = ledgerRows();
  const ledgerSumFor = (id: string) =>
    Math.round(rows.filter(r => r.beneficiary_id === id).reduce((a, r) => a + r.amount_usdt, 0) * 100) / 100;

  // LEAF ($1000): M2 gets 3% direct ($30) + 3% L1 ($30) = 60; M1 gets 2% L2 ($20); ST1 gets 1.6% L3 ($16); ROOT gets 1.2% L4 ($12) + 3% pool ($30) = 42.
  assert.equal(m2User.totalEarningsUsdt, 60);
  assert.equal(m1User.totalEarningsUsdt, 20);
  assert.equal(st1User.totalEarningsUsdt, 16);
  assert.equal(rootUser.totalEarningsUsdt, 42);
  assert.equal(ledgerSumFor('TST-M2'), 60);
  assert.equal(ledgerSumFor('TST-M1'), 20);
  assert.equal(ledgerSumFor('TST-ST1'), 16);
  assert.equal(ledgerSumFor('TST-ROOT'), 42);
});


