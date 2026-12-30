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
  resolveLocalPosition,
  resolveReferralAttribution,
  formatLocalOwnerLabel,
  formatLocalPositionLabel,
  formatGlobalPositionCode,
  formatGlobalPositionLabel,
  sanitizeGlobalPositionLetter,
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
  accessibleLayerCountForRank,
  type EngineConfig,
  type EngineUser
} from './commissionEngine';
import {
  LEVEL_COMMISSION_RATES,
  getAccessibleLocalLayerCount,
  resolveGlobalPositionNumber,
  resolveGlobalPositionNumberFromLevelString
} from './databaseService';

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

test('local position: owner 0/20, weighted offset-2 child is local B/2 on ancestor dashboard, 0/20 on own, global unchanged', () => {
  const users: PlacementRef[] = [
    { id: 'APEX', placementParentId: '', placementOffset: 1 },
    { id: 'WEB', placementParentId: 'APEX', placementOffset: 1 },
    { id: 'SAMI', placementParentId: 'WEB', placementOffset: 2 }
  ];
  const onWeb = resolveLocalPosition('WEB', 'SAMI', users)!;
  assert.equal(onWeb.isRoot, false);
  assert.equal(onWeb.isInLocalNetwork, true);
  assert.equal(onWeb.localLevel, 2);
  assert.equal(onWeb.localPosition, 'B');
  assert.equal(onWeb.commissionLevel, 2);
  assert.equal(onWeb.globalLevel, 3);
  assert.equal(onWeb.globalPosition, 'C');
  assert.equal(onWeb.parentId, 'WEB');

  const onOwn = resolveLocalPosition('SAMI', 'SAMI', users)!;
  assert.equal(onOwn.isRoot, true);
  assert.equal(onOwn.localLevel, 0);
  assert.equal(onOwn.localPosition, '');
  assert.equal(onOwn.commissionLevel, 0);
  assert.equal(onOwn.globalLevel, 3, 'Global position is independent of the viewer');
  assert.equal(onOwn.globalPosition, 'C');

  const onApex = resolveLocalPosition('APEX', 'SAMI', users)!;
  assert.equal(onApex.localLevel, 3);
  assert.equal(onApex.localPosition, 'C');
  assert.equal(onApex.globalPosition, 'C');

  const webOnOwn = resolveLocalPosition('WEB', 'WEB', users)!;
  assert.equal(webOnOwn.localLevel, 0);
  assert.equal(webOnOwn.localPosition, '');
  assert.equal(webOnOwn.globalPosition, 'A');

  const unrelated = resolveLocalPosition('SAMI', 'WEB', users)!;
  assert.equal(unrelated.isInLocalNetwork, false);
  assert.equal(unrelated.localLevel, 0);
  assert.equal(unrelated.localPosition, '');
  assert.equal(unrelated.globalPosition, 'A');
});

test('local position: different viewers see the same global C member at different local levels (owner = 0)', () => {
  const users: PlacementRef[] = [
    { id: 'APEX', placementParentId: '', placementOffset: 1 },
    { id: 'A', placementParentId: 'APEX', placementOffset: 1 },
    { id: 'B', placementParentId: 'A', placementOffset: 1 },
    { id: 'C', placementParentId: 'A', placementOffset: 2 },
    { id: 'D', placementParentId: 'B', placementOffset: 1 }
  ];
  // C is global C: offset 2 -> local 2/20 (B) for A; owner C is 0/20.
  assert.deepEqual(
    [resolveLocalPosition('A', 'C', users)!.localLevel, resolveLocalPosition('A', 'C', users)!.localPosition],
    [2, 'B']
  );
  assert.deepEqual(
    [resolveLocalPosition('C', 'C', users)!.localLevel, resolveLocalPosition('C', 'C', users)!.localPosition],
    [0, '']
  );
  // D is global C as well: local 1/20 (A) for B and local 2/20 (B) for A.
  const dForB = resolveLocalPosition('B', 'D', users)!;
  assert.equal(dForB.localLevel, 1);
  assert.equal(dForB.localPosition, 'A');
  assert.equal(dForB.globalPosition, 'C');
  const dForA = resolveLocalPosition('A', 'D', users)!;
  assert.equal(dForA.localLevel, 2);
  assert.equal(dForA.localPosition, 'B');
  assert.equal(dForA.globalPosition, 'C');
});

