// ============================================================
// TGEX — Positioning model (shared, pure, no DB / DOM access).
//
// Separates two independent relationships:
//   • Sponsor relationship   : who invited the member (permanent `sponsorId`)
//   • Placement relationship : where the member sits in the network
//                              (`placementParentId` + `placementOffset`)
//
// Placement depth is measured with WEIGHTED edges: every member has a
// `placementOffset` (default 1) that states how many levels below their
// placement parent they sit. `placementDepth` is the canonical numeric
// global depth (sum of offsets from the apex root); the Excel-style letter
// (`A..Z, AA, AB, ...`) is a DISPLAY-ONLY label and never drives money.
//
// The strategy for commission calculation is explicit & configurable via
// `MatrixPolicy` — unresolved business rules are never hard-coded here.
// ============================================================

export type PlacementStatus = 'PENDING_PLACEMENT' | 'ACTIVE';

export const PLACEMENT_STATUS: Record<'PENDING' | 'ACTIVE', PlacementStatus> = {
  PENDING: 'PENDING_PLACEMENT',
  ACTIVE: 'ACTIVE'
};

export type PlacementAction =
  | 'INITIAL_PLACEMENT'
  | 'REPLACEMENT'
  | 'ADMIN_OVERRIDE'
  | 'REJECTED_ATTEMPT';

export type PlacementActorRole = 'sponsor' | 'admin';

/** A member is "placed & active" unless explicitly flagged PENDING_PLACEMENT. */
export function isPlacementActive(u?: { placementStatus?: string | null } | null): boolean {
  if (!u) return false;
  const s = (u as any).placementStatus;
  return !s || s === PLACEMENT_STATUS.ACTIVE;
}

/** Weighted edge length between a member and their placement parent (>= 1). */
export function placementOffsetOf(u?: { placementOffset?: number | null } | null): number {
  const raw = Number((u as any)?.placementOffset);
  if (!Number.isFinite(raw) || raw < 1) return 1;
  return Math.floor(raw);
}

// ------------------------------------------------------------
// Excel-style position labels (display only — numeric depth is canonical)
// 1 -> A, 2 -> B, 26 -> Z, 27 -> AA, 28 -> AB, 52 -> AZ, 53 -> BA ...
// ------------------------------------------------------------
const POSITION_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function positionLabelFromNumber(n: number): string {
  if (!Number.isFinite(n) || n < 1) return '';
  let num = Math.floor(n);
  let out = '';
  while (num > 0) {
    const rem = (num - 1) % 26;
    out = POSITION_ALPHABET[rem] + out;
    num = Math.floor((num - 1) / 26);
  }
  return out;
}

/** Inverse of {@link positionLabelFromNumber}: 'A' -> 1, 'Z' -> 26, 'AA' -> 27. */
export function positionNumberFromLabel(label?: string | null): number {
  const l = String(label || '').trim().toUpperCase();
  if (!l || !/^[A-Z]+$/.test(l)) return 0;
  let n = 0;
  for (const ch of l) n = n * 26 + (POSITION_ALPHABET.indexOf(ch) + 1);
  return n;
}

// ------------------------------------------------------------
// Matrix policy — explicitly configurable commission interpretation.
// Unresolved business rules (compression / roll-up) are NEVER silently
// baked in: they are flags on this policy, persisted in `platform_settings`.
// ------------------------------------------------------------
export interface MatrixPolicy {
  /** Which ancestry drives the 14% / 20-level matrix. */
  basis: 'sponsor' | 'placement';
  /** Skip ineligible ancestors so downline "compresses up" (legacy behaviour). */
  compression: boolean;
  /** When a beneficiary's rank unlocks fewer levels than the level index, roll up to the next unlocked upline (legacy behaviour). */
  rollUp: boolean;
  /** Commission window size (contractual 20 levels). */
  windowLevels: number;
}

/** Exact legacy behaviour (sponsor chain + compression + roll-up). */
export const LEGACY_MATRIX_POLICY: MatrixPolicy = {
  basis: 'sponsor',
  compression: true,
  rollUp: true,
  windowLevels: 20
};

/** New model described by the owner: placement path, structural levels, independent windows. */
export const PLACEMENT_MATRIX_POLICY: MatrixPolicy = {
  basis: 'placement',
  compression: false,
  rollUp: false,
  windowLevels: 20
};

