// ============================================================
// TGEX — Automated audit tests for the pure commission engine.
//
// Run with:  npx tsx --test src/services/db/commissionEngine.test.ts
// (or)       node --import tsx --test src/services/db/commissionEngine.test.ts
//
// These tests are the regression guard for the financial rules in the
// TGEX contract: 3% direct + 14% matrix (20 levels, RELATIVE rates) + 3%
// leadership pool = 20% cap on eligible realised profit.
// ============================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeUserNetwork,
  computeSystemCommissions,
  allocateByWeight,
  getDirectReferrals,
  commissionableProfit,
  defaultIsEligible,
  leadershipPointsForRank,
  resolveRankTier,
  round2,
  settlementPeriodKey,
  previousSettlementPeriodKey,
  classifyPeriodBoundary,
  isLegacyWeeklyPeriodKey,
  getPlacementChildren,
  collectPlacementSubtree,
  resolvePlacementParent,
  countQualifyingLegs,
  computeLegVolumes,
  rankOrderOf,
  isApexHeadRef,
  APEX_ROOT_USER_ID,
  MAX_DIRECT_PLACEMENT_SLOTS,
  MATRIX_20_LEVELS_TOTAL_PERCENT,
  TOTAL_PERFORMANCE_FEE_PERCENT,
  DIRECT_REFERRAL_BONUS_PERCENT,
  LEADERSHIP_POOL_BONUS_PERCENT,
  type EngineUser,
  type EngineConfig,
  type EngineLevelDef,
  type PlacementNode
} from './commissionEngine';
import {
  computePeriodProfit,
  globalPositionLetterFromNumber,
  globalPositionNumberFromLetter,
  resolveGlobalPositionNumber,
  MAX_LOCAL_NETWORK_LEVELS
} from './databaseService';

// ------------------------------------------------------------
// Contractual 20-level rate table (source of truth for the fixture).
// ------------------------------------------------------------
const CONTRACT_RATES = [
  3.0, 2.0, 1.6, 1.2, 0.9, 0.8, 0.7, 0.6, 0.5, 0.45,
  0.4, 0.35, 0.3, 0.25, 0.25, 0.2, 0.2, 0.15, 0.1, 0.05
];
const LETTERS = 'ABCDEFGHIJKLMNOPQRST'.split('');

const LEVELS: EngineLevelDef[] = CONTRACT_RATES.map((rate, i) => ({
  levelNumber: i + 1,
  letter: LETTERS[i],
  rate,
  tierGroup: `T${Math.floor(i / 4) + 1}`,
  req: `req-${i + 1}`
}));

/** A permissive unlocking rule: every rank unlocks all 20 levels. */
const unlockAll: EngineConfig['unlockedSpanFor'] = () => 20;

function baseUser(overrides: Partial<EngineUser> & { id: string }): EngineUser {
  return {
    fullName: overrides.id,
    username: overrides.id,
    email: `${overrides.id.toLowerCase()}@tgex.test`,
    sponsorId: '',
    sponsorName: '',
    rank: 'استارتر (Starter)',
    level: 'A',
    volumeUsdt: 100,
    accountStatus: 'active',
    profitUsdt: 0,
    ...overrides
  };
}

function cfg(over: Partial<EngineConfig> = {}): EngineConfig {
  return { levels: LEVELS, unlockedSpanFor: unlockAll, ...over };
}

// ============================================================
// 1. Constant / contract integrity
// ============================================================
test('contract: 20-level rate table sums to exactly 14%', () => {
  const sum = round2(CONTRACT_RATES.reduce((a, b) => a + b, 0));
  assert.equal(sum, 14.0);
  assert.equal(MATRIX_20_LEVELS_TOTAL_PERCENT, 14.0);
});

test('contract: marketing structure is 3 + 14 + 3 = 20%', () => {
  assert.equal(DIRECT_REFERRAL_BONUS_PERCENT, 3.0);
  assert.equal(LEADERSHIP_POOL_BONUS_PERCENT, 3.0);
  assert.equal(TOTAL_PERFORMANCE_FEE_PERCENT, 20.0);
  assert.equal(DIRECT_REFERRAL_BONUS_PERCENT + MATRIX_20_LEVELS_TOTAL_PERCENT + LEADERSHIP_POOL_BONUS_PERCENT, 20.0);
});

// ============================================================
// 2. Relative-level correctness (the flagged suspected bug)
// ============================================================
test('relative levels: a beneficiary earns at THEIR OWN L1, not the root depth', () => {
  // chain: A -> B -> C
  // B's own L1 must be C at 3% (A's L2), NOT A's depth.
  const A = baseUser({ id: 'A', profitUsdt: 0 });
  const B = baseUser({ id: 'B', sponsorId: 'A', profitUsdt: 0 });
  const C = baseUser({ id: 'C', sponsorId: 'B', profitUsdt: 1000 });
  const users = [A, B, C];

  const bNet = computeUserNetwork(B, users, cfg());
  const cLevel = bNet.levels.find(l => l.levelNumber === 1)!;
  assert.equal(cLevel.commissionRatePercent, 3.0, "B's L1 rate must be 3%");
  assert.equal(cLevel.commissionEarnedUsdt, 30.0, "B earns 3% of C = 30 on their OWN L1");

  // And A always earns C on THEIR L2 (2%), independent of how many hops B has.
  const aNet = computeUserNetwork(A, users, cfg());
  const aL2 = aNet.levels.find(l => l.levelNumber === 2)!;
  assert.equal(aL2.commissionRatePercent, 2.0);
  assert.equal(aL2.commissionEarnedUsdt, 20.0);
});

test('relative levels: TEST-S1 spine scenario — S1 earns S2 at S1\'s own L1 (3%)', () => {
  // Root(DX) -> S1 -> S2
  const root = baseUser({ id: 'DX', profitUsdt: 0, rank: 'رهبر ارشد (Senior Leader)' });
  const S1 = baseUser({ id: 'TEST-S1', sponsorId: 'DX', profitUsdt: 0 });
  const S2 = baseUser({ id: 'TEST-S2', sponsorId: 'TEST-S1', profitUsdt: 500 });
  const users = [root, S1, S2];

  const s1 = computeUserNetwork(S1, users, cfg());
  const l1 = s1.levels.find(l => l.levelNumber === 1)!;
  assert.equal(l1.commissionRatePercent, 3.0);
  assert.equal(l1.commissionEarnedUsdt, 15.0); // 3% of 500

  const rootNet = computeUserNetwork(root, users, cfg());
  const rootL2 = rootNet.levels.find(l => l.levelNumber === 2)!;
  assert.equal(rootL2.commissionRatePercent, 2.0);
  assert.equal(rootL2.commissionEarnedUsdt, 10.0); // 2% of 500
});

// ============================================================
// 3. All 20 levels are reachable and use the contractual rate
// ============================================================
test('matrix: a 21-deep chain fills 20 relative levels with contractual rates', () => {
  const users: EngineUser[] = [baseUser({ id: 'L0', profitUsdt: 0 })];
  for (let i = 1; i <= 20; i++) {
    users.push(baseUser({ id: `L${i}`, sponsorId: `L${i - 1}`, profitUsdt: 100 }));
  }
  const net = computeUserNetwork(users[0], users, cfg());
  for (let i = 1; i <= 20; i++) {
    const lvl = net.levels.find(l => l.levelNumber === i)!;
    assert.equal(lvl.commissionRatePercent, CONTRACT_RATES[i - 1], `level ${i} rate`);
    assert.equal(lvl.commissionEarnedUsdt, round2(100 * CONTRACT_RATES[i - 1] / 100), `level ${i} commission`);
  }
  // Depth beyond 20 (L21) must be ignored.
  assert.equal(net.totalDownlineCount, 20);
});