test('global position is viewer-independent and referral attribution is viewer-relative', () => {
  const users: PlacementRef[] = [
    { id: 'DX-482917', username: 'tgex_head', fullName: 'TGEX Head', placementParentId: 'TGEX-ROOT-01', placementOffset: 1, placementDepth: 0 },
    { id: 'DX-764190', username: 'adcwecwc', fullName: 'samankarimianweb', sponsorId: 'DX-482917', placementParentId: 'DX-482917', placementOffset: 1, placementDepth: 1, globalPosition: 'A' },
    { id: 'DX-792986', username: 'guess_YT', fullName: 'letsguesswhatyt', sponsorId: 'DX-764190', placementParentId: 'DX-764190', placementOffset: 1, placementDepth: 2, globalPosition: 'B' },
    { id: 'DX-325552', username: 'sami_cro', fullName: 'samankarimian12', sponsorId: 'DX-764190', placementParentId: 'DX-764190', placementOffset: 2, placementDepth: 3, globalPosition: 'C' },
    { id: 'DX-823322', username: 'ali_teamup', fullName: 'teamupaisupport', sponsorId: 'DX-792986', placementParentId: 'DX-792986', placementOffset: 3, placementDepth: 5, globalPosition: 'E' }
  ];

  // Same Global E5 for every viewer, different Local Position per viewer.
  // WEB -> LET (offset 1) -> TEAM (offset 3) = local 4/20 (D).
  const webView = resolveLocalPosition('DX-764190', 'DX-823322', users)!;
  assert.equal(webView.globalLevel, 5);
  assert.equal(webView.globalPosition, 'E');
  assert.equal(webView.localLevel, 4);
  assert.equal(webView.localPosition, 'D');

  // LET -> TEAM (offset 3) = local 3/20 (C); LET is owner 0/20 on his own dashboard.
  const guessView = resolveLocalPosition('DX-792986', 'DX-823322', users)!;
  assert.equal(guessView.globalLevel, 5, 'Global Position must not depend on the viewer');
  assert.equal(guessView.globalPosition, 'E');
  assert.equal(guessView.localLevel, 3);
  assert.equal(guessView.localPosition, 'C');

  const guessOwner = resolveLocalPosition('DX-792986', 'DX-792986', users)!;
  assert.equal(guessOwner.isRoot, true);
  assert.equal(guessOwner.localLevel, 0);
  assert.equal(guessOwner.localPosition, '');
  assert.equal(guessOwner.globalPosition, 'B');

  // Even a partial viewer slice (missing ancestors) must keep stored global depth.
  const partial = users.filter(u => u.id === 'DX-792986' || u.id === 'DX-823322');
  const partialView = resolveLocalPosition('DX-792986', 'DX-823322', partial)!;
  assert.equal(partialView.globalLevel, 5);
  assert.equal(partialView.globalPosition, 'E');
  assert.equal(partialView.localLevel, 3);

  // Direct/Indirect attribution follows sponsorId relative to the viewer.
  assert.equal(resolveReferralAttribution('DX-764190', 'DX-325552', users)!.status, 'direct');
  assert.equal(resolveReferralAttribution('DX-764190', 'DX-792986', users)!.status, 'direct');
  assert.equal(resolveReferralAttribution('usr_764190', 'DX-325552', users)!.status, 'direct', 'usr_/DX- id variants are the same viewer');
  const teamOnWeb = resolveReferralAttribution('DX-764190', 'DX-823322', users)!;
  assert.equal(teamOnWeb.status, 'indirect');
  assert.equal(teamOnWeb.referrerId, 'DX-792986');
  assert.equal(teamOnWeb.referrerUsername, 'guess_YT');
  const teamOnGuess = resolveReferralAttribution('DX-792986', 'DX-823322', users)!;
  assert.equal(teamOnGuess.status, 'direct');
  assert.equal(teamOnGuess.referrerId, 'DX-792986');
  assert.equal(resolveReferralAttribution('DX-764190', 'DX-764190', users)!.status, 'owner');

  // Missing referral attribution is Unknown, never silently Indirect.
  const orphan: PlacementRef = { id: 'ORPHAN', sponsorId: '', placementParentId: 'DX-764190', placementOffset: 1, placementDepth: 2 };
  assert.equal(resolveReferralAttribution('DX-764190', 'ORPHAN', [...users, orphan])!.status, 'unknown');
});

