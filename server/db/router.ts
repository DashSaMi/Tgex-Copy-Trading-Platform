// ============================================================
// Express router exposing the SQLite-backed data layer at /api/db/*
//
// Security model (post-audit remediation S-1 / S-3 / S-4):
//  - Only `/health` is public. Every other route requires either a server-issued
//    user session (`Authorization: Bearer us_<hex>` from /api/auth/session) or a
//    server-side admin token verified via `options.verifyAdmin`.
//  - A valid user session is NEVER treated as admin authorization. Admin routes
//    call `requireAdmin` exclusively.
//  - Ordinary users may only read/write their OWN private data; all other
//    members' financial fields, withdrawals, documents, rank overrides and
//    ledger rows are out of reach.
//  - Client-sourced user upserts pass `{ clientWrite: true }` so authoritative
//    financial / rank / eligibility / placement fields are never overwritten.
// ============================================================
import { Router, type Request, type Response } from 'express';
import type { DbUser, WithdrawalRow } from './types';
import { getDatabaseEngine } from './database';
import {
  getAllUsers,
  getUserById,
  upsertUser,
  bulkUpsertUsers,
  markUserDeleted,
  unmarkUserDeleted,
  getSnapshot,
  getSnapshotForUser,
  getRelative20LevelsForUser,
  getLocalPositionForViewer,
  getNetworkUsersForUser,
  recalculateAllNetworkEarnings,
  applyCallexSummary,
  resolveCallexPendingReview,
  seedTestAccountBalance,
  getCommissionLedger,
  getCommissionLedgerForUser,
  getCommissionLevels,
  listWithdrawals,
  getWithdrawalsForUser,
  upsertWithdrawal,
  replaceWithdrawals,
  getAllDocuments,
  getPublicDocuments,
  putDocument,
  putDocuments,
  isProtectedDocumentKey,
  getAllRankOverrides,
  setRankOverride,
  getAuthSession,
  getPendingPlacements,
  assignPlacement,
  getPlacementHistory,
  listPositioningRules,
  upsertPositioningRule,
  deletePositioningRule,
  resolvePositioningRuleForUser,
  getMatrixPolicy,
  setMatrixPolicy,
  getPlatformSettings,
  setPlatformSetting,
  listCommissionPeriods,
  finalizeCommissionPeriod,
  getPublicContent,
  updateUserByAdmin,
  updateOwnProfile,
  updateCommissionLevel,
  listSupportTickets,
  getSupportTicket,
  createSupportTicket,
  addSupportTicketMessage,
  endSupportTicket,
  rateSupportTicket,
  listAdminAccounts,
  createAdminAccount,
  setAdminAccountStatus,
  listRankConfigs,
  updateRankConfig
} from './repository';

export interface DbRouterOptions {
  /** Verifies an admin Bearer token (implemented in server.ts). */
  verifyAdmin?: (req: Request) => { sub: string; role: string } | null;
}

type Actor =
  | { kind: 'admin'; sub: string; role: string }
  | { kind: 'user'; user: DbUser; token: string };

function bearerToken(req: Request): string {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7).trim() : '';
}

const USER_WRITABLE_DOC_KEYS = new Set([
  'blog_liked_slugs',
  'blog_viewed_slugs',
  'blog_visitor_id'
]);

function userKeyVariants(user: DbUser): string[] {
  const clean = String(user.id || '').toLowerCase().trim().replace(/^usr_/, '').replace(/^dx-/, '').replace(/^tgex-/, '');
  return Array.from(new Set([
    String(user.id || '').toLowerCase(),
    String(user.email || '').toLowerCase(),
    clean,
    clean ? `dx-${clean}` : '',
    clean ? `usr_${clean}` : ''
  ].filter(Boolean)));
}

function isUserWritableDocKey(key: string, actor?: Actor): boolean {
  const k = String(key || '');
  if (USER_WRITABLE_DOC_KEYS.has(k) || k.startsWith('ad_board_')) return true;
  if (actor?.kind === 'user') {
    const variants = userKeyVariants(actor.user);
    if (k.startsWith('user_notifications_v1_')) {
      const suffix = k.slice('user_notifications_v1_'.length).toLowerCase();
      return variants.includes(suffix);
    }
    if (k.startsWith('user_board_')) {
      const suffix = k.slice('user_board_'.length).toLowerCase();
      return variants.includes(suffix);
    }
  }
  return false;
}