/** Default policy seeded into a fresh database (new model; compression/roll-up off). */
export const DEFAULT_PLATFORM_MATRIX_POLICY: MatrixPolicy = PLACEMENT_MATRIX_POLICY;

export function normalizeMatrixPolicy(input?: Partial<MatrixPolicy> | null): MatrixPolicy {
  const p = input || {};
  const basis = p.basis === 'placement' ? 'placement' : p.basis === 'sponsor' ? 'sponsor' : LEGACY_MATRIX_POLICY.basis;
  const win = Number(p.windowLevels);
  return {
    basis,
    compression: p.compression === undefined ? LEGACY_MATRIX_POLICY.compression : Boolean(p.compression),
    rollUp: p.rollUp === undefined ? LEGACY_MATRIX_POLICY.rollUp : Boolean(p.rollUp),
    windowLevels: Number.isFinite(win) && win >= 1 ? Math.min(200, Math.floor(win)) : 20
  };
}

/** Platform-settings keys that store the policy (shared by server & client). */
export const MATRIX_POLICY_SETTING_KEYS = {
  basis: 'MATRIX_BASIS',
  compression: 'MATRIX_COMPRESSION',
  rollUp: 'MATRIX_ROLLUP',
  windowLevels: 'MATRIX_WINDOW_LEVELS'
} as const;

export function matrixPolicyToSettings(policy: MatrixPolicy): Record<string, string> {
  const p = normalizeMatrixPolicy(policy);
  return {
    [MATRIX_POLICY_SETTING_KEYS.basis]: p.basis,
    [MATRIX_POLICY_SETTING_KEYS.compression]: p.compression ? '1' : '0',
    [MATRIX_POLICY_SETTING_KEYS.rollUp]: p.rollUp ? '1' : '0',
    [MATRIX_POLICY_SETTING_KEYS.windowLevels]: String(p.windowLevels)
  };
}

export function matrixPolicyFromSettings(settings: Record<string, string | undefined>): MatrixPolicy {
  const s = settings || {};
  const basisRaw = String(s[MATRIX_POLICY_SETTING_KEYS.basis] ?? '').toLowerCase();
  const bool = (v: string | undefined, fallback: boolean) => {
    if (v === undefined || v === null || v === '') return fallback;
    return v === '1' || v.toLowerCase() === 'true';
  };
  return normalizeMatrixPolicy({
    basis: basisRaw === 'placement' ? 'placement' : basisRaw === 'sponsor' ? 'sponsor' : undefined,
    compression: bool(s[MATRIX_POLICY_SETTING_KEYS.compression], LEGACY_MATRIX_POLICY.compression),
    rollUp: bool(s[MATRIX_POLICY_SETTING_KEYS.rollUp], LEGACY_MATRIX_POLICY.rollUp),
    windowLevels: s[MATRIX_POLICY_SETTING_KEYS.windowLevels]
      ? Number(s[MATRIX_POLICY_SETTING_KEYS.windowLevels])
      : 20
  });
}

// ------------------------------------------------------------
// Placement ancestry (weighted, cycle-safe, pure)
// ------------------------------------------------------------
export interface PlacementRef {
  id: string;
  placementParentId?: string | null;
  placementOffset?: number | null;
  placementStatus?: string | null;
  placementDepth?: number | null;
  globalPosition?: string | null;
  sponsorId?: string | null;
  sponsorName?: string | null;
  email?: string | null;
  referralCode?: string | null;
  fullName?: string;
  username?: string;
  rank?: string;
  volumeUsdt?: number;
}

function refKey(ref?: string | null): string {
  return String(ref || '').trim().toLowerCase();
}

/** Canonical identity: case-insensitive, strips legacy `usr_` / `dx-` / `tgex-` prefixes. */
export function canonicalUserId(ref?: string | null): string {
  const v = refKey(ref);
  if (!v || v.includes('@')) return v;
  return v.replace(/^(?:usr_|dx-|tgex-|tgex academy-)/, '');
}

/** True when two references point to the same member (handles `DX-` vs `usr_` ids). */
export function sameUserIdentity(a?: string | null, b?: string | null): boolean {
  const ka = refKey(a);
  const kb = refKey(b);
  if (!ka || !kb) return false;
  if (ka === kb) return true;
  return canonicalUserId(ka) === canonicalUserId(kb);
}

