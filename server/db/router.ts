// ============================================================
// Express router exposing the SQLite-backed data layer at /api/db/*
// The frontend calls these instead of touching localStorage.
// ============================================================
import { Router } from 'express';
import {
  getAllUsers,
  getUserById,
  upsertUser,
  bulkUpsertUsers,
  markUserDeleted,
  unmarkUserDeleted,
  getSnapshot,
  getRelative20LevelsForUser,
  recalculateAllNetworkEarnings,
  applyCallexSummary,
  resolveCallexPendingReview,
  seedTestAccountBalance,
  getCommissionLedger,
  getCommissionLevels,
  listWithdrawals,
  upsertWithdrawal,
  replaceWithdrawals,
  getAllDocuments,
  putDocument,
  putDocuments,
  getAllRankOverrides,
  setRankOverride
} from './repository';

export function createDbRouter(): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok', engine: process.env.DB_CLIENT || 'sqlite', users: getAllUsers().length, timestamp: new Date().toISOString() });
  });

  // Full snapshot the client caches on boot
  router.get('/snapshot', (_req, res) => {
    res.json(getSnapshot());
  });

  // Users
  router.get('/users', (_req, res) => res.json({ success: true, data: getAllUsers() }));

  router.get('/users/:id', (req, res) => {
    const user = getUserById(req.params.id);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    return res.json({ success: true, data: user });
  });

  router.post('/users', (req, res) => {
    const body = req.body || {};
    if (!body.id || !body.email) return res.status(400).json({ success: false, message: 'id and email are required' });
    return res.json({ success: true, data: upsertUser(body) });
  });

  router.put('/users', (req, res) => {
    const users = Array.isArray(req.body?.users) ? req.body.users : [];
    return res.json({ success: true, count: bulkUpsertUsers(users) });
  });

  // Clears tombstones so a previously-deleted user can be restored/re-added.
  router.post('/users/restore', (req, res) => {
    const keys = Array.isArray(req.body?.keys) ? req.body.keys : [];
    unmarkUserDeleted(keys);
    return res.json({ success: true, count: keys.length });
  });

  router.delete('/users/:id', (req, res) => {
    markUserDeleted([req.params.id]);
    return res.json({ success: true });
  });

  // 20-level network for a user
  router.get('/users/:id/network', (req, res) => {
    return res.json({ success: true, data: getRelative20LevelsForUser(req.params.id) });
  });

  // Commission config + ledger
  router.get('/commission-levels', (_req, res) => res.json({ success: true, data: getCommissionLevels() }));

  router.get('/ledger', (req, res) => {
    const beneficiary = typeof req.query.beneficiary === 'string' ? req.query.beneficiary : undefined;
    const period = typeof req.query.period === 'string' ? req.query.period : undefined;
    return res.json({ success: true, data: getCommissionLedger(beneficiary, period) });
  });

  router.post('/recalculate', (_req, res) => {
    recalculateAllNetworkEarnings();
    return res.json({ success: true, data: getSnapshot() });
  });

  // Calex sync
  router.post('/callex/apply', (req, res) => {
    const { email, total_deposits, total_copytrade_profit, total_balance, registered, syncedAt } = req.body || {};
    if (!email) return res.status(400).json({ success: false, message: 'email is required' });
    const user = applyCallexSummary(email, { total_deposits, total_copytrade_profit, total_balance, registered, syncedAt });
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    return res.json({ success: true, data: user });
  });

  router.post('/callex/test-seed', (req, res) => {
    const { email, depositUsdt, profitUsdt } = req.body || {};
    if (!email) return res.status(400).json({ success: false, message: 'email is required' });
    const user = seedTestAccountBalance(email, depositUsdt, profitUsdt);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    return res.json({ success: true, data: user });
  });

  // Admin decision on a held-out cross-month Callex delta (boundary 'gap_review').
  router.post('/callex/resolve-pending', (req, res) => {
    const { email, action } = req.body || {};
    if (!email || (action !== 'accept' && action !== 'dismiss')) {
      return res.status(400).json({ success: false, message: 'email and action (accept|dismiss) are required' });
    }
    const user = resolveCallexPendingReview(email, action);
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });
    return res.json({ success: true, data: user });
  });

  // Withdrawals
  router.get('/withdrawals', (_req, res) => res.json({ success: true, data: listWithdrawals() }));

  router.post('/withdrawals', (req, res) => {
    const body = req.body || {};
    if (!body.id || !body.userId || !body.walletAddress) {
      return res.status(400).json({ success: false, message: 'id, userId and walletAddress are required' });
    }
    return res.json({ success: true, data: upsertWithdrawal(body) });
  });

  router.put('/withdrawals', (req, res) => {
    const list = Array.isArray(req.body?.withdrawals) ? req.body.withdrawals : [];
    return res.json({ success: true, count: replaceWithdrawals(list) });
  });

  // Generic JSON documents (KYC, tickets, CMS, SEO, Blog, admin registries)
  router.get('/documents', (_req, res) => res.json({ success: true, data: getAllDocuments() }));

  router.put('/documents', (req, res) => {
    const docs = req.body?.documents;
    if (!docs || typeof docs !== 'object') {
      return res.status(400).json({ success: false, message: 'documents object is required' });
    }
    putDocuments(docs);
    return res.json({ success: true, count: Object.keys(docs).length });
  });

  router.put('/documents/:key', (req, res) => {
    const key = req.params.key;
    if (!key) return res.status(400).json({ success: false, message: 'key is required' });
    putDocument(key, req.body?.value);
    return res.json({ success: true });
  });

  // Rank overrides
  router.get('/rank-overrides', (_req, res) => res.json({ success: true, data: getAllRankOverrides() }));

  router.put('/rank-overrides', (req, res) => {
    const { key, rankId } = req.body || {};
    if (!key) return res.status(400).json({ success: false, message: 'key is required' });
    setRankOverride(key, rankId || '');
    return res.json({ success: true });
  });

  return router;
}
