// ============================================================
// TGEX — Positioning model unit tests (pure helpers + placement-based matrix).
// Run: npx tsx --test src/services/db/positioning.test.ts
// ============================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  positionLabelFromNumber,
  positionNumberFromLabel,
  computePlacementDepths,
  getPlacementAncestors,
  validatePlacementTree,
  normalizeMatrixPolicy,
  matrixPolicyFromSettings,
  matrixPolicyToSettings,
  PLACEMENT_MATRIX_POLICY,
  LEGACY_MATRIX_POLICY,
  type PlacementRef
} from './positioning';
import {
  computeSystemCommissions,
  computeUserNetwork,
  evaluateAllDynamicRanks,
  evaluateArticle16UserStatus,
  type EngineConfig,
  type EngineUser
} from './commissionEngine';
import { LEVEL_COMMISSION_RATES } from './databaseService';

const LEVELS = LEVEL_COMMISSION_RATES.map(l => ({
  levelNumber: l.levelNumber,
  letter: l.letter,
  rate: l.rate,
  tierGroup: l.tierGroup,
  req: l.req
}));

function u(id: string, patch: Partial<EngineUser> = {}): EngineUser {
  return {
    id,
    fullName: id,
    username: id,
    email: `${id.toLowerCase()}@pos.test`,
    sponsorId: '',
    sponsorName: '',
    placementParentId: '',
    placementOffset: 1,
    placementStatus: 'ACTIVE',
    rank: 'Starter',
    level: '',
    accountStatus: 'active',
    profitUsdt: 0,
    volumeUsdt: 100,
    activeCapitalUsdt: 100,
    ...patch
  };
}

const PLACEMENT_POLICY_CONFIG = (spanFor?: (u: EngineUser) => number): EngineConfig => ({
  levels: LEVELS,
  unlockedSpanFor: (x) => (spanFor ? spanFor(x) : 20),
  leadershipPointsFor: () => 0,
  matrixPolicy: { ...PLACEMENT_MATRIX_POLICY }
});

// ------------------------------------------------------------
// Labels & policy
// ------------------------------------------------------------
test('position labels: Excel-style sequence 1=A … 26=Z, 27=AA, 52=AZ, 53=BA', () => {
  assert.equal(positionLabelFromNumber(1), 'A');
  assert.equal(positionLabelFromNumber(2), 'B');
  assert.equal(positionLabelFromNumber(25), 'Y');
  assert.equal(positionLabelFromNumber(26), 'Z');
  assert.equal(positionLabelFromNumber(27), 'AA');
  assert.equal(positionLabelFromNumber(28), 'AB');
  assert.equal(positionLabelFromNumber(29), 'AC');
  assert.equal(positionLabelFromNumber(30), 'AD');
  assert.equal(positionLabelFromNumber(36), 'AJ');
  assert.equal(positionLabelFromNumber(52), 'AZ');
  assert.equal(positionLabelFromNumber(53), 'BA');
  assert.equal(positionLabelFromNumber(0), '');
  assert.equal(positionNumberFromLabel('A'), 1);
  assert.equal(positionNumberFromLabel('Z'), 26);
  assert.equal(positionNumberFromLabel('AA'), 27);
  assert.equal(positionNumberFromLabel('BA'), 53);
  for (const n of [1, 20, 26, 27, 52, 53, 100, 702, 703, 1000]) {
    assert.equal(positionNumberFromLabel(positionLabelFromNumber(n)), n);
  }
});

test('matrix policy: settings round-trip and normalization', () => {
  const settings = matrixPolicyToSettings(PLACEMENT_MATRIX_POLICY);
  const back = matrixPolicyFromSettings(settings);
  assert.deepEqual(back, PLACEMENT_MATRIX_POLICY);
  const legacy = matrixPolicyFromSettings(matrixPolicyToSettings(LEGACY_MATRIX_POLICY));
  assert.deepEqual(legacy, LEGACY_MATRIX_POLICY);
  const norm = normalizeMatrixPolicy({ basis: 'nonsense' as any, windowLevels: 0 });
  assert.equal(norm.basis, 'sponsor');
  assert.equal(norm.windowLevels, 20);
});