/** Resolve any stored member reference (id / email / username / referral code). */
export function findUserByRef<T extends PlacementRef>(
  users: T[],
  ref?: string | null
): T | undefined {
  const query = refKey(ref);
  if (!query) return undefined;
  const canon = canonicalUserId(query);
  for (const u of users || []) {
    if (!u || !u.id) continue;
    const id = refKey(u.id);
    if (id === query) return u;
    const email = refKey((u as any).email);
    if (email && email === query) return u;
    const username = refKey(u.username);
    if (username && username === query) return u;
    const referralCode = refKey((u as any).referralCode);
    if (referralCode && referralCode === query) return u;
    if (canon && canonicalUserId(id) === canon) return u;
  }
  return undefined;
}

function isVirtualRef(ref?: string | null): boolean {
  const c = refKey(ref);
  return !c || c === 'root' || c === 'tgex-root' || c === 'tgex-root-01' || c === 'tgex_root';
}

function indexUsers<T extends PlacementRef>(users: T[]): Map<string, T> {
  const map = new Map<string, T>();
  for (const u of users || []) {
    if (!u || !u.id) continue;
    map.set(refKey(u.id), u);
  }
  return map;
}

export function findPlacementParent<T extends PlacementRef>(byId: Map<string, T>, child: PlacementRef): T | undefined {
  const ref = child.placementParentId;
  if (!ref || isVirtualRef(ref)) return undefined;
  let parent = byId.get(refKey(ref));
  if (!parent) {
    parent = findUserByRef(Array.from(byId.values()), ref);
  }
  if (!parent || refKey(parent.id) === refKey(child.id)) return undefined;
  return parent;
}

/**
 * Weighted placement depth of every member (distance from their placement
 * root, summing `placementOffset` along the path). Roots and cycle members
 * resolve to 0; unreachable nodes never throw.
 */
export function computePlacementDepths<T extends PlacementRef>(users: T[]): Map<string, number> {
  const byId = indexUsers(users);
  const childrenOf = new Map<string, T[]>();
  const roots: T[] = [];
  for (const u of byId.values()) {
    const parent = findPlacementParent(byId, u);
    if (!parent) {
      roots.push(u);
      continue;
    }
    const pk = refKey(parent.id);
    if (!childrenOf.has(pk)) childrenOf.set(pk, []);
    childrenOf.get(pk)!.push(u);
  }

  const depths = new Map<string, number>();
  const queue: T[] = [...roots];
  for (const r of roots) depths.set(r.id, 0);
  let guard = 0;
  while (queue.length > 0 && guard < byId.size * 4 + 16) {
    guard++;
    const node = queue.shift()!;
    const nodeDepth = depths.get(node.id) ?? 0;
    for (const child of childrenOf.get(refKey(node.id)) || []) {
      if (depths.has(child.id)) continue; // cycle / already visited
      depths.set(child.id, nodeDepth + placementOffsetOf(child));
      queue.push(child);
    }
  }
  // Any node not reached (pure cycle) resolves to depth 0.
  for (const u of byId.values()) if (!depths.has(u.id)) depths.set(u.id, 0);
  return depths;
}

export interface PlacementAncestor<T extends PlacementRef> {
  ancestor: T;
  /** Weighted local level of the starting member relative to this ancestor (>= 1). */
  level: number;
}

/**
 * Walks UP the placement path from `userId`, returning ancestors nearest-first
 * with their weighted local level. Stops at virtual roots, missing parents,
 * cycles, or once the accumulated level exceeds `maxLevel`.
 */
export function getPlacementAncestors<T extends PlacementRef>(
  users: T[],
  userId: string,
  maxLevel: number = 20,
  options?: { includePending?: boolean }
): PlacementAncestor<T>[] {
  const byId = indexUsers(users);
  let cur = byId.get(refKey(userId));
  if (!cur) return [];
  const includePending = options?.includePending === true;
  const out: PlacementAncestor<T>[] = [];
  const seen = new Set<string>([refKey(cur.id)]);
  let level = 0;
  let guard = 0;
  while (cur && guard < byId.size + 4) {
    guard++;
    const parent = findPlacementParent(byId, cur);
    if (!parent) break;
    const pk = refKey(parent.id);
    if (seen.has(pk)) break;
    seen.add(pk);
    level += placementOffsetOf(cur);
    if (level > maxLevel) break;
    if (includePending || isPlacementActive(parent)) {
      out.push({ ancestor: parent, level });
    }
    cur = parent;
  }
  return out;
}

