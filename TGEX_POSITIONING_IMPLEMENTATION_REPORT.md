# TGEX — Positioning System Implementation Report

Date: 2026-12-25  
Branch: `feature/global-local-positioning` (based on `main`, pre-existing uncommitted work left untouched)  
Status: **implemented, tested, not committed, not deployed**

---

## 1. Files created

| File                                                   | Purpose                                                                                                                                                                                                                                                                   |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/services/db/positioning.ts`                       | Pure shared positioning model: `placementOffset` / `placementDepth` math, weighted ancestry, placement tree validation, Excel-style labels (`1=A … 27=AA … 53=BA`), `MatrixPolicy` type + settings (de)serialization, defaults.                                           |
| `src/components/dashboard/PendingReferralsSection.tsx` | Sponsor dashboard section: lists `PENDING_PLACEMENT` referrals, offers only backend-allowed levels, calls `POST /api/db/placement/assign` with an idempotent `requestId`, shows result and refreshes the snapshot.                                                        |
| `src/components/admin/AdminPlacementPanel.tsx`         | Admin panel (embedded in `AdminNetworkPage`): pending members + override, positioning-rule CRUD, matrix policy (basis / compression / roll-up / reassignment), period finalization, placement history lookup.                                                             |
| `src/services/db/positioning.test.ts`                  | 15 unit tests: labels, policy, weighted depth/ancestry, validation, pending exclusion, 15+1=16 and 15+6=21 scenarios, direct-vs-placement divergence, rank span cap, >20 levels, 20% cap, legacy policy parity.                                                           |
| `server/db/positioning.integration.test.ts`            | 14 integration tests: migration/backfill idempotency, pending registration, protected fields, assignment flow, authorization, validation, cycles, reassignment policy, idempotency, finalized-period safety, HTTP API with session + admin tokens, password verification. |
| `TGEX_POSITIONING_IMPLEMENTATION_REPORT.md`            | This report.                                                                                                                                                                                                                                                              |

## 2. Files modified

| File                                               | Change                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `server/db/schema.sqlite.sql` / `schema.mysql.sql` | New `users` columns (`placement_status`, `placement_offset`, `placement_depth`, `placed_by`, `placed_at`), new tables (`placement_history`, `positioning_rules`, `placement_closure`, `placement_requests`, `commission_periods`), ledger columns (`idempotency_key`, `basis`, `placement_depth`) + unique index; MySQL mirror updated (`level_number` TINYINT→INT, ledger `origin` added).                                                                                                                                                                             |
| `server/db/database.ts`                            | Idempotent migration: `ensureNewColumns()` runs **before** the schema batch (so new-column indexes don't fail on legacy DBs), `backfillPlacementData()` fills NULL depths + rebuilds closure + writes `placement_migration_report`; seeds matrix policy + `PLACEMENT_REASSIGN_ENABLED`; seed users now carry depth.                                                                                                                                                                                                                                                     |
| `server/db/repository.ts`                          | `upsertUser(user, { trustedPlacementWrite })` protects sponsor/placement fields (generic upserts ignore them; new rows always enter `PENDING_PLACEMENT`); `syncPlacementDerived`; `getPendingPlacements`, `assignPlacement` (atomic, idempotent, audited), `getPlacementHistory`, positioning-rule CRUD + `resolvePositioningRuleForUser`, `getMatrixPolicy`/`setMatrixPolicy`, period finalization, `recalculateAllNetworkEarnings` (finalized-period guard, idempotency keys, basis/depth snapshot), `verifyUserPassword`, snapshot now carries policy/rules/periods. |
| `server/db/router.ts`                              | Placement endpoints (options, pending, assign, history, rules, policy, periods), user-session resolution from `auth_sessions`, admin verification via injected `verifyAdmin`.                                                                                                                                                                                                                                                                                                                                                                                           |
| `server.ts`                                        | Mounts router with admin-token verifier; new `POST /api/auth/session` (issues opaque Bearer token stored in `auth_sessions`) and `POST /api/auth/logout`.                                                                                                                                                                                                                                                                                                                                                                                                               |
| `src/services/db/commissionEngine.ts`              | `matrixPolicy` on `EngineConfig`/`AuthoritativeEngineOptions`; placement-based weighted matrix traversal; independent 20-level windows; pending members excluded from eligibility, traversal, rank legs/AUM (Article 16 reason `pending_placement`); legacy sponsor-chain policy preserved verbatim.                                                                                                                                                                                                                                                                    |
| `src/services/db/databaseService.ts`               | New entity fields, snapshot `matrixPolicy` hydration, `getMatrixPolicy()`, engine config passes policy, `resolveGlobalPositionNumber` prefers canonical `placementDepth`, label helpers delegate to `positioning.ts`, `getPendingPlacementsForSponsor`.                                                                                                                                                                                                                                                                                                                 |
| `src/services/authService.ts`                      | Registration/verification create `PENDING_PLACEMENT` members (sponsor kept, no auto placement); exchanges credentials for a server session token on login/register/verify; restores token on `getCurrentSession`; logout clears it.                                                                                                                                                                                                                                                                                                                                     |
| `src/services/adminService.ts`                     | `registerNewUser` no longer auto-assigns a placement.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `src/services/db/dbClient.ts`                      | Bearer token handling, session creation/logout, placement API methods with status/body preserved.                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `src/types.ts`                                     | `User` + `AuthSession` positioning/session fields.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `src/components/dashboard/UserDashboard.tsx`       | Pending-placement banner with the exact Persian message; `PendingReferralsSection` in overview + referrals tabs; placement-aware global position.                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `src/components/network/UserNetworkPage.tsx`       | Pending-placement notice; placement-depth aware global position.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `src/components/admin/AdminNetworkPage.tsx`        | Embeds `AdminPlacementPanel`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `server/db/repository.integration.test.ts`         | Fixture uses trusted placement write; HTTP test updated to new protected-field semantics; legacy compression/roll-up test now selects the legacy policy explicitly.                                                                                                                                                                                                                                                                                                                                                                                                     |
| `package.json`                                     | `npm test` runs all four test files.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

## 3. Database migrations added

- Additive, idempotent SQLite migration in `server/db/database.ts` (no relationship is rewritten).
- Verified on a **copy** of the live dev DB: 29 users, 0 changed `sponsor_id`/`placement_parent_id`, 29 depths filled, 252 closure rows, validation `valid: true`, second run `depthsFilled: 0`.
- Backup taken before touching anything: `data/backups/tgex-2026-12-25-pre-positioning.sqlite`.
- MySQL schema mirror updated for consistency — **not** runtime-verified (SQLite is the active driver).

## 4. APIs implemented

| Method & path                                       | Auth                                             | Purpose                                      |
| --------------------------------------------------- | ------------------------------------------------ | -------------------------------------------- |
| `POST /api/auth/session`                            | credentials                                      | Issue server session token (`auth_sessions`) |
| `POST /api/auth/logout`                             | user Bearer                                      | Revoke session                               |
| `GET /api/db/placement/options`                     | user Bearer                                      | Acting sponsor's rule limits                 |
| `GET /api/db/placement/pending`                     | user Bearer (own) / admin (all)                  | Pending referrals + options                  |
| `POST /api/db/placement/assign`                     | sponsor Bearer or admin Bearer + `override:true` | Atomic, idempotent placement (`requestId`)   |
| `GET /api/db/placement/history/:userId`             | self / sponsor / admin                           | Append-only audit trail                      |
| `GET/PUT/DELETE /api/db/placement/rules[/:id]`      | admin                                            | Positioning rules                            |
| `GET/PUT /api/db/placement/policy`                  | read: authenticated; write: admin                | Matrix policy + reassignment flag            |
| `GET /api/db/commissions/periods`                   | authenticated                                    | Period list                                  |
| `POST /api/db/commissions/periods/:period/finalize` | admin                                            | Freeze a period                              |

## 5. Frontend features

- Pending-placement banner (exact Persian copy) in dashboard + network page.
- Pending Referrals section for sponsors (level picker limited to backend rule; server is the final validator).
- Admin panel: pending + override, rule editor, policy editor, period finalization, history lookup.
- Local level vs Global Position remain separate; global label derived from numeric `placementDepth`.

## 6. Commission engine changes

- Direct 3%: unchanged, still follows the real sponsor.
- Matrix 14%: follows the **placement path** by default (`MATRIX_BASIS=placement`), weighted local level `L = depth(S) − depth(U)`, each beneficiary has an independent 20-level window.
- `MATRIX_COMPRESSION=0`, `MATRIX_ROLLUP=0` by default (unconfirmed legacy behaviours are explicit, switchable flags).
- Pending members: never eligible, never traversed, excluded from rank legs/AUM.
- Rates, BigInt micro-USDT math, single rounding per bucket, largest-remainder allocation and 20% cap unchanged.
- Ledger: engine rows carry `idempotency_key`, `basis`, `placement_depth`; finalized periods are never deleted/rewritten.

## 7. Tests & results

`npm run lint` → clean. `npm test` → **120 tests, 120 pass, 0 fail** (68 engine unit + 15 positioning unit + 23 repository integration + 14 positioning integration). Baseline was 91 passing; none deleted or weakened.

## 8. Security improvements

- Generic `POST/PUT /api/db/users` can no longer write sponsor/placement fields.
- Placement endpoints require a real server-side session token (or admin token for override/rules/policy); unauthenticated calls return 401.
- Placement assignment is transactional, idempotent (`requestId` + `placement_requests`), cycle-checked, rule-validated, audited (`placement_history`, incl. `REJECTED_ATTEMPT`).
- Rule resolution fails closed when no rule is configured.

## 9. Unresolved business rules (kept configurable, not guessed)

1. Weighted edge vs 14 intermediate nodes → `placement_offset` implemented; weighted model active; offset 1 = unit-edge behaviour.
2. Placement allowed only inside the sponsor's own placement network by default (configurable later).
3. Reassignment disabled (`PLACEMENT_REASSIGN_ENABLED=0`); when enabled: admin only, leaves only.
4. Compression / roll-up remain explicit policy flags (default OFF).
5. Real `maxPlacementDepth` values per rank/colour are **not** seeded — admin must define rules; colour rules dormant because `ranks.badge_color` is NULL.
6. Max direct placements per node optional per rule (not hard-coded).
7. What happens if a sponsor never places (timeout/spillover/admin) — admin override exists, automatic fallback not implemented.
8. Whether a pending user occupies a structural level — currently no.
9. Period-change policy for placement changes — finalized periods are frozen; mid-period changes affect the current open period only.

## 10. Remaining blockers / caveats

- Full authentication migration is out of scope: the legacy login still validates client-side; the new session endpoint verifies against `user_credentials` (scrypt) or the legacy plaintext `user_credentials` document and upgrades it. Other `/api/db/*` write routes remain unauthenticated (only placement fields are protected).
- MySQL runtime is not verified.
- Local dev DB `data/tgex.sqlite` was migrated during a boot smoke test (non-destructive; backup exists). No production database or deployment was touched.

## 11. Run locally

```bash
npm install
npm run dev        # http://localhost:3000 (Express + Vite, SQLite at data/tgex.sqlite)
npm run lint       # tsc --noEmit
npm test           # 120 tests
npm run build      # vite build + server bundle
```