// ------------------------------------------------------------
// Placement depth / ancestry (weighted)
// ------------------------------------------------------------
test('placement depth: weighted offsets accumulate along the placement path', () => {
  const users: PlacementRef[] = [
    { id: 'A', placementParentId: '', placementOffset: 1 },
    { id: 'B', placementParentId: 'A', placementOffset: 15 },
    { id: 'C', placementParentId: 'B', placementOffset: 1 },
    { id: 'D', placementParentId: 'B', placementOffset: 6 }
  ];
  const depths = computePlacementDepths(users);
  assert.equal(depths.get('A'), 0);
  assert.equal(depths.get('B'), 15);
  assert.equal(depths.get('C'), 16);
  assert.equal(depths.get('D'), 21);
});

test('placement ancestors: local level relative to each ancestor (15 + 1 = 16, 15 + 6 = 21)', () => {
  const users: PlacementRef[] = [
    { id: 'A', placementParentId: '', placementOffset: 1 },
    { id: 'B', placementParentId: 'A', placementOffset: 15 },
    { id: 'C', placementParentId: 'B', placementOffset: 1 },
    { id: 'D', placementParentId: 'B', placementOffset: 6 }
  ];
  const cAnc = getPlacementAncestors(users, 'C', 20);
  assert.deepEqual(cAnc.map(a => [a.ancestor.id, a.level]), [['B', 1], ['A', 16]]);
  const dAnc = getPlacementAncestors(users, 'D', 20);
  assert.deepEqual(dAnc.map(a => [a.ancestor.id, a.level]), [['B', 6]], 'A at level 21 is outside the 20-level window');
});

test('placement validation: cycles and orphan parents are reported, not repaired', () => {
  const cyclic: PlacementRef[] = [
    { id: 'X', placementParentId: 'Y' },
    { id: 'Y', placementParentId: 'X' },
    { id: 'Z', placementParentId: 'MISSING' }
  ];
  const res = validatePlacementTree(cyclic);
  assert.equal(res.valid, false);
  assert.ok(res.cycles.includes('X'));
  assert.ok(res.orphanParents.some(o => o.userId === 'Z' && o.parentId === 'MISSING'));
});

// ------------------------------------------------------------
// Pending placement
// ------------------------------------------------------------
test('pending placement: a pending member is not eligible, generates and receives nothing', () => {
  const a = u('A', { rank: 'Senior Manager' });
  const p = u('P', { sponsorId: 'A', placementParentId: '', placementStatus: 'PENDING_PLACEMENT', profitUsdt: 1000 });
  const res = computeSystemCommissions([a, p], PLACEMENT_POLICY_CONFIG(() => 20));
  assert.equal(res.users.get('P')!.eligible, false);
  assert.equal(res.users.get('P')!.totalCommissionUsdt, 0, 'pending member receives nothing');
  assert.equal(res.users.get('A')!.matrixCommissionUsdt, 0, 'a pending member contributes no matrix base');
  assert.equal(res.users.get('A')!.directCommissionUsdt, 0, 'P is A\'s direct referral but is pending → no direct bonus');
  assert.equal(res.totalEligibleProfitUsdt, 0, 'pending profit is excluded from the commissionable base');
  assert.equal(evaluateArticle16UserStatus(p).reason, 'pending_placement');
  const ranks = evaluateAllDynamicRanks([a, p]);
  assert.equal(ranks.get('P')!.unlockedSpan, 0);
});

test('pending placement: pending members never count toward rank legs or AUM', () => {
  const root = u('R0', { rank: 'مدیر ارشد (Senior Manager)' });
  const leg1 = u('L1', { sponsorId: 'R0', placementParentId: 'R0', rank: 'استیجر (Stager)' });
  const leg2 = u('L2', { sponsorId: 'R0', placementParentId: 'R0', placementStatus: 'PENDING_PLACEMENT', rank: 'استیجر (Stager)', volumeUsdt: 5_000_000 });
  const ranks = evaluateAllDynamicRanks([root, leg1, leg2]);
  const r = ranks.get('R0')!;
  assert.equal(r.teamAumUsdt, 100, 'only the placed leg contributes AUM (100), not the pending member\'s 5,000,000');
});