/** Direct placement children of `parentId` (placed-active members only by default). */
export function getPlacementChildrenOf<T extends PlacementRef>(
  users: T[],
  parentId: string,
  options?: { includePending?: boolean }
): T[] {
  const target = refKey(parentId);
  if (!target) return [];
  const includePending = options?.includePending === true;
  return (users || []).filter(u => {
    if (!u || refKey(u.id) === target) return false;
    if (!includePending && !isPlacementActive(u)) return false;
    return refKey(u.placementParentId) === target;
  });
}

export interface LocalPositionResolution {
  viewerId: string;
  targetUserId: string;
  isRoot: boolean;
  isInLocalNetwork: boolean;
  /** Viewer-relative local layer (owner = 0, weighted placement offsets added downline: first placed = 1, offset 2 = 2, ...). */
  localLevel: number;
  /** Letter label for the local layer (A = 1, B = 2 ...). Empty for the owner (0) and outside the viewer's network. */
  localPosition: string;
  /** Commission matrix level (owner = 0/outside matrix; first placed offset-1 member = 1, offset-2 = 2). */
  commissionLevel: number;
  /** Global seat in the whole TGEX Hybrid System (weighted depth from the apex). */
  globalLevel: number;
  globalPosition: string;
  parentId: string;
}

/**
 * Single source of truth for viewer-relative positioning.
 *
 * Global position is the weighted placement depth from the network apex.
 * Local position is resolved fresh for every viewer by walking the target's
 * placement ancestry up to that viewer and summing placement offsets. The
 * dashboard owner is always 0/20 and sits outside the 20-layer matrix; the
 * first placed member below the owner is 1/20 (Layer A). It is never persisted
 * on the target user, so the same member resolves differently on every
 * viewer's dashboard while their Global position stays unchanged.
 */
function hasCompletePlacementAncestry<T extends PlacementRef>(
  target: T,
  byId: Map<string, T>
): boolean {
  let cur: T | undefined = target;
  const seen = new Set<string>([refKey(target.id)]);
  let guard = 0;
  while (cur && guard < byId.size + 4) {
    guard++;
    const ref = cur.placementParentId;
    if (!ref || isVirtualRef(ref)) return true;
    const parent = byId.get(refKey(ref)) || findUserByRef(Array.from(byId.values()), ref);
    if (!parent) return false;
    const pk = refKey(parent.id);
    if (seen.has(pk)) return false;
    seen.add(pk);
    cur = parent;
  }
  return false;
}

export function resolveLocalPosition<T extends PlacementRef>(
  viewerId: string,
  targetId: string,
  users: T[]
): LocalPositionResolution | null {
  const byId = indexUsers(users);
  const viewer = findUserByRef(users, viewerId) || byId.get(refKey(viewerId));
  const target = findUserByRef(users, targetId) || byId.get(refKey(targetId));
  if (!viewer || !target) return null;

  const depths = computePlacementDepths(users);
  const globalLevel = (() => {
    const status = String(target.placementStatus || 'ACTIVE').toUpperCase();
    const rawStored = (target as any).placementDepth;
    const hasStored = status !== 'PENDING_PLACEMENT'
      && rawStored !== null
      && rawStored !== undefined
      && Number.isFinite(Number(rawStored))
      && Number(rawStored) >= 0;
    const stored = hasStored ? Math.floor(Number(rawStored)) : null;
    const computed = depths.get(target.id) ?? 0;
    const storedLetter = positionNumberFromLabel((target as any).globalPosition);
    const completeAncestry = hasCompletePlacementAncestry(target, byId);
    // Canonical website-wide seat first (never viewer-relative). When the
    // complete placement chain is available, compute it from the tree itself;
    // otherwise fall back to the canonical stored depth / global letter.
    if (completeAncestry && computed > 0) return computed;
    if (stored !== null && stored > 0) return stored;
    if (storedLetter > 0) return storedLetter;
    if (computed > 0) return computed;
    return stored ?? 0;
  })();
  const globalPosition = positionLabelFromNumber(globalLevel);

  let commissionLevel = 0;
  let isInLocalNetwork = false;
  let cursor: T | undefined = target;
  const seen = new Set<string>([refKey(target.id)]);
  let guard = 0;
  while (cursor && guard < byId.size + 4) {
    guard++;
    if (sameUserIdentity(cursor.id, viewer.id)) {
      isInLocalNetwork = true;
      break;
    }
    const parent = findPlacementParent(byId, cursor);
    if (!parent) break;
    const pk = refKey(parent.id);
    if (seen.has(pk)) break;
    seen.add(pk);
    commissionLevel += placementOffsetOf(cursor);
    cursor = parent;
  }

  const isRoot = sameUserIdentity(viewer.id, target.id);
  if (isRoot) {
    isInLocalNetwork = true;
    commissionLevel = 0;
  }
  // The network owner sits OUTSIDE the 20-layer matrix at 0/20. The first
  // placed member below the owner is 1/20 (Layer A); weighted offsets below
  // the owner map directly to local levels (offset 2 -> 2/20 Layer B, etc.).
  const localLevel = isInLocalNetwork ? commissionLevel : 0;
  return {
    viewerId: viewer.id,
    targetUserId: target.id,
    isRoot,
    isInLocalNetwork,
    localLevel,
    localPosition: isInLocalNetwork && localLevel > 0 ? positionLabelFromNumber(localLevel) : '',
    commissionLevel: isInLocalNetwork ? commissionLevel : 0,
    globalLevel,
    globalPosition,
    parentId: target.placementParentId || ''
  };
}