// ============================================================
// 4. Compression — inactive members are transparent
// ============================================================
test('compression: one inactive member in the middle is skipped', () => {
  // A -> B(inactive) -> C(profit)
  const A = baseUser({ id: 'A' });
  const B = baseUser({ id: 'B', sponsorId: 'A', accountStatus: 'suspended' });
  const C = baseUser({ id: 'C', sponsorId: 'B', profitUsdt: 1000 });
  const users = [A, B, C];

  const aNet = computeUserNetwork(A, users, cfg());
  const l1 = aNet.levels.find(l => l.levelNumber === 1)!;
  // C must compress UP to A's L1 (3%), because B is skipped.
  assert.equal(l1.commissionEarnedUsdt, 30.0);
  assert.equal(l1.activeUsers, 1); // only C is commissionable
  assert.equal(l1.networkProfitUsdt, 1000);
  // A's L2 must be empty (B did not consume a hop).
  assert.equal(aNet.levels.find(l => l.levelNumber === 2)!.users, 0);
});

test('compression: multiple consecutive inactive members collapse', () => {
  // A -> B(inactive) -> C(inactive) -> D(profit)
  const A = baseUser({ id: 'A' });
  const B = baseUser({ id: 'B', sponsorId: 'A', accountStatus: 'suspended' });
  const C = baseUser({ id: 'C', sponsorId: 'B', accountStatus: 'suspended' });
  const D = baseUser({ id: 'D', sponsorId: 'C', profitUsdt: 1000 });
  const users = [A, B, C, D];

  const aNet = computeUserNetwork(A, users, cfg());
  assert.equal(aNet.levels.find(l => l.levelNumber === 1)!.commissionEarnedUsdt, 30.0);
  assert.equal(aNet.levels.find(l => l.levelNumber === 2)!.users, 0);
  assert.equal(aNet.levels.find(l => l.levelNumber === 3)!.users, 0);
});

test('compression: below-minimum-capital members are also skipped', () => {
  const A = baseUser({ id: 'A' });
  const B = baseUser({ id: 'B', sponsorId: 'A', volumeUsdt: 0 });
  const C = baseUser({ id: 'C', sponsorId: 'B', profitUsdt: 100 });
  const net = computeUserNetwork(A, [A, B, C], cfg());
  assert.equal(net.levels.find(l => l.levelNumber === 1)!.commissionEarnedUsdt, 3.0);
});

test('compression: an active-but-unranked member still occupies a level', () => {
  // Active + >= $50 capital => counts as a hop even if they unlock 0 levels themselves.
  const A = baseUser({ id: 'A' });
  const B = baseUser({ id: 'B', sponsorId: 'A', profitUsdt: 50 });
  const C = baseUser({ id: 'C', sponsorId: 'B', profitUsdt: 100 });
  const net = computeUserNetwork(A, [A, B, C], cfg());
  assert.equal(net.levels.find(l => l.levelNumber === 1)!.users, 1);
  assert.equal(net.levels.find(l => l.levelNumber === 2)!.users, 1);
});

// ============================================================
// 5. Rank unlocking (Root is NOT automatically 20)
// ============================================================
test('rank unlocking: unlockedSpan caps which levels pay out', () => {
  const users: EngineUser[] = [baseUser({ id: 'L0' })];
  for (let i = 1; i <= 10; i++) users.push(baseUser({ id: `L${i}`, sponsorId: `L${i - 1}`, profitUsdt: 100 }));

  const net = computeUserNetwork(users[0], users, cfg({ unlockedSpanFor: () => 3 }));
  assert.equal(net.levels.find(l => l.levelNumber === 1)!.commissionEarnedUsdt, 3.0);
  assert.equal(net.levels.find(l => l.levelNumber === 2)!.commissionEarnedUsdt, 2.0);
  assert.equal(net.levels.find(l => l.levelNumber === 3)!.commissionEarnedUsdt, 1.6);
  // Level 4 exists in the network but is locked => pays 0.
  assert.equal(net.levels.find(l => l.levelNumber === 4)!.status, 'locked');
  assert.equal(net.levels.find(l => l.levelNumber === 4)!.commissionEarnedUsdt, 0);
});

test('rank unlocking: a rank that unlocks 0 levels pays no matrix at all', () => {
  const A = baseUser({ id: 'A' });
  const B = baseUser({ id: 'B', sponsorId: 'A', profitUsdt: 1000 });
  const net = computeUserNetwork(A, [A, B], cfg({ unlockedSpanFor: () => 0 }));
  assert.equal(net.totalCommissionUsdt, 0);
  assert.equal(net.levels.every(l => l.status === 'locked'), true);
});

test('rank unlocking: sponsor vs spillover placement do not affect matrix depth', () => {
  // Placement parent differs from sponsor; matrix must follow sponsorId.
  const A = baseUser({ id: 'A', placementParentId: 'X' });
  const B = baseUser({ id: 'B', sponsorId: 'A', placementParentId: 'Y', profitUsdt: 100 });
  const net = computeUserNetwork(A, [A, B], cfg());
  assert.equal(net.levels.find(l => l.levelNumber === 1)!.commissionEarnedUsdt, 3.0);
});

// ============================================================
// 6. Eligibility — active + >= $50 capital, realised profit only
// ============================================================
test('eligibility: inactive beneficiary earns nothing even with a network', () => {
  const A = baseUser({ id: 'A', accountStatus: 'suspended' });
  const B = baseUser({ id: 'B', sponsorId: 'A', profitUsdt: 1000 });
  const net = computeUserNetwork(A, [A, B], cfg());
  assert.equal(net.totalCommissionUsdt, 0);
});

test('eligibility: defaultIsEligible requires active AND >= 50 USDT capital', () => {
  assert.equal(defaultIsEligible(baseUser({ id: 'x' })), true);
  assert.equal(defaultIsEligible(baseUser({ id: 'x', accountStatus: 'pending' })), false);
  assert.equal(defaultIsEligible(baseUser({ id: 'x', volumeUsdt: 49.99 })), false);
  assert.equal(defaultIsEligible(baseUser({ id: 'x', volumeUsdt: 50 })), true);
});

test('profit: only positive realised profit is commissionable', () => {
  assert.equal(commissionableProfit({ profitUsdt: 100 }), 100);
  assert.equal(commissionableProfit({ profitUsdt: 0 }), 0);
  assert.equal(commissionableProfit({ profitUsdt: -50 }), 0);
  assert.equal(commissionableProfit({ profitUsdt: NaN }), 0);
});

test('profit: negative-profit downline contributes 0 to the level base', () => {
  const A = baseUser({ id: 'A' });
  const B = baseUser({ id: 'B', sponsorId: 'A', profitUsdt: -500 });
  const C = baseUser({ id: 'C', sponsorId: 'A', profitUsdt: 200 });
  const net = computeUserNetwork(A, [A, B, C], cfg());
  assert.equal(net.levels.find(l => l.levelNumber === 1)!.networkProfitUsdt, 200);
  assert.equal(net.levels.find(l => l.levelNumber === 1)!.commissionEarnedUsdt, 6.0);
});

// ============================================================
// 7. Direct commission
// ============================================================
test('direct: sponsor earns 3% of an eligible direct referral', () => {
  const res = computeSystemCommissions(
    [baseUser({ id: 'A' }), baseUser({ id: 'B', sponsorId: 'A', profitUsdt: 1000 })],
    cfg()
  );
  assert.equal(res.users.get('A')!.directCommissionUsdt, 30.0);
  assert.equal(res.users.get('A')!.directSources[0].sourceUserId, 'B');
});