// ------------------------------------------------------------
// Placement-based matrix: independent 20-level windows
// ------------------------------------------------------------
test('matrix follows placement: A→B(level 15)→C(local 1): C is global 16 for A and local 1 for B', () => {
  const A = u('A', { rank: 'Senior Manager' });
  const B = u('B', { sponsorId: 'A', placementParentId: 'A', placementOffset: 15, rank: 'مشاور (Advisor)', profitUsdt: 0 });
  const C = u('C', { sponsorId: 'B', placementParentId: 'B', placementOffset: 1, profitUsdt: 1000 });
  const res = computeSystemCommissions([A, B, C], PLACEMENT_POLICY_CONFIG());

  // B is C's sponsor (direct 3%) AND its level-1 placement ancestor (matrix L1 3%).
  assert.equal(res.users.get('B')!.directCommissionUsdt, 30);
  assert.equal(res.users.get('B')!.matrixCommissionUsdt, 30);
  // A sits 16 levels above C on the placement path → L16 rate (0.2%).
  assert.equal(res.users.get('A')!.matrixCommissionUsdt, 2);
  const aL16 = res.users.get('A')!.network.levels.find(l => l.levelNumber === 16)!;
  assert.equal(aL16.users, 1);
  assert.equal(aL16.commissionEarnedUsdt, 2);
});

test('independent windows: D at global 21 is outside A\'s 20-level window but inside B\'s local level 6', () => {
  const A = u('A', { rank: 'Senior Manager' });
  const B = u('B', { sponsorId: 'A', placementParentId: 'A', placementOffset: 15, rank: 'مشاور (Advisor)' });
  const C = u('C', { sponsorId: 'B', placementParentId: 'B', placementOffset: 1, profitUsdt: 1000 });
  const D = u('D', { sponsorId: 'B', placementParentId: 'B', placementOffset: 6, profitUsdt: 1000 });
  const res = computeSystemCommissions([A, B, C, D], PLACEMENT_POLICY_CONFIG());

  // D: B earns local L6 (0.8% of 1000 = 8) + direct 3% (30); A earns NOTHING from D.
  const dEvents = res.matrixEvents.filter(e => e.sourceUserId === 'D');
  assert.deepEqual(dEvents.map(e => [e.recipientId, e.compressedLevel]), [['B', 6]]);
  assert.equal(dEvents[0].ratePercent, 0.8);
  assert.equal(dEvents[0].amountUsdt, 8);
  assert.equal(res.users.get('A')!.matrixCommissionUsdt, 2, 'A only earns L16 from C, never from D (level 21)');
  assert.equal(res.users.get('B')!.matrixCommissionUsdt, 38, '30 (C@L1) + 8 (D@L6)');
  assert.equal(res.users.get('B')!.directCommissionUsdt, 60, 'direct 3% stays on the sponsor relationship (C + D)');
  // D is still a member of the network — just outside A's window.
  assert.equal(res.users.get('A')!.network.totalDownlineCount, 2, 'B (L15) and C (L16) are in A\'s 20-level view; D at L21 is outside it');
  // B's own network sees D at local level 6.
  const bL6 = res.users.get('B')!.network.levels.find(l => l.levelNumber === 6)!;
  assert.equal(bL6.users, 1);
});

test('matrix follows placement, direct follows sponsor when the two trees diverge', () => {
  // A sponsors B and C; B is placed under A; C is placed under B.
  const A = u('A', { rank: 'Senior Manager' });
  const B = u('B', { sponsorId: 'A', placementParentId: 'A', placementOffset: 1, rank: 'مشاور (Advisor)' });
  const C = u('C', { sponsorId: 'A', placementParentId: 'B', placementOffset: 1, profitUsdt: 1000 });
  const res = computeSystemCommissions([A, B, C], PLACEMENT_POLICY_CONFIG());

  assert.equal(res.users.get('A')!.directCommissionUsdt, 30, 'direct 3% is paid to the real sponsor A');
  assert.equal(res.users.get('B')!.directCommissionUsdt, 0, 'B is not the sponsor');
  assert.equal(res.users.get('B')!.matrixCommissionUsdt, 30, 'B earns matrix L1 because C sits below B in the placement tree');
  assert.equal(res.users.get('A')!.matrixCommissionUsdt, 20, 'A earns matrix L2 (2%) via the placement path');
});

