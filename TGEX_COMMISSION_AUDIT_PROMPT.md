# TGEX — Commission ("پورسانت هر فرد") Verification Prompt

> **How to use this file.** Copy everything between the `==== PROMPT START ====` and
> `==== PROMPT END ====` markers into your AI assistant (Claude / GPT / Cursor /
> Trae, etc.) while it has access to the TGEX repository. It will audit, per person,
> whether the commission each member earns **from their network** is computed
> correctly, and it will report *what is happening* (who sits under whom, how much
> each one made, and where any mismatch is).

---

==== PROMPT START ====

You are a senior financial-backend auditor working on the **TGEX Copy-Trading Platform** (React + TypeScript frontend, Express + SQLite backend). Your job is to verify that the commission (پورسانت) every member earns **from their network** is calculated correctly and to explain **what is happening** in the network. Work strictly from the real code and the real data — never guess numbers.

## 0. SAFETY RULES (non-negotiable)
- NEVER modify, migrate, seed, or run recalculation against `data/tgex.sqlite` (production). Read-only unless you are told otherwise.
- For any test that needs writes, use a throw-away SQLite file in the OS temp directory only.
- Do not execute real payouts/withdrawals, do not deploy, do not commit or discard Git changes.
- If a number cannot be proven from the code/data, say "cannot verify" instead of inventing it.