/** Shared owner wording: the owner is outside the matrix, never a 0/20 tier. */
export function formatLocalOwnerLabel(isFa: boolean = true): string {
  return isFa ? 'مالک شبکه محلی شخصی' : 'Owner of your personal local network';
}

/**
 * Shared UI label: Local Position is always viewer-relative and capped at 20.
 * Level 0 is the network owner, which sits OUTSIDE the 20-layer matrix; it is
 * rendered with explicit owner wording instead of a confusing "0/20" label.
 */
export function formatLocalPositionLabel(levelNumber: number, _letter?: string | null, isFa: boolean = true): string {
  const raw = Number(levelNumber);
  if (!Number.isFinite(raw) || raw < 0) return '';
  const n = Math.min(Math.floor(raw), 20);
  if (n === 0) return formatLocalOwnerLabel(isFa);
  return isFa ? `جایگاه ${n}/20` : `Local Position ${n}/20`;
}

/** CSS utility tokens that look like letters but must never be parsed as a Global Position. */
const CSS_TOKEN_LIKE_LETTERS = new Set([
  'FLEX', 'GRID', 'BLOCK', 'INLINE', 'HIDDEN', 'CONTENTS', 'TABLE', 'NONE',
  'STATIC', 'FIXED', 'ABSOLUTE', 'RELATIVE', 'VISIBLE', 'INVISIBLE', 'TRUNCATE'
]);

/** Keeps only a real Excel-style Global Position letter (A..Z, AA..). */
export function sanitizeGlobalPositionLetter(letter?: string | null): string {
  const raw = String(letter ?? '').trim().toUpperCase();
  if (!/^[A-Z]{1,4}$/.test(raw)) return '';
  if (CSS_TOKEN_LIKE_LETTERS.has(raw)) return '';
  return raw;
}

/**
 * Canonical Global Position code (letter + number, e.g. "C3"). The letter is
 * always derived from the authoritative numeric seat when present, so raw CSS
 * class strings or malformed values can never leak into the UI.
 */
export function formatGlobalPositionCode(letter?: string | null, number?: number | null): string {
  const rawNumber = Number(number);
  const n = Number.isFinite(rawNumber) && rawNumber > 0
    ? Math.floor(rawNumber)
    : positionNumberFromLabel(sanitizeGlobalPositionLetter(letter));
  if (n <= 0) return '';
  return `${positionLabelFromNumber(n)}${n}`;
}

/** Shared UI label: Global Position is website-wide, uncapped, e.g. جایگاه سراسری: C3. */
export function formatGlobalPositionLabel(letter?: string | null, number?: number | null, isFa: boolean = true): string {
  const code = formatGlobalPositionCode(letter, number);
  if (!code) return '';
  return isFa ? `جایگاه سراسری: ${code}` : `Global Position: ${code}`;
}

export type ReferralStatus = 'owner' | 'direct' | 'indirect' | 'unknown';