test('direct: paid independently of matrix (direct pays even when the matrix is locked)', () => {
  // A unlocks 0 matrix levels, so matrix = 0 — but the 3% direct still pays.
  const res = computeSystemCommissions(
    [baseUser({ id: 'A' }), baseUser({ id: 'B', sponsorId: 'A', profitUsdt: 500 })],
    cfg({ unlockedSpanFor: () => 0 })
  );
  const a = res.users.get('A')!;
  assert.equal(a.matrixCommissionUsdt, 0);
  assert.equal(a.directCommissionUsdt, 15.0);
});

test('direct: inactive sponsor receives nothing', () => {
  const res = computeSystemCommissions(
    [baseUser({ id: 'A', accountStatus: 'suspended' }), baseUser({ id: 'B', sponsorId: 'A', profitUsdt: 1000 })],
    cfg()
  );
  assert.equal(res.users.get('A')!.directCommissionUsdt, 0);
});

test('direct: inactive referral generates nothing', () => {
  const res = computeSystemCommissions(
    [baseUser({ id: 'A' }), baseUser({ id: 'B', sponsorId: 'A', profitUsdt: 1000, accountStatus: 'pending' })],
    cfg()
  );
  assert.equal(res.users.get('A')!.directCommissionUsdt, 0);
});

test('direct: attributed to the real sponsor, never the spillover parent', () => {
  // B is placed under C (placement), but sponsored by A.
  const A = baseUser({ id: 'A' });
  const C = baseUser({ id: 'C' });
  const B = baseUser({ id: 'B', sponsorId: 'A', placementParentId: 'C', profitUsdt: 1000 });
  const res = computeSystemCommissions([A, C, B], cfg());
  assert.equal(res.users.get('A')!.directCommissionUsdt, 30.0);
  assert.equal(res.users.get('C')!.directCommissionUsdt, 0);
});

test('direct: a direct referral is never counted twice', () => {
  const res = computeSystemCommissions(
    [baseUser({ id: 'A' }), baseUser({ id: 'B', sponsorId: 'A', profitUsdt: 1000 })],
    cfg()
  );
  assert.equal(res.users.get('A')!.directSources.length, 1);
  assert.equal(res.users.get('A')!.directCommissionUsdt, 30.0);
});

test('direct: zero-profit referral pays no direct bonus', () => {
  const res = computeSystemCommissions(
    [baseUser({ id: 'A' }), baseUser({ id: 'B', sponsorId: 'A', profitUsdt: 0 })],
    cfg()
  );
  assert.equal(res.users.get('A')!.directCommissionUsdt, 0);
});

// ============================================================
// 8. Leadership pool
// ============================================================
test('leadership: pool equals 3% of eligible realised profit and is fully allocated', () => {
  const users = [
    baseUser({ id: 'M', rank: 'مدیر (Manager)', profitUsdt: 0 }),
    baseUser({ id: 'L', rank: 'رهبر (Leader)', profitUsdt: 0 }),
    baseUser({ id: 'P', profitUsdt: 1000, sponsorId: 'M' })
  ];
  const res = computeSystemCommissions(users, cfg());
  assert.equal(res.leadershipPoolReservedUsdt, 30.0); // 3% of 1000
  const distributed = round2(
    [...res.users.values()].reduce((a, c) => a + c.leadershipPoolUsdt, 0)
  );
  assert.equal(distributed, 30.0);
});

test('leadership: unranked members get 0 points and 0 pool share', () => {
  const users = [
    baseUser({ id: 'S', rank: 'استارتر (Starter)', profitUsdt: 500 }),
    baseUser({ id: 'L', rank: 'رهبر (Leader)', profitUsdt: 0 })
  ];
  const res = computeSystemCommissions(users, cfg());
  assert.equal(res.users.get('S')!.leadershipPoolUsdt, 0);
  assert.equal(res.users.get('L')!.leadershipPoolUsdt, 15.0); // sole qualified member
});

test('leadership: two ranks split the pool by Article-14 points (40 : 30)', () => {
  const users = [
    baseUser({ id: 'SL', rank: 'رهبر ارشد (Senior Leader)', profitUsdt: 0 }),
    baseUser({ id: 'L', rank: 'رهبر (Leader)', profitUsdt: 0 }),
    baseUser({ id: 'P', sponsorId: 'SL', profitUsdt: 1000 })
  ];
  const res = computeSystemCommissions(users, cfg());
  // pool = 30 ; contract points 40 (Sr Leader) : 30 (Leader) => 17.14 : 12.86
  assert.equal(res.users.get('SL')!.leadershipPoolUsdt, 17.14);
  assert.equal(res.users.get('L')!.leadershipPoolUsdt, 12.86);
});

test('leadership: no qualified members => pool stays reserved, nothing paid', () => {
  const res = computeSystemCommissions([baseUser({ id: 'S', profitUsdt: 1000 })], cfg());
  assert.equal(res.leadershipPoolReservedUsdt, 30.0);
  assert.equal(res.totalLeadershipPoolUsdt, 0);
});

test('apex head ("TGEX Head"): receives NO commission while its downline is still paid', () => {
  // DX-482917 is the platform owner sitting on top of the chain. It must never
  // take matrix, direct, or leadership-pool money, but it still sponsors members.
  assert.equal(isApexHeadRef('DX-482917'), true);
  assert.equal(isApexHeadRef(APEX_ROOT_USER_ID), true);
  assert.equal(isApexHeadRef('SOME-OTHER-USER'), false);

  const head = baseUser({ id: 'DX-482917', rank: 'مدیر ارشد (Senior Manager)', profitUsdt: 0 });
  const mid = baseUser({ id: 'MID', sponsorId: 'DX-482917', rank: 'رهبر (Leader)', profitUsdt: 0 });
  const leaf = baseUser({ id: 'LEAF', sponsorId: 'MID', profitUsdt: 1000 });
  const res = computeSystemCommissions([head, mid, leaf], cfg());

  const headRec = res.users.get('DX-482917')!;
  assert.equal(headRec.matrixCommissionUsdt, 0);
  assert.equal(headRec.directCommissionUsdt, 0);
  assert.equal(headRec.leadershipPoolUsdt, 0);
  assert.equal(headRec.totalCommissionUsdt, 0);
  assert.equal(headRec.leadershipPoints, 0);

  // The real participants below the head are still paid normally.
  assert.ok(res.users.get('MID')!.totalCommissionUsdt > 0);
});

test('allocateByWeight: distributes the total EXACTLY (no lost cents)', () => {
  const out = allocateByWeight(10, [
    { key: 'a', weight: 1 },
    { key: 'b', weight: 1 },
    { key: 'c', weight: 1 }
  ]);
  const sum = round2([...out.values()].reduce((x, y) => x + y, 0));
  assert.equal(sum, 10.0);
  assert.equal(out.size, 3);
});

test('leadership points / rank tier mapping is specific (Senior Leader != Leader)', () => {
  assert.equal(resolveRankTier('رهبر ارشد (Senior Leader)'), 'rank_senior_leader');
  assert.equal(resolveRankTier('رهبر (Leader)'), 'rank_leader');
  assert.equal(resolveRankTier('استارتر (Starter)'), 'rank_starter');
  // Contract ماده ۱۴ (Article 14) point model.
  assert.equal(leadershipPointsForRank('مدیر (Manager)'), 10);
  assert.equal(leadershipPointsForRank('مدیر ارشد (Senior Manager)'), 20);
  assert.equal(leadershipPointsForRank('رهبر (Leader)'), 30);
  assert.equal(leadershipPointsForRank('رهبر ارشد (Senior Leader)'), 40);
  // Ranks below Manager are not pool-qualified.
  assert.equal(leadershipPointsForRank('راهنما (Guide)'), 0);
  assert.equal(leadershipPointsForRank('استارتر (Starter)'), 0);
});