test('shared position labels: owner wording (no 0/20), local 1/20..20/20, canonical global C3', () => {
  assert.equal(formatLocalPositionLabel(4, 'D', true), 'جایگاه 4/20');
  assert.equal(formatLocalPositionLabel(4, 'D', false), 'Local Position 4/20');
  assert.equal(formatLocalPositionLabel(1, 'A', true), 'جایگاه 1/20');
  assert.equal(formatLocalPositionLabel(0, '', true), 'مالک شبکه محلی شخصی');
  assert.equal(formatLocalPositionLabel(0, '', false), 'Owner of your personal local network');
  assert.equal(formatLocalPositionLabel(0, '', true), formatLocalOwnerLabel(true));
  assert.equal(formatLocalPositionLabel(0, '', false), formatLocalOwnerLabel(false));
  assert.ok(!formatLocalPositionLabel(0, '', true).includes('0/20'));
  assert.ok(!formatLocalPositionLabel(0, '', false).includes('0/20'));
  assert.equal(formatLocalPositionLabel(21, '', true), 'جایگاه 20/20');

  assert.equal(formatGlobalPositionLabel('E', 5, true), 'جایگاه سراسری: E5');
  assert.equal(formatGlobalPositionLabel('E', 5, false), 'Global Position: E5');
  assert.equal(formatGlobalPositionLabel('E', undefined, true), 'جایگاه سراسری: E5');
  assert.equal(formatGlobalPositionLabel('AA', 27, false), 'Global Position: AA27');
  assert.equal(formatGlobalPositionLabel('', 0, true), '');

  // Raw CSS/markup strings must never leak as Global Position; numeric seat is authoritative.
  assert.equal(formatGlobalPositionLabel('text-red-500 font-bold', 3, true), 'جایگاه سراسری: C3');
  assert.equal(formatGlobalPositionLabel('text-red-500', 0, true), '');
  assert.equal(formatGlobalPositionCode('bg-[#fff]', 0), '');
  assert.equal(formatGlobalPositionCode('flex', 0), '');
  assert.equal(formatGlobalPositionCode('', 5), 'E5');
  assert.equal(sanitizeGlobalPositionLetter('text-red-500'), '');
  assert.equal(sanitizeGlobalPositionLetter('flex'), '');
  assert.equal(sanitizeGlobalPositionLetter('block'), '');
  assert.equal(resolveGlobalPositionNumberFromLevelString('text-red-500 font-bold'), 0);
  assert.equal(resolveGlobalPositionNumberFromLevelString('Level C'), 3);
  // A CSS-like explicit field is ignored so the real backend level data resolves.
  assert.equal(
    resolveGlobalPositionNumber({ globalPosition: 'text-red-500', level: 'سطح ۳ (Level C)' } as any),
    3
  );
  assert.equal(
    resolveGlobalPositionNumber({ globalPosition: 'flex', level: 'سطح ۵ (Level E)' } as any),
    5
  );
  assert.equal(formatGlobalPositionLabel('text-red-500', resolveGlobalPositionNumber({ globalPosition: 'text-red-500', level: 'Level C' } as any), true), 'جایگاه سراسری: C3');
});

test('rank visibility: accessible local layers follow rank access rules (Starter 3 … Guide+ 20)', () => {
  assert.equal(accessibleLayerCountForRank('Starter'), 3);
  assert.equal(accessibleLayerCountForRank('Stager'), 5);
  assert.equal(accessibleLayerCountForRank('Trainer'), 10);
  assert.equal(accessibleLayerCountForRank('Advisor'), 15);
  assert.equal(accessibleLayerCountForRank('Guide'), 20);
  assert.equal(accessibleLayerCountForRank('Manager'), 20);
  assert.equal(accessibleLayerCountForRank('Senior Manager'), 20);
  assert.equal(accessibleLayerCountForRank('Leader'), 20);
  assert.equal(accessibleLayerCountForRank('Senior Leader'), 20);
  assert.equal(accessibleLayerCountForRank('استارتر (Starter)'), 3);
  assert.equal(accessibleLayerCountForRank('استیجر (Stager)'), 5);
  assert.equal(accessibleLayerCountForRank('ترینر (Trainer)'), 10);
  assert.equal(accessibleLayerCountForRank('مشاور (Advisor)'), 15);
  assert.equal(accessibleLayerCountForRank('راهنما (Guide)'), 20);
  assert.equal(accessibleLayerCountForRank(''), 3);
  assert.equal(accessibleLayerCountForRank('unknown-rank'), 3);

  // Stored/manual admin override wins over the base rank string.
  assert.equal(accessibleLayerCountForRank('Starter', 'rank_advisor'), 15);
  assert.equal(getAccessibleLocalLayerCount('Starter'), 3);
  assert.equal(getAccessibleLocalLayerCount('Starter', undefined, undefined, 'rank_trainer'), 10);
  assert.equal(getAccessibleLocalLayerCount('راهنما (Guide)'), 20);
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