## 1. THE CONTRACT RULES YOU ARE CHECKING AGAINST
Total marketing payout is capped at **20%** of eligible realised profit, split as:
- **3.0% Direct referral** — paid to the **real sponsor** of the profit source.
- **14.0% Network / 20-level matrix** — paid to uplines by **relative level** (L1 = the member's own direct line, L2 = two down, …). The 20 rates must sum to exactly 14.0%:
  ```
  L1  A 3.00   L2  B 2.00   L3  C 1.60   L4  D 1.20   L5  E 0.90
  L6  F 0.80   L7  G 0.70   L8  H 0.60   L9  I 0.50   L10 J 0.45
  L11 K 0.40   L12 L 0.35   L13 M 0.30   L14 N 0.25   L15 O 0.25
  L16 P 0.20   L17 Q 0.20   L18 R 0.15   L19 S 0.10   L20 T 0.05
  ```
- **3.0% Leadership & performance pool** — split by rank **points** (Manager=10, Senior Manager=20, Leader=30, Senior Leader=40); only ranks with points > 0 qualify. Each qualified member gets `(own points / sum of qualified points) × pool`.
- **Eligibility:** a member may RECEIVE commission only if `accountStatus === 'active'` AND `kycStatus === 'approved'`. A source generates commission only from its **positive** realised profit (`profitUsdt > 0`; non-positive → 0).
- **Compression (ماده ۹):** inactive / non-KYC members are transparent — an active downline "compresses up" one level for the beneficiary, but the sponsor/placement tree itself is never modified.
- **Two trees, do not mix them:**
  - **Sponsor tree** (`sponsorId`) drives Direct commission and the matrix levels.
  - **Placement tree** (`placementParentId`) drives team structure, spillover, and the "branch" view. Spillover (≥ 21 direct placement slots) never rewrites the sponsor.
- **Settlement period = one calendar month**, ledger key `YYYY-MM`. Legacy rows may be ISO-week keys `YYYY-Www`; those are historical and must never be rewritten or treated as monthly.

## 2. WHERE THE TRUTH LIVES (read these first)
- Engine (mathematics): `src/services/db/commissionEngine.ts`
  - `computeSystemCommissions`, `computeUserNetwork`, `getDirectReferrals`, `allocateByWeight`, `commissionableProfit`, `defaultIsEligible`, `RANK_LEADERSHIP_POOL_POINTS`, `settlementPeriodKey`, `classifyPeriodBoundary`.
- Rates table: `LEVEL_COMMISSION_RATES` in `src/services/db/databaseService.ts` (must sum to 14.0%).
- Server SQL recalc + ledger: `server/db/repository.ts`
  - `recalculateAllNetworkEarnings()` → writes `commission_ledger` rows (delete-then-insert for the current period, `origin='engine'` only).
- Schema: `server/db/schema.sqlite.sql` — table `commission_ledger` with columns:
  `beneficiary_id, source_user_id, source_type ('direct_referral' | 'level_commission' | 'leadership_pool'), level_number, level_letter, rate_percent, base_profit_usdt, amount_usdt, period_key, origin`.
- Admin "branch & network earnings" table (per-person view):
  `databaseService.getNetworkEarningsTable()` / pure helper `buildNetworkEarningsRows(users, engineResult)` in `src/services/db/databaseService.ts`.
- Automated tests already in place: `src/services/db/commissionEngine.test.ts` (unit) and `server/db/repository.integration.test.ts` (isolated SQL integration).

## 3. WHAT "GOOD" LOOKS LIKE — INVARIANTS TO PROVE
For the whole system:
1. The 20 matrix rates sum to exactly **14.00%**.
2. For every settlement period, `sum(all ledger.amount_usdt) ≤ 20% × (sum of eligible members' positive profit)`, to the cent (defensive cap `marketingCapUsdt`).
3. The leadership-pool total = **3%** of total eligible realised profit, and its per-member split uses the largest-remainder method so the parts sum to the total exactly.
4. A member with `accountStatus !== 'active'` or `kycStatus !== 'approved'` has **zero** earnings and generates **no** commissionable base.
5. Re-running `recalculateAllNetworkEarnings()` for the same period produces **identical** rows (idempotent) and never deletes `origin='manual'` rows or legacy `YYYY-Www` rows.

For **each person** (this is the main table the user wants):
6. `directCommissionUsdt` = Σ over the member's **direct referrals** (sponsor tree) of `3% × max(0, referral.profitUsdt)`, counting only eligible referrals.
7. `matrixCommissionUsdt` = Σ over the member's unlocked relative levels L1..L(unlockedSpan), for each eligible downline member at that relative level, of `rate(L) × max(0, profit)`, with inactive/non-KYC members compressed out.
8. `leadershipPoolUsdt` = the member's pool share only if their rank has points > 0 and they are eligible.
9. `totalCommissionUsdt` = direct + matrix + pool (never exceeds the person's own 20% share of their network profit; and the system total respects the global 20% cap).
10. `networkSize` (branch size) = number of members in the member's **placement** subtree; `depth` = distance from the placement root; `directReferralsCount` = number of members whose `sponsorId` equals this member. Sponsor and placement parent must remain **distinct** fields and the sponsor must never be rewritten by spillover.

## 4. PROCEDURE
1. Read the truth sources in section 2. Confirm the constants (3 / 14 / 3 / 20) and that the 20 rates sum to 14.00%.
2. Print the **branch table** for the data set in front of you. Each row must show: `id, name, sponsor(id+name), placementParent(id+name), depth, directReferralsCount, networkSize, directCommissionUsdt, matrixCommissionUsdt, leadershipPoolUsdt, totalCommissionUsdt, eligible(yes/no)`.
   - Use `getNetworkEarningsTable()` (or `buildNetworkEarningsRows`) so the table matches the engine exactly. Group/sort by branch (depth then sponsor) so it is obvious who is under whom.
3. For **each row**, recompute the person's direct + matrix + pool **by hand from the raw user rows and the rate table** and compare against the engine values. Report any difference > $0.00 (flag > $0.01 as a failure).
4. Cross-check the per-person numbers against the persisted `commission_ledger`: group ledger rows by `beneficiary_id` and `source_type`; the sums must equal the table's `directCommissionUsdt` / `matrixCommissionUsdt` / `leadershipPoolUsdt`.
5. Check the invariants in section 3 (especially #2, #4, #5). For idempotency, run the recalculation twice on a **staging** DB and diff the ledger.
6. Run the existing tests to confirm nothing is broken:
   ```
   npx tsc --noEmit
   npm test        # runs commissionEngine.test.ts + repository.integration.test.ts
   npm run build
   ```

## 5. OUTPUT FORMAT (report back like this)
- **Branch table** (one row per person, columns from §4.2), sorted by branch.
- **Per-person verdict:** `OK` or `MISMATCH` with the expected vs actual number and the reason.
- **System checks:** each invariant (#1–#10) as `PASS` / `FAIL` with the measured value.
- **"What's happening" summary:** for each member, one line: *"<name> is under <sponsor> (branch of <placementParent>), network of N members, earned $X (direct $D + matrix $M + pool $P)."* Call out any member earning $0 and explain why (ineligible? no eligible downline? not unlocked? no positive profit?).
- **Warnings:** any place where attribution could be wrong (e.g. a Callex `gap_review` held-out month delta, a legacy weekly row, an unapproved top-rank), and the exact records involved.
- **Test results:** paste the exact `tsc`, `npm test`, and `npm run build` output lines.
- **Limitations:** anything you could not verify and precisely why.

Do not stop at describing the code — actually run the calculations and the tests, and report real numbers.

==== PROMPT END ====

---

## Quick reference (not part of the prompt)

- The per-person admin table is rendered in the admin **Network** page section titled
  "پورسانت هر فرد از شبکه (Direct + Matrix + Leadership Pool)", backed by
  `databaseService.getNetworkEarningsTable()`.
- If you only want a one-shot check, paste the prompt above and attach:
  `src/services/db/commissionEngine.ts`, `src/services/db/databaseService.ts`,
  `server/db/repository.ts`, and a CSV export of the network-earnings table
  (the **CSV** button on the Network page).