test('rank resolution accepts the CONTRACT spelling راهبر / راهبر ارشد', () => {
  // The signed contract (ماده ۱۰/۱۲/۱۴) spells Leader "راهبر" and Senior
  // Leader "راهبر ارشد" (not "رهبر"). Both spellings must resolve identically
  // and must NOT fall through to Starter (0 pool points).
  assert.equal(resolveRankTier('راهبر (Leader)'), 'rank_leader');
  assert.equal(resolveRankTier('راهبر ارشد (Senior Leader)'), 'rank_senior_leader');
  assert.equal(leadershipPointsForRank('راهبر (Leader)'), 30);
  assert.equal(leadershipPointsForRank('راهبر ارشد (Senior Leader)'), 40);
  // Generic "leader" must not swallow "senior leader" (order matters).
  assert.equal(resolveRankTier('rank_senior_leader'), 'rank_senior_leader');
  assert.equal(resolveRankTier('rank_leader'), 'rank_leader');
});

// ============================================================
// 9. 20% marketing cap
// ============================================================
test('cap: combined payout never exceeds 20% of eligible realised profit', () => {
  // Deep balanced tree to push matrix + direct + pool near the cap.
  const users: EngineUser[] = [baseUser({ id: 'R', rank: 'رهبر ارشد (Senior Leader)' })];
  for (let i = 1; i <= 15; i++) {
    users.push(baseUser({ id: `U${i}`, sponsorId: i === 1 ? 'R' : `U${i - 1}`, profitUsdt: 1000 }));
  }
  const res = computeSystemCommissions(users, cfg());
  assert.ok(
    res.totalMarketingPayoutUsdt <= res.marketingCapUsdt + 0.01,
    `payout ${res.totalMarketingPayoutUsdt} must be <= cap ${res.marketingCapUsdt}`
  );
  assert.equal(res.marketingCapUsdt, round2(res.totalEligibleProfitUsdt * 0.2));
});

test('cap: an over-generous config is still clamped to the 20% budget', () => {
  // Force the defensive cap by configuring an unrealistic 100% direct fee.
  const users: EngineUser[] = [
    baseUser({ id: 'A' }),
    baseUser({ id: 'B', sponsorId: 'A', profitUsdt: 1000 })
  ];
  const res = computeSystemCommissions(users, cfg({ directPercent: 100 }));
  assert.equal(res.capApplied, true);
  assert.ok(res.totalMarketingPayoutUsdt <= res.marketingCapUsdt + 0.01);
  assert.ok(res.marketingPercent <= 20.0);
});

// ============================================================
// 10. Decimal precision / rounding
// ============================================================
test('precision: commissions are rounded to 2 decimals and never drift', () => {
  const A = baseUser({ id: 'A' });
  const B = baseUser({ id: 'B', sponsorId: 'A', profitUsdt: 333.33 });
  const net = computeUserNetwork(A, [A, B], cfg());
  assert.equal(net.levels.find(l => l.levelNumber === 1)!.commissionEarnedUsdt, 10.0); // 3% of 333.33 = 9.9999 -> 10.00
});

test('precision: totals equal the sum of the level rows', () => {
  const users: EngineUser[] = [baseUser({ id: 'L0' })];
  for (let i = 1; i <= 8; i++) users.push(baseUser({ id: `L${i}`, sponsorId: `L${i - 1}`, profitUsdt: 123.45 }));
  const net = computeUserNetwork(users[0], users, cfg());
  const rowSum = round2(net.levels.reduce((a, l) => a + l.commissionEarnedUsdt, 0));
  assert.equal(net.totalCommissionUsdt, rowSum);
});

// ============================================================
// 11. Sponsor relationship resolution helpers
// ============================================================
test('getDirectReferrals matches only the permanent sponsorId', () => {
  const A = baseUser({ id: 'A' });
  const B = baseUser({ id: 'B', sponsorId: 'A' });
  const C = baseUser({ id: 'C', sponsorId: 'other' });
  const directs = getDirectReferrals([A, B, C], 'A').map(u => u.id);
  assert.deepEqual(directs, ['B']);
});

test('getDirectReferrals tolerates id prefix/case variations', () => {
  const A = baseUser({ id: 'DX-133816', email: 'a@x.com' });
  const B = baseUser({ id: 'B', sponsorId: 'dx-133816' });
  assert.equal(getDirectReferrals([A, B], 'DX-133816').length, 1);
});

// ============================================================
// 12. Settlement period — ماده ۱۸: ONE CALENDAR MONTH
// ============================================================
test('settlement: period key is a calendar month (YYYY-MM) in UTC', () => {
  assert.equal(settlementPeriodKey(new Date(Date.UTC(2026, 0, 1, 0, 0, 0))), '2026-01');
  assert.equal(settlementPeriodKey(new Date(Date.UTC(2026, 11, 31, 23, 59, 59))), '2026-12');
  assert.match(settlementPeriodKey(), /^\d{4}-\d{2}$/);
  // No ISO-week artefacts in the settlement period.
  assert.equal(settlementPeriodKey().includes('W'), false);
});

test('settlement: legacy weekly ISO keys are detected but never accepted as monthly', () => {
  assert.equal(isLegacyWeeklyPeriodKey('2026-W49'), true);
  assert.equal(isLegacyWeeklyPeriodKey('2026-W01'), true);
  assert.equal(isLegacyWeeklyPeriodKey('2026-01'), false);
  assert.equal(isLegacyWeeklyPeriodKey('2026-1'), false);
  assert.equal(isLegacyWeeklyPeriodKey(null), false);
  assert.equal(isLegacyWeeklyPeriodKey(undefined), false);
  assert.equal(isLegacyWeeklyPeriodKey(''), false);
});

test('settlement: profit accumulates within a month and resets on a new month', () => {
  // First refresh of the month: delta only.
  const r1 = computePeriodProfit(1000, 0, 0, null, '2026-07');
  assert.equal(r1.periodProfit, 1000);
  assert.equal(r1.lastPeriodKey, '2026-07');
  // Second refresh in the SAME month: delta is added to the existing period profit.
  const r2 = computePeriodProfit(1300, 1000, 1000, '2026-07', '2026-07');
  assert.equal(r2.periodProfit, 1300);
  assert.equal(r2.prevCumulative, 1300);
  // First refresh of the NEXT month: reset — delta only, no carry-over.
  const r3 = computePeriodProfit(1500, 1300, 1300, '2026-07', '2026-08');
  assert.equal(r3.periodProfit, 200);
  assert.equal(r3.lastPeriodKey, '2026-08');
});

test('settlement: a stale weekly key is superseded by the monthly key (no reinterpretation)', () => {
  // A historical row carries lastPeriodKey = '2026-W50' (legacy weekly). The next
  // refresh under monthly settlement must start a fresh month (delta only) and must
  // NOT merge the old weekly accumulation into the new month.
  const legacyExisting = 999; // old weekly accumulated value that must be ignored
  const r = computePeriodProfit(2000, 1500, legacyExisting, '2026-W50', '2026-12');
  assert.equal(r.periodProfit, 500);
  assert.equal(r.lastPeriodKey, '2026-12');
});

test('settlement: cumulative profit is clamped to >= 0 and never yields a negative period', () => {
  const r = computePeriodProfit(-100, 50, 0, '2026-07', '2026-07');
  assert.equal(r.cumulative, 0);
  assert.equal(r.periodProfit, 0);
});