test('placement matrix: rank unlocked span still caps each beneficiary\'s own levels', () => {
  const A = u('A', { rank: 'Senior Manager' });
  const B = u('B', { sponsorId: 'A', placementParentId: 'A', placementOffset: 15, rank: 'استارتر (Starter)' }); // unlocks 3
  const C = u('C', { sponsorId: 'B', placementParentId: 'B', placementOffset: 1, profitUsdt: 1000 });
  const spanFor = (x: EngineUser) => (x.id === 'B' ? 3 : 20);
  const res = computeSystemCommissions([A, B, C], PLACEMENT_POLICY_CONFIG(spanFor));
  // B's local L1 is unlocked → 3% = 30. A's L16 is unlocked → 0.2% = 2.
  assert.equal(res.users.get('B')!.matrixCommissionUsdt, 30);
  assert.equal(res.users.get('A')!.matrixCommissionUsdt, 2);

  // Now a source at B's local level 6 (beyond B's 3 unlocked levels) with roll-up OFF:
  const D = u('D', { sponsorId: 'B', placementParentId: 'B', placementOffset: 6, profitUsdt: 1000 });
  const res2 = computeSystemCommissions([A, B, C, D], PLACEMENT_POLICY_CONFIG(spanFor));
  assert.equal(res2.users.get('B')!.matrixCommissionUsdt, 30, 'B does not earn D at L6 (locked by rank, no roll-up)');
  assert.ok(res2.unallocatedEvents.some(e => e.sourceUserId === 'D' && e.reason === 'no_upline_unlocked_level'));
});

test('placement matrix: weighted levels > 20 are labelled correctly and still capped at 20 for commission', () => {
  const A = u('A', { rank: 'Senior Manager' });
  const B = u('B', { sponsorId: 'A', placementParentId: 'A', placementOffset: 26, rank: 'مشاور (Advisor)' });
  const C = u('C', { sponsorId: 'B', placementParentId: 'B', placementOffset: 27, profitUsdt: 1000 });
  // depth B = 26 → label Z ; depth C = 53 → label BA
  const depths = computePlacementDepths([A, B, C]);
  assert.equal(depths.get('B'), 26);
  assert.equal(depths.get('C'), 53);
  assert.equal(positionLabelFromNumber(depths.get('C')!), 'BA');
  const res = computeSystemCommissions([A, B, C], PLACEMENT_POLICY_CONFIG());
  assert.equal(res.users.get('A')!.matrixCommissionUsdt, 0, 'C is 53 levels below A → outside the 20-level window');
  assert.equal(res.users.get('B')!.matrixCommissionUsdt, 0, 'C is 27 levels below B → outside the 20-level window');
  assert.equal(res.users.get('B')!.directCommissionUsdt, 30, 'direct commission is unaffected by the window');
});

test('placement matrix: 20% cap and cent precision are preserved', () => {
  const A = u('A', { rank: 'Senior Manager' });
  const chain: EngineUser[] = [A];
  for (let i = 1; i <= 22; i++) {
    chain.push(u(`U${i}`, { sponsorId: i === 1 ? 'A' : `U${i - 1}`, placementParentId: i === 1 ? 'A' : `U${i - 1}`, profitUsdt: 0 }));
  }
  chain[chain.length - 1].profitUsdt = 123.45;
  const res = computeSystemCommissions(chain, PLACEMENT_POLICY_CONFIG());
  assert.ok(res.totalMarketingPayoutUsdt <= res.marketingCapUsdt + 0.01);
  assert.equal(res.capApplied, false);
  // Every level row is rounded to cents and sums to the matrix total.
  const matrixSum = Array.from(res.users.values()).reduce((a, x) => a + x.matrixCommissionUsdt, 0);
  assert.equal(Math.round(matrixSum * 100), Math.round(res.totalMatrixUsdt * 100));
});

test('legacy sponsor policy remains available and unchanged', () => {
  const A = u('A', { rank: 'Senior Manager' });
  const B = u('B', { sponsorId: 'A', placementParentId: 'A', placementOffset: 1 });
  const C = u('C', { sponsorId: 'B', placementParentId: 'B', placementOffset: 1, profitUsdt: 1000 });
  const legacy = computeSystemCommissions([A, B, C], {
    levels: LEVELS,
    unlockedSpanFor: () => 20,
    leadershipPointsFor: () => 0,
    matrixPolicy: { ...LEGACY_MATRIX_POLICY }
  });
  assert.equal(legacy.users.get('B')!.matrixCommissionUsdt, 30);
  assert.equal(legacy.users.get('A')!.matrixCommissionUsdt, 20);
});

test('computeUserNetwork under placement policy: pending members never appear in any level', () => {
  const A = u('A', { rank: 'Senior Manager' });
  const B = u('B', { sponsorId: 'A', placementParentId: 'A', placementOffset: 1 });
  const P = u('P', { sponsorId: 'A', placementParentId: '', placementStatus: 'PENDING_PLACEMENT' });
  const net = computeUserNetwork(A, [A, B, P], PLACEMENT_POLICY_CONFIG());
  assert.equal(net.totalDownlineCount, 1);
  assert.equal(net.levels[0].members.length, 1);
  assert.equal(net.levels[0].members[0].id, 'B');
});