function unauthorized(res: Response, code = 'AUTH_REQUIRED', message = 'Authentication required') {
  return res.status(401).json({ success: false, code, message });
}

function forbidden(res: Response, code = 'NOT_AUTHORIZED', message = 'Not authorized') {
  return res.status(403).json({ success: false, code, message });
}

export function createDbRouter(options: DbRouterOptions = {}): Router {
  const router = Router();

  const resolveUser = (req: Request): { session: { token: string; user_id: string }; user: DbUser } | null => {
    const token = bearerToken(req);
    if (!token) return null;
    const session = getAuthSession(token);
    if (!session) return null;
    const user = getUserById(session.user_id);
    return user ? { session, user } : null;
  };

  const resolveAdmin = (req: Request): { sub: string; role: string } | null => {
    if (!options.verifyAdmin) return null;
    try {
      return options.verifyAdmin(req);
    } catch {
      return null;
    }
  };

  /** Admin tokens take precedence over user sessions so admin Bearer calls work. */
  const resolveActor = (req: Request): Actor | null => {
    const admin = resolveAdmin(req);
    if (admin) return { kind: 'admin', sub: admin.sub, role: admin.role };
    const user = resolveUser(req);
    if (user) return { kind: 'user', user: user.user, token: user.session.token };
    return null;
  };

  const requireAuth = (req: Request, res: Response): Actor | null => {
    const actor = resolveActor(req);
    if (!actor) unauthorized(res);
    return actor;
  };

  const requireAdmin = (req: Request, res: Response): { sub: string; role: string } | null => {
    const admin = resolveAdmin(req);
    if (!admin) unauthorized(res, 'ADMIN_AUTH_REQUIRED', 'Admin token required');
    return admin;
  };

  // ============================================================
  // Public health only — no user counts, documents or financial data.
  // ============================================================
  router.get('/health', (_req, res) => {
    res.json({ status: 'ok', engine: getDatabaseEngine(), timestamp: new Date().toISOString() });
  });

  // Public content for unauthenticated visitors (blog, CMS, SEO, public settings).
  // Never includes users, withdrawals, credentials or private documents.
  router.get('/public', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ success: true, ...getPublicContent() });
  });

  // Public support ticket intake for visitors on the login / signup screens.
  router.post('/tickets/public', (req, res) => {
    const body = req.body || {};
    const email = String(body.userEmail || '').trim().toLowerCase();
    const category = String(body.category || '').trim();
    const description = String(body.description || '').trim();
    if (!email || !email.includes('@') || !category || !description) {
      return res.status(400).json({ success: false, message: 'email, category and description are required' });
    }
    const ticket = createSupportTicket({
      id: typeof body.id === 'string' && body.id.trim() ? body.id.trim() : undefined,
      userId: '',
      userEmail: email,
      userFullName: String(body.userFullName || email.split('@')[0]),
      category,
      description,
      imageUrl: typeof body.imageUrl === 'string' ? body.imageUrl : undefined
    });
    return res.status(201).json({ success: true, data: ticket });
  });

  // ============================================================
  // Snapshot — admin sees the full store; a user sees ONLY their own
  // private rows plus public content documents.
  // ============================================================
  router.get('/snapshot', (req, res) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    return res.json(actor.kind === 'admin' ? getSnapshot() : getSnapshotForUser(actor.user));
  });

  // ============================================================
  // Users — admin-only listing and mutations. Client writes are
  // protected from overwriting authoritative financial / rank /
  // eligibility / placement fields.
  // ============================================================
  router.get('/users', (req, res) => {
    if (!requireAdmin(req, res)) return;
    return res.json({ success: true, data: getAllUsers() });
  });

  router.get('/users/:id', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const user = getUserById(req.params.id);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    return res.json({ success: true, data: user });
  });

  router.post('/users', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const body = req.body || {};
    if (!body.id || !body.email) return res.status(400).json({ success: false, message: 'id and email are required' });
    // Sponsor / placement / financial / rank fields supplied by an HTTP client
    // are ignored (enforced in repository.upsertUser with clientWrite: true).
    return res.json({ success: true, data: upsertUser(body, { clientWrite: true }) });
  });

  router.put('/users', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const users = Array.isArray(req.body?.users) ? req.body.users : [];
    return res.json({ success: true, count: bulkUpsertUsers(users, { clientWrite: true }) });
  });

  // Clears tombstones so a previously-deleted user can be restored/re-added.
  router.post('/users/restore', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const keys = Array.isArray(req.body?.keys) ? req.body.keys : [];
    unmarkUserDeleted(keys);
    return res.json({ success: true, count: keys.length });
  });

  router.delete('/users/:id', (req, res) => {
    if (!requireAdmin(req, res)) return;
    markUserDeleted([req.params.id]);
    return res.json({ success: true });
  });

  // Admin profile / status edit — only the explicitly allowed fields are written.
  router.patch('/users/:id', (req, res) => {
    if (!requireAdmin(req, res)) return;
    try {
      const updated = updateUserByAdmin(req.params.id, req.body || {});
      if (!updated) return res.status(404).json({ success: false, message: 'User not found' });
      return res.json({ success: true, data: updated });
    } catch (e: any) {
      return res.status(400).json({ success: false, message: String(e?.message || 'Invalid user update') });
    }
  });

  // Member self-service rank upgrade (own override only; validated rank id).
  router.post('/me/rank', (req, res) => {
    const actor = resolveUser(req);
    if (!actor) return unauthorized(res, 'AUTH_REQUIRED', 'A user session is required');
    const rankId = String(req.body?.rankId || '').trim();
    if (!rankId) return res.status(400).json({ success: false, message: 'rankId is required' });
    try {
      setRankOverride(actor.user.id, rankId, 'self');
      if (actor.user.email) setRankOverride(actor.user.email, rankId, 'self');
      return res.json({ success: true });
    } catch (e: any) {
      return res.status(400).json({ success: false, message: String(e?.message || 'Invalid rank') });
    }
  });

  // Member self-service profile / 2FA update (own row only).
  router.patch('/me', (req, res) => {
    const actor = resolveUser(req);
    if (!actor) return unauthorized(res, 'AUTH_REQUIRED', 'A user session is required');
    try {
      const updated = updateOwnProfile(actor.user.id, req.body || {});
      if (!updated) return res.status(404).json({ success: false, message: 'User not found' });
      return res.json({ success: true, data: updated });
    } catch (e: any) {
      return res.status(400).json({ success: false, message: String(e?.message || 'Invalid profile update') });
    }
  });

  // 20-level network for a user (admin only: contains other members' data)
  router.get('/users/:id/network', (req, res) => {
    if (!requireAdmin(req, res)) return;
    return res.json({ success: true, data: getRelative20LevelsForUser(req.params.id) });
  });

  // Viewer-relative Local Position + independent Global Position.
  // The same member resolves differently for each viewer because Local Position
  // is never stored on the member row.
  router.get('/positioning/local/:targetId', (req, res) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    const viewerId = actor.kind === 'admin' ? String(req.query.viewerId || actor.sub || '') : actor.user.id;
    const targetId = req.params.targetId;
    if (!viewerId) return res.status(400).json({ success: false, message: 'viewerId is required' });
    if (actor.kind !== 'admin') {
      const allowed = new Set(getNetworkUsersForUser(actor.user).map(u => u.id.toLowerCase()));
      allowed.add(actor.user.id.toLowerCase());
      if (actor.user.email) allowed.add(actor.user.email.toLowerCase());
      if (!allowed.has(targetId.toLowerCase())) {
        return res.status(403).json({ success: false, message: 'Target is not in your network' });
      }
    }
    const resolved = getLocalPositionForViewer(viewerId, targetId);
    if (!resolved) return res.status(404).json({ success: false, message: 'User not found' });
    return res.json({ success: true, data: resolved });
  });

  // Commission config + ledger (users see only their own ledger rows)
  router.get('/commission-levels', (req, res) => {
    if (!requireAuth(req, res)) return;
    return res.json({ success: true, data: getCommissionLevels() });
  });

  router.put('/commission-levels/:levelNumber', (req, res) => {
    if (!requireAdmin(req, res)) return;
    try {
      const updated = updateCommissionLevel(Number(req.params.levelNumber), Number(req.body?.ratePercent));
      if (!updated) return res.status(404).json({ success: false, message: 'Commission level not found' });
      return res.json({ success: true, data: updated });
    } catch (e: any) {
      return res.status(400).json({ success: false, message: String(e?.message || 'Invalid commission level') });
    }
  });

  router.get('/ledger', (req, res) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    const period = typeof req.query.period === 'string' ? req.query.period : undefined;
    if (actor.kind === 'admin') {
      const beneficiary = typeof req.query.beneficiary === 'string' ? req.query.beneficiary : undefined;
      return res.json({ success: true, data: getCommissionLedger(beneficiary, period) });
    }
    // A normal user never gets to choose whose ledger they read.
    return res.json({ success: true, data: getCommissionLedgerForUser(actor.user.id, period) });
  });

  router.post('/recalculate', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const result = recalculateAllNetworkEarnings();
    return res.json({ success: true, data: getSnapshot(), result });
  });

  // ============================================================
  // Positioning: pending referrals, assignment, history, rules, policy
  // ============================================================

  /** The acting sponsor's own placement limits (for rendering valid options only). */
  router.get('/placement/options', (req, res) => {
    const actor = resolveUser(req);
    if (!actor) return unauthorized(res, 'AUTH_REQUIRED', 'A user session is required');
    const resolved = resolvePositioningRuleForUser(actor.user);
    return res.json({
      success: true,
      data: {
        rankId: resolved.rankId,
        colorKey: resolved.colorKey,
        source: resolved.source,
        maxPlacementDepth: resolved.maxPlacementDepth,
        maxGlobalDepth: resolved.maxGlobalDepth,
        maxDirectPlacements: resolved.maxDirectPlacements,
        matrixPolicy: getMatrixPolicy()
      }
    });
  });

  router.get('/placement/pending', (req, res) => {
    const actor = resolveUser(req);
    const admin = actor ? null : resolveAdmin(req);
    if (!actor && !admin) {
      return unauthorized(res, 'AUTH_REQUIRED', 'A user session is required');
    }
    if (actor) {
      const resolved = resolvePositioningRuleForUser(actor.user);
      return res.json({
        success: true,
        data: {
          actorRole: 'sponsor',
          pending: getPendingPlacements(actor.user.id),
          options: {
            rankId: resolved.rankId,
            colorKey: resolved.colorKey,
            source: resolved.source,
            maxPlacementDepth: resolved.maxPlacementDepth,
            maxGlobalDepth: resolved.maxGlobalDepth,
            maxDirectPlacements: resolved.maxDirectPlacements
          }
        }
      });
    }
    return res.json({
      success: true,
      data: { actorRole: 'admin', pending: getPendingPlacements(), options: null }
    });
  });

  router.post('/placement/assign', (req, res) => {
    const body = req.body || {};
    const isOverride = body.override === true;
    let actorId = '';
    let actorRole: 'sponsor' | 'admin' = 'sponsor';

    if (isOverride) {
      const admin = resolveAdmin(req);
      if (!admin) return unauthorized(res, 'ADMIN_AUTH_REQUIRED', 'An admin token is required for override');
      actorId = admin.sub;
      actorRole = 'admin';
    } else {
      const actor = resolveUser(req);
      if (!actor) return unauthorized(res, 'AUTH_REQUIRED', 'A user session is required');
      actorId = actor.user.id;
      actorRole = 'sponsor';
    }

    if (!body.targetUserId || typeof body.targetUserId !== 'string') {
      return res.status(400).json({ success: false, code: 'TARGET_REQUIRED', message: 'targetUserId is required' });
    }
    if (!body.requestId || typeof body.requestId !== 'string') {
      return res.status(400).json({ success: false, code: 'REQUEST_ID_REQUIRED', message: 'requestId is required' });
    }

    const outcome = assignPlacement({
      actorId,
      actorRole,
      targetUserId: body.targetUserId,
      // `mode: 'under_self'` explicitly places under the sponsor; otherwise an
      // explicit parentId (or the admin default) is used.
      parentId: body.mode === 'under_self' ? undefined : typeof body.parentId === 'string' ? body.parentId : undefined,
      level:
        body.level === undefined || body.level === null || body.level === ''
          ? body.placementOffset === undefined || body.placementOffset === null || body.placementOffset === ''
            ? undefined
            : Number(body.placementOffset)
          : Number(body.level),
      requestId: body.requestId,
      reason: typeof body.reason === 'string' ? body.reason : undefined,
      override: isOverride
    });

    if (outcome.ok) {
      return res.status(200).json({
        success: true,
        data: outcome.user,
        placement: outcome.placement,
        historyId: outcome.historyId,
        idempotentReplay: outcome.idempotentReplay === true
      });
    }
    return res.status(outcome.status || 400).json({
      success: false,
      code: outcome.code,
      message: outcome.message,
      idempotentReplay: outcome.idempotentReplay === true
    });
  });

  router.get('/placement/history/:userId', (req, res) => {
    const targetId = req.params.userId;
    const actor = resolveUser(req);
    const admin = actor ? null : resolveAdmin(req);
    if (!actor && !admin) return unauthorized(res, 'AUTH_REQUIRED', 'A user session is required');
    if (actor) {
      const target = getUserById(targetId);
      if (!target) return res.status(404).json({ success: false, message: 'User not found' });
      const isSelf = target.id === actor.user.id;
      const isSponsor = !!target.sponsorId && target.sponsorId.toLowerCase() === actor.user.id.toLowerCase();
      if (!isSelf && !isSponsor) {
        return forbidden(res, 'NOT_AUTHORIZED', 'Not allowed to view this placement history');
      }
    }
    const limit = Number(req.query.limit) || 100;
    return res.json({ success: true, data: getPlacementHistory(targetId, limit) });
  });

  // ---- Positioning rules (admin only) ----
  router.get('/placement/rules', (req, res) => {
    if (!requireAdmin(req, res)) return;
    return res.json({ success: true, data: listPositioningRules() });
  });

  router.put('/placement/rules', (req, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    try {
      const rule = upsertPositioningRule(req.body || ({} as any), admin.sub);
      return res.json({ success: true, data: rule });
    } catch (e: any) {
      return res.status(400).json({ success: false, message: String(e?.message || 'Invalid rule') });
    }
  });

  router.delete('/placement/rules/:id', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const ok = deletePositioningRule(req.params.id);
    return res.json({ success: ok });
  });

  // ---- Matrix policy (explicit commission interpretation) ----
  router.get('/placement/policy', (req, res) => {
    if (!requireAuth(req, res)) return;
    return res.json({ success: true, data: { policy: getMatrixPolicy(), settings: getPlatformSettings() } });
  });

  router.put('/placement/policy', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const body = req.body || {};
    const policy = setMatrixPolicy({
      basis: body.basis,
      compression: body.compression,
      rollUp: body.rollUp,
      windowLevels: body.windowLevels
    });
    if (typeof body.reassignEnabled === 'boolean') {
      setPlatformSetting('PLACEMENT_REASSIGN_ENABLED', body.reassignEnabled ? '1' : '0');
    }
    return res.json({ success: true, data: { policy, settings: getPlatformSettings() } });
  });

  // ---- Settlement periods ----
  router.get('/commissions/periods', (req, res) => {
    if (!requireAuth(req, res)) return;
    return res.json({ success: true, data: listCommissionPeriods() });
  });

  router.post('/commissions/periods/:period/finalize', (req, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    try {
      const period = finalizeCommissionPeriod(req.params.period, admin.sub, req.body?.note);
      return res.json({ success: true, data: period });
    } catch (e: any) {
      return res.status(400).json({ success: false, message: String(e?.message || 'Invalid period') });
    }
  });

  // ============================================================
  // Callex sync — admin/server-to-server only. Unauthorized callers
  // can no longer inject profit into the commission base (S-4).
  // ============================================================
  router.post('/callex/apply', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const { email, total_deposits, total_copytrade_profit, total_balance, registered, syncedAt } = req.body || {};
    if (!email) return res.status(400).json({ success: false, message: 'email is required' });
    const user = applyCallexSummary(email, { total_deposits, total_copytrade_profit, total_balance, registered, syncedAt });
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    return res.json({ success: true, data: user });
  });

  router.post('/callex/test-seed', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const { email, depositUsdt, profitUsdt } = req.body || {};
    if (!email) return res.status(400).json({ success: false, message: 'email is required' });
    const user = seedTestAccountBalance(email, depositUsdt, profitUsdt);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    return res.json({ success: true, data: user });
  });

  // Admin decision on a held-out cross-month Callex delta (boundary 'gap_review').
  router.post('/callex/resolve-pending', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const { email, action } = req.body || {};
    if (!email || (action !== 'accept' && action !== 'dismiss')) {
      return res.status(400).json({ success: false, message: 'email and action (accept|dismiss) are required' });
    }
    const user = resolveCallexPendingReview(email, action);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    return res.json({ success: true, data: user });
  });

  // ============================================================
  // Withdrawals — users may read/submit only their own; status and
  // administrative review fields are server-controlled (S-4).
  // ============================================================
  router.get('/withdrawals', (req, res) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    return res.json({
      success: true,
      data: actor.kind === 'admin' ? listWithdrawals() : getWithdrawalsForUser(actor.user.id, actor.user.email)
    });
  });

  router.post('/withdrawals', (req, res) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    const body = req.body || {};
    if (!body.id || !body.userId || !body.walletAddress) {
      return res.status(400).json({ success: false, message: 'id, userId and walletAddress are required' });
    }
    const amount = Number(body.amountUsdt);
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ success: false, message: 'amountUsdt must be a positive number' });
    }
    const safe: WithdrawalRow = {
      id: String(body.id),
      userId: actor.kind === 'admin' ? String(body.userId) : actor.user.id,
      userFullName: actor.kind === 'admin' ? body.userFullName : actor.user.fullName,
      username: actor.kind === 'admin' ? body.username : actor.user.username,
      userEmail: actor.kind === 'admin' ? body.userEmail : actor.user.email,
      walletAddress: String(body.walletAddress),
      walletLink: actor.kind === 'admin' ? body.walletLink : undefined,
      networkType: body.networkType || 'TRC20',
      amountUsdt: Math.round(amount * 100) / 100,
      submittedAtPersian: body.submittedAtPersian || '',
      submittedAtIso: body.submittedAtIso || new Date().toISOString(),
      status: actor.kind === 'admin' ? (body.status || 'pending') : 'pending',
      rejectionReason: undefined,
      reviewedByAdminEmail: undefined,
      reviewedAtPersian: undefined,
      txHash: undefined,
      hiddenByAdmin: false,
      hiddenAtIso: undefined
    };
    if (actor.kind === 'user') {
      const owns =
        safe.userId.toLowerCase() === actor.user.id.toLowerCase() ||
        (!!safe.userEmail && safe.userEmail.toLowerCase() === actor.user.email.toLowerCase());
      if (!owns) return forbidden(res, 'NOT_AUTHORIZED', 'Cannot submit a withdrawal for another user');

      // Members may only create new requests; existing records (including
      // approved/pending ones) cannot be overwritten via a replayed id.
      if (listWithdrawals().some(w => w.id === safe.id)) {
        return res.status(409).json({
          success: false,
          code: 'WITHDRAWAL_ALREADY_EXISTS',
          message: 'A withdrawal request with this id already exists.'
        });
      }

      // Withdrawals are limited to withdrawable commission / network-building
      // earnings (total_earnings_usdt), minus pending/approved requests.
      // Callex deposits and copy-trading profit are never withdrawable here.
      const lockedCommission = getWithdrawalsForUser(actor.user.id, actor.user.email)
        .filter(w => w.id !== safe.id && (w.status === 'pending' || w.status === 'approved'))
        .reduce((acc, w) => acc + (Number(w.amountUsdt) || 0), 0);
      const availableCommission = Math.max(
        0,
        Math.round(((actor.user.totalEarningsUsdt || 0) - lockedCommission) * 100) / 100
      );
      if (safe.amountUsdt > availableCommission) {
        return res.status(400).json({
          success: false,
          code: 'INSUFFICIENT_WITHDRAWABLE_BALANCE',
          message: `Requested amount ($${safe.amountUsdt.toFixed(2)}) exceeds available commission balance ($${availableCommission.toFixed(2)}). Only commission and network-building earnings are withdrawable.`
        });
      }
    }
    return res.json({ success: true, data: upsertWithdrawal(safe) });
  });

  router.put('/withdrawals', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const list = Array.isArray(req.body?.withdrawals) ? req.body.withdrawals : [];
    return res.json({ success: true, count: replaceWithdrawals(list) });
  });

  // ============================================================
  // Platform settings (admin) + rank configuration
  // ============================================================
  router.get('/settings', (req, res) => {
    if (!requireAdmin(req, res)) return;
    return res.json({ success: true, data: getPlatformSettings() });
  });

  router.put('/settings', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const patch = req.body && typeof req.body === 'object' ? req.body : {};
    for (const [key, value] of Object.entries(patch)) {
      if (!/^[A-Z0-9_]{2,80}$/.test(key)) continue;
      setPlatformSetting(key, String(value ?? ''));
    }
    return res.json({ success: true, data: getPlatformSettings() });
  });

  router.get('/ranks', (req, res) => {
    if (!requireAuth(req, res)) return;
    return res.json({ success: true, data: listRankConfigs() });
  });

  router.put('/ranks/:id', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const updated = updateRankConfig(req.params.id, req.body || {});
    if (!updated) return res.status(404).json({ success: false, message: 'Rank not found' });
    return res.json({ success: true, data: updated });
  });

  // ============================================================
  // Support tickets — users see/create their own; admins see all.
  // ============================================================
  router.get('/tickets', (req, res) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    if (actor.kind === 'admin') return res.json({ success: true, data: listSupportTickets() });
    return res.json({ success: true, data: listSupportTickets({ userId: actor.user.id, userEmail: actor.user.email }) });
  });

  router.post('/tickets', (req, res) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    const body = req.body || {};
    const category = String(body.category || '').trim();
    const description = String(body.description || '').trim();
    if (!category || !description) {
      return res.status(400).json({ success: false, message: 'category and description are required' });
    }
    const ticket = createSupportTicket({
      id: typeof body.id === 'string' && body.id.trim() ? body.id.trim() : undefined,
      userId: actor.kind === 'admin' ? String(body.userId || actor.sub) : actor.user.id,
      userEmail: actor.kind === 'admin' ? String(body.userEmail || '') : actor.user.email,
      userFullName: actor.kind === 'admin' ? String(body.userFullName || '') : actor.user.fullName,
      category,
      description,
      imageUrl: typeof body.imageUrl === 'string' ? body.imageUrl : undefined
    });
    return res.status(201).json({ success: true, data: ticket });
  });

  router.post('/tickets/:id/messages', (req, res) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    const ticket = getSupportTicket(req.params.id);
    if (!ticket) return res.status(404).json({ success: false, message: 'Ticket not found' });
    if (actor.kind === 'user' && ticket.userId.toLowerCase() !== actor.user.id.toLowerCase()) {
      return forbidden(res, 'NOT_AUTHORIZED', 'Not allowed to reply to this ticket');
    }
    const message = String(req.body?.message || '').trim();
    if (!message) return res.status(400).json({ success: false, message: 'message is required' });
    const sender = actor.kind === 'admin' ? 'admin' : 'user';
    const senderName = actor.kind === 'admin' ? (actor.sub || 'admin') : actor.user.fullName;
    const updated = addSupportTicketMessage(ticket.id, sender, senderName, message);
    return res.json({ success: true, data: updated });
  });

  router.post('/tickets/:id/end', (req, res) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    const ticket = getSupportTicket(req.params.id);
    if (!ticket) return res.status(404).json({ success: false, message: 'Ticket not found' });
    if (actor.kind === 'user' && ticket.userId.toLowerCase() !== actor.user.id.toLowerCase()) {
      return forbidden(res, 'NOT_AUTHORIZED', 'Not allowed to end this ticket');
    }
    return res.json({ success: true, data: endSupportTicket(ticket.id) });
  });

  router.post('/tickets/:id/rate', (req, res) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    const ticket = getSupportTicket(req.params.id);
    if (!ticket) return res.status(404).json({ success: false, message: 'Ticket not found' });
    if (actor.kind === 'user' && ticket.userId.toLowerCase() !== actor.user.id.toLowerCase()) {
      return forbidden(res, 'NOT_AUTHORIZED', 'Not allowed to rate this ticket');
    }
    return res.json({ success: true, data: rateSupportTicket(ticket.id, Number(req.body?.points)) });
  });

  // ============================================================
  // Admin accounts registry (admin_users table)
  // ============================================================
  router.get('/admin-accounts', (req, res) => {
    if (!requireAdmin(req, res)) return;
    return res.json({ success: true, data: listAdminAccounts() });
  });

  router.post('/admin-accounts', (req, res) => {
    if (!requireAdmin(req, res)) return;
    try {
      const created = createAdminAccount(req.body || {});
      return res.status(201).json({ success: true, data: created });
    } catch (e: any) {
      return res.status(400).json({ success: false, message: String(e?.message || 'Invalid admin account') });
    }
  });

  router.patch('/admin-accounts/:id', (req, res) => {
    if (!requireAdmin(req, res)) return;
    try {
      const status = req.body?.status === 'inactive' ? 'inactive' : 'active';
      const updated = setAdminAccountStatus(req.params.id, status);
      if (!updated) return res.status(404).json({ success: false, message: 'Admin account not found' });
      return res.json({ success: true, data: updated });
    } catch (e: any) {
      return res.status(400).json({ success: false, message: String(e?.message || 'Invalid admin status') });
    }
  });

  // ============================================================
  // Generic JSON documents — never exposes or accepts credentials
  // or browser auth sessions. Users see/write only public content.
  // ============================================================
  router.get('/documents', (req, res) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    if (actor.kind === 'admin') return res.json({ success: true, data: getAllDocuments() });
    const docs = getPublicDocuments();
    const all = getAllDocuments();
    const variants = userKeyVariants(actor.user);
    for (const key of Object.keys(all)) {
      const lowerKey = key.toLowerCase();
      for (const prefix of ['user_notifications_v1_', 'user_board_']) {
        if (lowerKey.startsWith(prefix) && variants.includes(lowerKey.slice(prefix.length))) {
          docs[key] = all[key];
        }
      }
    }
    return res.json({ success: true, data: docs });
  });

  router.put('/documents', (req, res) => {
    if (!requireAdmin(req, res)) return;
    const docs = req.body?.documents;
    if (!docs || typeof docs !== 'object') {
      return res.status(400).json({ success: false, message: 'documents object is required' });
    }
    putDocuments(docs);
    return res.json({ success: true, count: Object.keys(docs).length });
  });

  router.put('/documents/:key', (req, res) => {
    const actor = requireAuth(req, res);
    if (!actor) return;
    const key = req.params.key;
    if (!key) return res.status(400).json({ success: false, message: 'key is required' });
    if (isProtectedDocumentKey(key)) {
      return forbidden(res, 'PROTECTED_DOCUMENT', 'This document key is reserved and cannot be written');
    }
    if (actor.kind === 'user' && !isUserWritableDocKey(key, actor)) {
      return forbidden(res, 'NOT_AUTHORIZED', 'Only administrators may modify this document');
    }
    putDocument(key, req.body?.value);
    return res.json({ success: true });
  });

  // ============================================================
  // Rank overrides — admin only (affects commission eligibility).
  // ============================================================
  router.get('/rank-overrides', (req, res) => {
    if (!requireAdmin(req, res)) return;
    return res.json({ success: true, data: getAllRankOverrides() });
  });

  router.put('/rank-overrides', (req, res) => {
    const admin = requireAdmin(req, res);
    if (!admin) return;
    const { key, rankId } = req.body || {};
    if (!key) return res.status(400).json({ success: false, message: 'key is required' });
    try {
      setRankOverride(key, rankId || '', admin.sub);
    } catch (e: any) {
      return res.status(400).json({ success: false, message: String(e?.message || 'Invalid rank override') });
    }
    return res.json({ success: true });
  });

  return router;
}