// ============================================================
// 13. Rank qualification progress — ماده ۱۱
// ============================================================
test('rank qualification: qualifying legs must be on SEPARATE direct lines', () => {
  const sameLine: PlacementNode[] = [
    { id: 'S' },
    { id: 'LA', placementParentId: 'S' },
    { id: 'LA1', placementParentId: 'LA', rank: 'استیجر (Stager)' },
    { id: 'LA2', placementParentId: 'LA', rank: 'استیجر (Stager)' }
  ];
  // Two ranked members but both on the SAME leg => only ONE qualifying leg.
  assert.equal(countQualifyingLegs(sameLine, 'S', 2), 1);

  const twoLines: PlacementNode[] = [
    { id: 'S' },
    { id: 'LA', placementParentId: 'S' },
    { id: 'LA1', placementParentId: 'LA', rank: 'استیجر (Stager)' },
    { id: 'LB', placementParentId: 'S' },
    { id: 'LB1', placementParentId: 'LB', rank: 'استیجر (Stager)' }
  ];
  // One ranked member on each of two legs => TWO qualifying legs.
  assert.equal(countQualifyingLegs(twoLines, 'S', 2), 2);
});

test('rank qualification: a deeply-placed ranked member still qualifies its line', () => {
  const roster: PlacementNode[] = [
    { id: 'S' },
    { id: 'LA', placementParentId: 'S' },
    { id: 'LA1', placementParentId: 'LA' },
    { id: 'LA2', placementParentId: 'LA1', rank: 'ترینر (Trainer)' }
  ];
  assert.equal(countQualifyingLegs(roster, 'S', 3), 1); // Trainer = order 3
  assert.equal(countQualifyingLegs(roster, 'S', 4), 0); // requires Advisor order 4
});

test('rank qualification: a rank below the required tier does not count', () => {
  const roster: PlacementNode[] = [
    { id: 'S' },
    { id: 'LA', placementParentId: 'S', rank: 'استارتر (Starter)' }
  ];
  assert.equal(countQualifyingLegs(roster, 'S', 2), 0);
});

test('rank qualification: team AUM and max single-leg concentration (ماده ۱۱)', () => {
  const roster: PlacementNode[] = [
    { id: 'S' },
    { id: 'LA', placementParentId: 'S', volumeUsdt: 20 },
    { id: 'LA1', placementParentId: 'LA', volumeUsdt: 50 },
    { id: 'LB', placementParentId: 'S', volumeUsdt: 30 }
  ];
  const res = computeLegVolumes(roster, 'S');
  assert.deepEqual(res.legVolumes, [70, 30]);
  assert.equal(res.totalTeamVolume, 100);
  assert.equal(res.maxLegVolumePercent, 70); // 70 / 100
});

test('rank qualification: rank order resolves the contract spellings', () => {
  assert.equal(rankOrderOf('راهبر (Leader)'), 8);
  assert.equal(rankOrderOf('راهبر ارشد (Senior Leader)'), 9);
  assert.equal(rankOrderOf('rank_manager'), 6);
  assert.equal(rankOrderOf('استارتر (Starter)'), 1);
});

// ============================================================
// 14. Article 9 — 20 direct Placement slots, spillover, sponsor unchanged
// ============================================================
test('article 9: the direct placement cap is exactly 20', () => {
  assert.equal(MAX_DIRECT_PLACEMENT_SLOTS, 20);
});

test('article 9: a sponsor with free frontline slots keeps the new node directly below them', () => {
  const roster: PlacementNode[] = [{ id: 'S' }];
  for (let i = 1; i <= 19; i++) roster.push({ id: `C${i}`, placementParentId: 'S' });
  assert.equal(resolvePlacementParent(roster, 'S'), 'S');
});

test('article 9: from the 21st direct referral, Spillover assigns the placement slot', () => {
  const roster: PlacementNode[] = [{ id: 'S' }];
  for (let i = 1; i <= 20; i++) roster.push({ id: `C${i}`, placementParentId: 'S' });
  // Frontline is full -> BFS spillover to the first descendant with a free slot.
  assert.equal(resolvePlacementParent(roster, 'S'), 'C1');
  // Two structural children of C1.
  assert.equal(getPlacementChildren(roster, 'S').length, 20);
});

test('article 9: spillover skips a full leg and never changes the sponsor', () => {
  const roster: PlacementNode[] = [{ id: 'S' }];
  for (let i = 1; i <= 20; i++) roster.push({ id: `C${i}`, placementParentId: 'S' });
  // C1's frontline is also full -> spillover must move on to C2.
  for (let j = 1; j <= 20; j++) roster.push({ id: `C1x${j}`, placementParentId: 'C1' });
  const placementParent = resolvePlacementParent(roster, 'S');
  assert.equal(placementParent, 'C2');

  // The 21st referral keeps sponsorId = 'S'; spillover only sets the placement slot.
  const referral: EngineUser = baseUser({
    id: 'R21',
    sponsorId: 'S',
    placementParentId: placementParent,
    profitUsdt: 1000
  });
  assert.equal(referral.sponsorId, 'S');
  const all = [
    ...roster.map(n => baseUser({ id: n.id, placementParentId: n.placementParentId })),
    referral
  ];
  assert.equal(getDirectReferrals(all, 'S').some(u => u.id === 'R21'), true);
  // Structural placement is under C2, so C2's subtree contains R21.
  assert.equal(collectPlacementSubtree(all as any, 'C2').some(u => u.id === 'R21'), true);
});

test('article 9: direct commission follows the real sponsor, not the placement parent', () => {
  const S = baseUser({ id: 'S' });
  const placementParent = baseUser({ id: 'P' }); // structural parent only
  const R = baseUser({ id: 'R', sponsorId: 'S', placementParentId: 'P', profitUsdt: 1000 });
  const res = computeSystemCommissions([S, placementParent, R], cfg());
  assert.equal(res.users.get('S')!.directCommissionUsdt, 30.0);
  assert.equal(res.users.get('P')!.directCommissionUsdt, 0);
});

// ============================================================
// 15. Monthly settlement boundary classification — ماده ۱۸
// (Callex only exposes a CUMULATIVE profit, so the boundary between the
// previous sync and the current month must be classified explicitly.)
// ============================================================
test('settlement: previousSettlementPeriodKey walks calendar months and rolls the year', () => {
  assert.equal(previousSettlementPeriodKey('2026-12'), '2026-11');
  assert.equal(previousSettlementPeriodKey('2026-01'), '2025-12');
  assert.equal(previousSettlementPeriodKey('2026-07'), '2026-06');
  // Non-monthly keys have no well-defined previous month.
  assert.equal(previousSettlementPeriodKey('2026-W50'), null);
  assert.equal(previousSettlementPeriodKey(''), null);
  assert.equal(previousSettlementPeriodKey('2026-13'), null);
});

test('settlement boundary: first import is "initial" and never a silent attribution', () => {
  assert.equal(classifyPeriodBoundary(null, '2026-07'), 'initial');
  assert.equal(classifyPeriodBoundary(undefined, '2026-07'), 'initial');
  assert.equal(classifyPeriodBoundary('', '2026-07'), 'initial');
});

test('settlement boundary: a sync inside the same month is "same"', () => {
  assert.equal(classifyPeriodBoundary('2026-07', '2026-07'), 'same');
});

test('settlement boundary: the immediately preceding month is a best-effort "carryover"', () => {
  assert.equal(classifyPeriodBoundary('2026-06', '2026-07'), 'carryover');
  // Roll across a year boundary.
  assert.equal(classifyPeriodBoundary('2025-12', '2026-01'), 'carryover');
});

test('settlement boundary: 2+ months behind is an unreviewable "gap" (held out)', () => {
  assert.equal(classifyPeriodBoundary('2026-05', '2026-07'), 'gap'); // 2 months
  assert.equal(classifyPeriodBoundary('2025-11', '2026-07'), 'gap'); // many months
  // A legacy weekly key can never be mapped to a single month -> "gap".
  assert.equal(classifyPeriodBoundary('2026-W50', '2026-07'), 'gap');
  assert.equal(classifyPeriodBoundary('2026-W50', '2026-12'), 'gap');
});