export interface ReferralAttribution {
  viewerId: string;
  targetUserId: string;
  status: ReferralStatus;
  /** Actual recorded referrer resolved from the target's sponsorId. */
  referrerId: string;
  referrerUsername: string;
  referrerName: string;
  sponsorId: string;
}

/**
 * Viewer-relative referral attribution, kept strictly separate from both
 * Global and Local positioning. Direct means the viewer IS the target's
 * recorded sponsor/referrer; Indirect means the target is in the viewer's
 * placement network but was referred by someone else; missing attribution is
 * Unknown (never silently downgraded to Indirect).
 */
export function resolveReferralAttribution<T extends PlacementRef>(
  viewerId: string,
  targetId: string,
  users: T[]
): ReferralAttribution | null {
  const viewer = findUserByRef(users, viewerId);
  const target = findUserByRef(users, targetId);
  if (!viewer || !target) return null;
  const sponsorId = String((target as any).sponsorId || '').trim();
  const referrer = sponsorId ? findUserByRef(users, sponsorId) : undefined;
  const base = {
    viewerId: viewer.id,
    targetUserId: target.id,
    referrerId: referrer?.id || '',
    referrerUsername: referrer?.username || '',
    referrerName: referrer?.fullName || '',
    sponsorId
  };
  if (sameUserIdentity(viewer.id, target.id)) {
    return { ...base, status: 'owner' };
  }
  if (!sponsorId || !referrer) {
    return { ...base, status: 'unknown' };
  }
  if (sameUserIdentity(viewer.id, referrer.id)) {
    return { ...base, status: 'direct' };
  }
  const byId = indexUsers(users);
  let cursor: T | undefined = target;
  const seen = new Set<string>([refKey(target.id)]);
  let belongsToNetwork = false;
  let guard = 0;
  while (cursor && guard < byId.size + 4) {
    guard++;
    if (sameUserIdentity(cursor.id, viewer.id)) {
      belongsToNetwork = true;
      break;
    }
    const parent = findPlacementParent(byId, cursor);
    if (!parent) break;
    const pk = refKey(parent.id);
    if (seen.has(pk)) break;
    seen.add(pk);
    cursor = parent;
  }
  return { ...base, status: belongsToNetwork ? 'indirect' : 'unknown' };
}

export interface PlacementTreeValidation {
  valid: boolean;
  cycles: string[];
  orphanParents: Array<{ userId: string; parentId: string }>;
  selfParents: string[];
  duplicateDepths: Array<{ userId: string; stored: number; computed: number }>;
}

/** Read-only structural validation used before any migration/backfill. */
export function validatePlacementTree<T extends PlacementRef & { placementDepth?: number | null }>(
  users: T[]
): PlacementTreeValidation {
  const byId = indexUsers(users);
  const cycles: string[] = [];
  const orphanParents: Array<{ userId: string; parentId: string }> = [];
  const selfParents: string[] = [];
  const duplicateDepths: Array<{ userId: string; stored: number; computed: number }> = [];

  for (const u of byId.values()) {
    const ref = u.placementParentId;
    if (!ref || isVirtualRef(ref)) continue;
    if (refKey(ref) === refKey(u.id)) {
      selfParents.push(u.id);
      continue;
    }
    if (!byId.has(refKey(ref))) {
      orphanParents.push({ userId: u.id, parentId: String(ref) });
    }
  }

  const depths = computePlacementDepths(users);
  for (const u of byId.values()) {
    if (u.placementDepth !== undefined && u.placementDepth !== null) {
      const computed = depths.get(u.id) ?? 0;
      if (Number(u.placementDepth) !== computed) {
        duplicateDepths.push({ userId: u.id, stored: Number(u.placementDepth), computed });
      }
    }
  }

  // Cycle detection via path walking.
  for (const u of byId.values()) {
    const seen = new Set<string>();
    let cur: T | undefined = u;
    let steps = 0;
    while (cur && steps < byId.size + 2) {
      steps++;
      const k = refKey(cur.id);
      if (seen.has(k)) {
        if (!cycles.includes(u.id)) cycles.push(u.id);
        break;
      }
      seen.add(k);
      cur = findPlacementParent(byId, cur);
    }
  }

  return {
    valid: cycles.length === 0 && orphanParents.length === 0 && selfParents.length === 0,
    cycles,
    orphanParents,
    selfParents,
    duplicateDepths
  };
}