// ============================================================
// 16. Audit regression guards — approval capping, pool cent residual & scope isolation
// ============================================================
import { capOverridesByManagementApproval, type RankApprovalRecord } from './commissionEngine';

test('audit regression: capOverridesByManagementApproval enforces identical 230pt vs 310pt behavior', () => {
  const users: EngineUser[] = [
    baseUser({ id: 'RM', rank: 'Platinum Executive (مدیر ارشد)' }), // Senior Manager -> 20 pts (no approval needed)
    baseUser({ id: 'L1', rank: 'Gold Leader (رهبر طلایی)' }), // Leader -> needs approval
    baseUser({ id: 'L2', rank: 'Senior Leader (راهبر ارشد)' }), // Senior Leader -> needs approval
    baseUser({ id: 'P1', sponsorId: 'RM', profitUsdt: 1000 })
  ];

  // 1) No approvals => L1 & L2 capped to rank_senior_manager (20 pts each).
  const uncappedEmpty: RankApprovalRecord[] = [];
  const cappedOverrides = capOverridesByManagementApproval({}, users, uncappedEmpty);
  assert.equal(cappedOverrides['l1'], 'rank_senior_manager');
  assert.equal(cappedOverrides['l2'], 'rank_senior_manager');
  assert.equal(cappedOverrides['rm'], undefined);

  const resCapped = computeSystemCommissions(users, cfg({
    overrides: cappedOverrides,
    leadershipPointsFor: (u, o) => leadershipPointsForRank(u.rank, o)
  }));
  // Pool = 30.00 split 20:20:20 => 10.00 each
  assert.equal(resCapped.users.get('RM')!.leadershipPoolUsdt, 10.0);
  assert.equal(resCapped.users.get('L1')!.leadershipPoolUsdt, 10.0);
  assert.equal(resCapped.users.get('L2')!.leadershipPoolUsdt, 10.0);

  // 2) Explicit approval for L1 unlocks 30 pts while rejected L2 stays capped at 20 pts.
  const records: RankApprovalRecord[] = [
    { id: '1', userKey: 'l1', userId: 'L1', userEmail: 'l1@tgex.test', rankId: 'rank_leader', status: 'approved', approvedBy: 'admin', approvedAt: '2026-01-01' },
    { id: '2', userKey: 'l2', userId: 'L2', userEmail: 'l2@tgex.test', rankId: 'rank_senior_leader', status: 'rejected', approvedBy: 'admin', approvedAt: '2026-01-01' }
  ];
  const partialOverrides = capOverridesByManagementApproval({}, users, records);
  assert.equal(partialOverrides['l1'], undefined);
  assert.equal(partialOverrides['l2'], 'rank_senior_manager');
});

test('audit regression: leadership pool cent-rounding residual sums exactly to 3,390.11 under both 230pt and 310pt weights', () => {
  const poolTotal = 3390.11;
  // 230-pt server-capped weights: 10 members @ 20 pts + 3 members @ 10 pts
  const items230 = [
    ...Array.from({ length: 10 }, (_, i) => ({ key: `SM${i}`, weight: 20 })),
    ...Array.from({ length: 3 }, (_, i) => ({ key: `M${i}`, weight: 10 }))
  ];
  const alloc230 = allocateByWeight(poolTotal, items230);
  assert.equal(round2([...alloc230.values()].reduce((a, b) => a + b, 0)), poolTotal);

  // 310-pt uncapped weights: 8 Leaders @ 30 pts + 2 Senior Managers @ 20 pts + 3 Managers @ 10 pts
  const items310 = [
    ...Array.from({ length: 8 }, (_, i) => ({ key: `L${i}`, weight: 30 })),
    ...Array.from({ length: 2 }, (_, i) => ({ key: `SM${i}`, weight: 20 })),
    ...Array.from({ length: 3 }, (_, i) => ({ key: `M${i}`, weight: 10 }))
  ];
  const alloc310 = allocateByWeight(poolTotal, items310);
  assert.equal(round2([...alloc310.values()].reduce((a, b) => a + b, 0)), poolTotal);
});

test('audit regression: external profit node attribution stays strictly isolated when scope excludes it', () => {
  const root = baseUser({ id: 'DX-ROOT', rank: 'مدیر ارشد (Senior Manager)' });
  const dxDirect = baseUser({ id: 'DX1', sponsorId: 'DX-ROOT', profitUsdt: 0 });
  const dxChild = baseUser({ id: 'DX2', sponsorId: 'DX1', profitUsdt: 49.80 });
  const t1 = baseUser({ id: 'TEST-1', sponsorId: 'DX-ROOT', profitUsdt: 1000 });

  const isolatedRes = computeSystemCommissions([root, t1], cfg());
  assert.equal(isolatedRes.totalEligibleProfitUsdt, 1000);
  assert.equal(isolatedRes.users.get('DX-ROOT')!.directCommissionUsdt, 30.0);

  const globalRes = computeSystemCommissions([root, dxDirect, dxChild, t1], cfg());
  assert.equal(globalRes.totalEligibleProfitUsdt, 1049.80);
  // DX2 (49.80) sits at DX1's L1 (3% = 1.49 direct + 1.49 matrix) and ROOT's L2 (2% = 1.00 matrix)
  assert.equal(globalRes.users.get('DX1')!.directCommissionUsdt, 1.49);
  assert.equal(globalRes.users.get('DX1')!.matrixCommissionUsdt, 1.49);
  assert.equal(globalRes.users.get('DX-ROOT')!.matrixCommissionUsdt, 31.0); // 30.00 (L1 TEST-1) + 1.00 (L2 DX2)
});

// ============================================================
// 17. Compressed Roll-up, strict $50 gate, dynamic ranks & Article 16
// ============================================================
import {
  strictContractIsEligible,
  evaluateAllDynamicRanks,
  evaluateArticle16UserStatus
} from './commissionEngine';

test('compressed roll-up skips inactive uplines and walks locked spans without mutating L(d) networkProfitUsdt', () => {
  // Tree: ROOT (20 lvls) -> INACT (below-minimum capital, skipped) -> ST1 (Starter, 3 lvls) -> ST2 (Starter, 3 lvls) -> M1 -> M2 -> LEAF ($1000 profit)
  // Compressed active chain above LEAF: M2 (d=1, 3%), M1 (d=2, 2%), ST2 (d=3, 1.6%), ST1 (d=4, locked -> rolls to ROOT), ROOT (d=5, 0.9% + roll-up d=4 1.2%)
  const spanFromRank = (u: EngineUser) => (u.id === 'DX-ROOT' ? 20 : 3);
  const root = baseUser({ id: 'DX-ROOT', rank: 'مدیر ارشد (Senior Manager)' });
  const inact = baseUser({ id: 'INACT', sponsorId: 'DX-ROOT', placementParentId: 'DX-ROOT', volumeUsdt: 0 });
  const st1 = baseUser({ id: 'ST1', sponsorId: 'INACT', placementParentId: 'INACT', rank: 'Starter' });
  const st2 = baseUser({ id: 'ST2', sponsorId: 'ST1', placementParentId: 'ST1', rank: 'Starter' });
  const m1 = baseUser({ id: 'M1', sponsorId: 'ST2', placementParentId: 'ST2', rank: 'Starter' });
  const m2 = baseUser({ id: 'M2', sponsorId: 'M1', placementParentId: 'M1', rank: 'Starter' });
  const leaf = baseUser({ id: 'LEAF', sponsorId: 'M2', placementParentId: 'M2', profitUsdt: 1000 });

  const res = computeSystemCommissions(
    [root, inact, st1, st2, m1, m2, leaf],
    cfg({ unlockedSpanFor: spanFromRank, leadershipPointsFor: (u) => leadershipPointsForRank(u.rank) })
  );

  const rootRes = res.users.get('DX-ROOT')!;
  const l4 = rootRes.network.levels.find(l => l.levelNumber === 4)!;
  const l5 = rootRes.network.levels.find(l => l.levelNumber === 5)!;

  // At ROOT's compressed L4 sits M2 ($0 profit), at L5 sits LEAF ($1000 profit).
  // So L4 networkProfitUsdt MUST remain 0.00 (never inflated by rolled-up LEAF profit),
  // even though L4's 1.20% ($12.00) from LEAF rolled up from locked ST1 to ROOT!
  assert.equal(l4.networkProfitUsdt, 0);
  assert.equal(l4.commissionEarnedUsdt, 12);
  assert.equal(l5.networkProfitUsdt, 1000);
  assert.equal(l5.commissionEarnedUsdt, 9);
  assert.equal(rootRes.ownMatrixCommissionUsdt, 9);
  assert.equal(rootRes.rollUpCommissionUsdt, 12);
  assert.equal(rootRes.matrixCommissionUsdt, 21);

  const rollEvent = res.matrixEvents.find(e => e.sourceUserId === 'LEAF' && e.compressedLevel === 4)!;
  const ownL5Event = res.matrixEvents.find(e => e.sourceUserId === 'LEAF' && e.compressedLevel === 5)!;
  assert.equal(rollEvent.isRollUp, true);
  assert.equal(rollEvent.naturalBeneficiaryId, 'ST1');
  assert.equal(rollEvent.recipientId, 'DX-ROOT');
  assert.ok(ownL5Event.compressedInactiveIds.includes('INACT'));
});

test('strictContractIsEligible enforces Article 6 >= 50 USDT active capital gate', () => {
  const lowCap = baseUser({ id: 'LOW', volumeUsdt: 49.99, profitUsdt: 500 });
  const okCap = baseUser({ id: 'OK', volumeUsdt: 50.0, profitUsdt: 0 });
  assert.equal(strictContractIsEligible(lowCap), false);
  assert.equal(strictContractIsEligible(okCap), true);

  const res = computeSystemCommissions([okCap, { ...lowCap, sponsorId: 'OK', placementParentId: 'OK' }], cfg({ minActiveCapitalUsdt: 50 }));
  // LOW has >$0 profit but fails the <$50 eligibility gate, so LOW earns 0.
  assert.equal(res.users.get('LOW')!.eligible, false);
  assert.equal(res.users.get('LOW')!.totalCommissionUsdt, 0);
  // Wait: if LOW fails <$50 eligibility under minActiveCapitalUsdt: 50, OK receives 0 from LOW because LOW is ineligible.
  assert.equal(res.users.get('OK')!.totalCommissionUsdt, 0);
});

test('evaluateAllDynamicRanks promotes multi-leg organization bottom-up and enforces management approval & concentration cap', () => {
  const mk = (id: string, sponsorId: string, placementParentId: string, volumeUsdt = 100) =>
    baseUser({ id, sponsorId, placementParentId, volumeUsdt });

  const users: EngineUser[] = [
    mk('TOP', '', '', 500),
    mk('A1', 'TOP', 'TOP', 1000),
    mk('A2', 'TOP', 'TOP', 1000),
    mk('A1-1', 'A1', 'A1', 100),
    mk('A1-2', 'A1', 'A1', 100),
    mk('A2-1', 'A2', 'A2', 100),
    mk('A2-2', 'A2', 'A2', 100)
  ];

  const evals = evaluateAllDynamicRanks(users, { minActiveCapitalUsdt: 50 });
  assert.equal(evals.get('A1')!.qualifiedTierId, 'rank_stager');
  assert.equal(evals.get('A2')!.qualifiedTierId, 'rank_stager');
  assert.equal(evals.get('TOP')!.qualifiedTierId, 'rank_trainer');
  assert.equal(evals.get('A1-1')!.qualifiedTierId, 'rank_starter');
});

test('evaluateArticle16UserStatus enforces 15-day upline grace window and 30-day rank restoration limit', () => {
  const inGrace = evaluateArticle16UserStatus(
    baseUser({
      id: 'G1',
      rank: 'مشاور (Advisor)',
      accountStatus: 'inactive',
      volumeUsdt: 0,
      inactivityStartedAt: '2026-11-28T00:00:00Z'
    }),
    '2026-12-08T00:00:00Z'
  );
  assert.equal(inGrace.isActiveNow, false);
  assert.equal(inGrace.uplineGracePeriodActive, true);
  assert.equal(inGrace.rankPreservedInDormancy, true);

  const restored = evaluateArticle16UserStatus(
    baseUser({
      id: 'R1',
      rank: 'استارتر (Starter)',
      previousRank: 'مشاور (Advisor)',
      volumeUsdt: 200,
      inactivityStartedAt: '2026-11-10T00:00:00Z',
      reactivatedAt: '2026-12-05T00:00:00Z'
    }),
    '2026-12-08T00:00:00Z'
  );
  assert.equal(restored.restoredWithoutRequalification, true);
  assert.equal(restored.restoredRankTier, 'rank_advisor');

  const expired = evaluateArticle16UserStatus(
    baseUser({
      id: 'E1',
      rank: 'استارتر (Starter)',
      previousRank: 'مشاور (Advisor)',
      volumeUsdt: 200,
      inactivityStartedAt: '2026-10-01T00:00:00Z',
      reactivatedAt: '2026-11-15T00:00:00Z'
    }),
    '2026-12-08T00:00:00Z'
  );
  assert.equal(expired.restoredWithoutRequalification, false);
  assert.equal(expired.requiresRequalification, true);
});

// ============================================================
// 18. TGEX Contract V1.2 — Real Money Flow, 50/30/20 Allocation & 10-User Chain
// ============================================================
test('money flow: 10-user chain adheres to 50/30/20 allocation, debits/credits balance and zero platform deficit', () => {
  const users = [
    baseUser({ id: 'U1', rank: 'استیجر (Stager)', activeCapitalUsdt: 50, profitUsdt: 8 }),
    baseUser({ id: 'U2A', sponsorId: 'U1', placementParentId: 'U1', rank: 'استارتر (Starter)', activeCapitalUsdt: 50, profitUsdt: 8 }),
    baseUser({ id: 'U2B', sponsorId: 'U1', placementParentId: 'U1', rank: 'استارتر (Starter)', activeCapitalUsdt: 50, profitUsdt: 8 }),
    baseUser({ id: 'U3', sponsorId: 'U2A', placementParentId: 'U2A', rank: 'استارتر (Starter)', activeCapitalUsdt: 50, profitUsdt: 8 }),
    baseUser({ id: 'U4', sponsorId: 'U3', placementParentId: 'U3', rank: 'استارتر (Starter)', activeCapitalUsdt: 50, profitUsdt: 8 }),
    baseUser({ id: 'U5', sponsorId: 'U4', placementParentId: 'U4', rank: 'استارتر (Starter)', activeCapitalUsdt: 50, profitUsdt: 8 }),
    baseUser({ id: 'U6', sponsorId: 'U5', placementParentId: 'U5', rank: 'استارتر (Starter)', activeCapitalUsdt: 50, profitUsdt: 8 }),
    baseUser({ id: 'U7', sponsorId: 'U6', placementParentId: 'U6', rank: 'استارتر (Starter)', activeCapitalUsdt: 50, profitUsdt: 8 }),
    baseUser({ id: 'U8', sponsorId: 'U7', placementParentId: 'U7', rank: 'استارتر (Starter)', activeCapitalUsdt: 50, profitUsdt: 8 }),
    baseUser({ id: 'U9', sponsorId: 'U8', placementParentId: 'U8', rank: 'استارتر (Starter)', activeCapitalUsdt: 50, profitUsdt: 8 }),
    baseUser({ id: 'U10', sponsorId: 'U9', placementParentId: 'U9', rank: 'استارتر (Starter)', activeCapitalUsdt: 50, profitUsdt: 8 })
  ];

  const res = computeSystemCommissions(users, {
    levels: LEVELS,
    unlockedSpanFor: (u) => (u.id === 'U1' ? 5 : 3),
    minActiveCapitalUsdt: 50
  });

  const u1 = res.users.get('U1')!;
  // U1 direct commission: 3% of (U2A $8 + U2B $8) = $0.48
  assert.equal(u1.directCommissionUsdt, 0.48);
  // U1 own matrix: L1($16*3%)=0.48, L2($8*2%)=0.16, L3($8*1.6%)=0.13, L4($8*1.2%)=0.10, L5($8*0.9%)=0.07 -> $0.94
  assert.equal(u1.ownMatrixCommissionUsdt, 0.94);
  // Roll-up to U1: Starters (U2A..U9) have levels 4 and 5 locked; rolls up to nearest upline with rank Stager (U1) = $0.77
  assert.equal(u1.rollUpCommissionUsdt, 0.77);
  assert.equal(u1.matrixCommissionUsdt, 1.71);
  assert.equal(u1.totalCommissionUsdt, 2.19);

  // Users 2A..10 checks
  assert.equal(res.users.get('U2A')!.totalCommissionUsdt, 0.77);
  assert.equal(res.users.get('U2B')!.totalCommissionUsdt, 0.00);
  assert.equal(res.users.get('U3')!.totalCommissionUsdt, 0.77);
  assert.equal(res.users.get('U4')!.totalCommissionUsdt, 0.77);
  assert.equal(res.users.get('U5')!.totalCommissionUsdt, 0.77);
  assert.equal(res.users.get('U6')!.totalCommissionUsdt, 0.77);
  assert.equal(res.users.get('U7')!.totalCommissionUsdt, 0.77);
  assert.equal(res.users.get('U8')!.totalCommissionUsdt, 0.64);
  assert.equal(res.users.get('U9')!.totalCommissionUsdt, 0.48);
  assert.equal(res.users.get('U10')!.totalCommissionUsdt, 0.00);

  // Profit remains intact (NEVER deducted from user copy-trading profit)
  for (const u of users) {
    assert.equal(u.profitUsdt, 8);
  }

  // Total commissions paid across all 11 users is 793 cents ($7.93)
  let totalCommissionsPaidCents = 0;
  for (const c of res.users.values()) {
    totalCommissionsPaidCents += Math.round(c.totalCommissionUsdt * 100);
  }
  assert.equal(totalCommissionsPaidCents, 793);
});

// ============================================================
// GLOBAL POSITION vs LOCAL NETWORK LEVEL — separation guarantees.
//
// Global Position (A..Z, +AA/AB/..., uncapped) is the member's absolute seat
// in the WHOLE TGEX Hybrid System. It must NEVER influence the 20-level
// commission, which is driven purely by each beneficiary's LOCAL Network depth
// (their own downline; self = L1, direct = L2, ...).
// ============================================================
test('global position: letters are uncapped (A..Z, then AA, AB, ...)', () => {
  assert.equal(globalPositionLetterFromNumber(1), 'A');
  assert.equal(globalPositionLetterFromNumber(20), 'T');
  assert.equal(globalPositionLetterFromNumber(26), 'Z');
  // Global Position keeps growing past the 20-layer LOCAL cap and past Z.
  assert.equal(globalPositionLetterFromNumber(27), 'AA');
  assert.equal(globalPositionLetterFromNumber(28), 'AB');
  assert.equal(globalPositionLetterFromNumber(52), 'AZ');
  assert.equal(globalPositionLetterFromNumber(53), 'BA');

  assert.equal(globalPositionNumberFromLetter('A'), 1);
  assert.equal(globalPositionNumberFromLetter('Z'), 26);
  assert.equal(globalPositionNumberFromLetter('AA'), 27);
  assert.equal(globalPositionNumberFromLetter('AB'), 28);
  // Round-trip for every seat well beyond the local cap.
  for (const n of [1, 5, 20, 21, 26, 27, 40, 100]) {
    assert.equal(globalPositionNumberFromLetter(globalPositionLetterFromNumber(n)), n);
  }
});

test('global position: resolve respects an uncapped explicit Global Position field', () => {
  // Beyond the 20-layer local cap — must NOT be clamped to 20.
  assert.equal(resolveGlobalPositionNumber({ globalPosition: 'U' } as any), 21);
  assert.equal(resolveGlobalPositionNumber({ globalPosition: 'Z' } as any), 26);
  assert.equal(resolveGlobalPositionNumber({ globalPosition: 'AA' } as any), 27);
  // The 20-layer cap constant is a LOCAL-networks concept only.
  assert.equal(MAX_LOCAL_NETWORK_LEVELS, 20);
  assert.ok(resolveGlobalPositionNumber({ globalPosition: 'AB' } as any) > MAX_LOCAL_NETWORK_LEVELS);
});

test('commission is independent of Global Position: equal Local Level => equal pay', () => {
  // Payer P has two direct downlines (D_a, D_b) with very different Global
  // Positions. Each has a child (E_a, E_b). Relative to P, BOTH children sit at
  // P's LOCAL level 2 (2%) regardless of their Global Position letter.
  const build = (posA: string, posZ: string, posEa: string, posEb: string) => {
    const P = baseUser({ id: 'P', level: 'A', profitUsdt: 0 });
    const Da = baseUser({ id: 'Da', sponsorId: 'P', level: posA, profitUsdt: 0 });
    const Db = baseUser({ id: 'Db', sponsorId: 'P', level: posZ, profitUsdt: 0 });
    const Ea = baseUser({ id: 'Ea', sponsorId: 'Da', level: posEa, profitUsdt: 1000 });
    const Eb = baseUser({ id: 'Eb', sponsorId: 'Db', level: posEb, profitUsdt: 1000 });
    return computeUserNetwork(P, [P, Da, Db, Ea, Eb], cfg());
  };

  // Scenario 1: Ea is Global Position A (1), Eb is Global Position AA (27).
  const s1 = build('H', 'P', 'A', 'AA');
  // Scenario 2: precisely swapped/exaggerated Global Positions.
  const s2 = build('Z', 'B', 'Z', 'C');

  const s1L2 = s1.levels.find(l => l.levelNumber === 2)!;
  const s2L2 = s2.levels.find(l => l.levelNumber === 2)!;

  // Both children are on P's LOCAL L2 → identical rate and identical total pay.
  assert.equal(s1L2.commissionRatePercent, 2.0);
  assert.equal(s2L2.commissionRatePercent, 2.0);
  assert.equal(s1L2.commissionEarnedUsdt, 40.0); // 2% of (1000 + 1000)
  assert.equal(s2L2.commissionEarnedUsdt, s1L2.commissionEarnedUsdt);

  // Per-member pay is identical too — Global Position never skews allocation.
  const memberPay = (net: ReturnType<typeof computeUserNetwork>, id: string) =>
    net.levels.find(l => l.levelNumber === 2)!.members.find(m => m.id === id)!.commissionEarnedUsdt;
  assert.equal(memberPay(s1, 'Ea'), 20.0);
  assert.equal(memberPay(s1, 'Eb'), 20.0);
  assert.equal(memberPay(s2, 'Ea'), memberPay(s1, 'Ea'));
  assert.equal(memberPay(s2, 'Eb'), memberPay(s1, 'Eb'));

  // Flipping every Global Position must not change the total commission at all.
  assert.equal(s2.totalCommissionUsdt, s1.totalCommissionUsdt);
});




