# Callex Live Balance & Financial Sync Integration Plan

Integrate the live Callex Exchange user summary API (`callex.exchange`) through a secure server-side proxy so user balances, copy-trade profits, 20-level commissions, and admin financial reports run on real account data matched by email, paired with a cleanly isolated Test/Dev Mode checkbox on the Sign Up page for pre-production testing.

## User Review & Critical Decisions

> [!IMPORTANT]
> The choices below reflect your confirmed requirements and govern how live Callex balances, test accounts, and commission calculations operate across the platform.

- **Confirmed Decision 1 (Balance & Commission Mapping)**: Display `total_deposits + total_copytrade_profit` as the user's Callex Account Balance, and feed `total_copytrade_profit` as the profit base into the 20-level network commission engine (Direct 3%, 20-Level Network 14%, Leadership Pool 3%).
- **Confirmed Decision 2 (Unregistered Callex Email in Live Mode)**: When Live Mode is active and an email does not exist on Callex (or returns no record), allow login/signup normally and display `$0.00` balance with a clear "Not linked / $0.00" indicator and refresh capability.
- **Confirmed Decision 3 (Clean Test-to-Production Separation)**: Isolate all Test/Dev Mode flags and custom test-balance inputs behind a single feature-flag boundary so test logic can be toggled off or removed cleanly when moving to full production with zero leftover mock money.
- **Confirmed Decision 4 (Test/Dev Mode Control Location)**: Place the Test/Dev Mode checkbox and optional test balance input exclusively on the **Sign Up** page (unchecked by default for real Callex mode, or checkable during development testing).

---

## 1. Overview & Core Concept

- **What It Does**: Connects the platform's backend server to the external Callex Exchange summary endpoint using authenticated `POST` requests keyed by user email. Whenever a member registers, signs in, or refreshes their dashboard, or when an administrator inspects or syncs users in the Admin Console, the system resolves real `total_deposits` and `total_copytrade_profit` values without exposing external API tokens to the browser.
- **Target Audience / Persona**:
  - **Members & Leaders**: View their genuine Callex deposits, live copy-trade profit, and commissions generated from real downline activity—never inflated demo numbers—unless they explicitly create a flagged test account during staging.
  - **Platform Administrators**: Monitor real aggregated platform deposits, verified Callex profits, live sync health, and per-user Callex balance status across the Admin Overview, Users, Commissions, Withdrawals, and API Gateway panels.
- **Key Value**: Bridges real external trading data into the 20-level organizational structure while keeping development/QA flexible through an isolated, removable test-account switch on Sign Up.

---

## 2. User Experience & Visual Design

### Key User Flows
1. **Sign Up Flow (Live Callex Mode vs. Test/Dev Mode)**:
   - On the Sign Up screen, users enter email, password, and sponsor referral code.
   - A clean, secondary **Test / Dev Mode** checkbox appears below the sponsor field (unchecked = Live Callex Mode).
   - **When unchecked (Live Mode)**: Upon OTP verification, the backend queries Callex with the user's email; if found, their real `total_deposits` and `total_copytrade_profit` immediately populate their account (`$0.00` if not registered on Callex).
   - **When checked (Test Mode)**: Reveals an optional numeric input for a test deposit/profit balance (defaulting to a user-specified test amount), tagging the created record as `isTestAccount: true` so it remains clearly isolated from real Callex accounts.
2. **Login & OTP Verification Flow**:
   - After credential and email OTP validation, the system automatically refreshes the signed-in user's real Callex balance and profit from the backend proxy (skipping external overwrite only for accounts flagged `isTestAccount: true`), ensuring the User Dashboard opens with up-to-date figures.
3. **User Dashboard & Financial Sub-Pages**:
   - The Dashboard Overview KPI strip displays **Callex Account Balance** (`total_deposits + total_copytrade_profit`), **Copy-Trade Profit**, **Network Commission Earnings**, and **Active Rank & Position**, along with a subtle one-click **Sync Callex Balance** button and clear last-synced timestamp.
   - Sub-pages (Earnings, 20-Levels, Network Tree, Withdrawals) compute payouts strictly from real synced profits (or isolated test balances for test accounts) using `tabular-nums` alignment and clean single-elevation flat dark slate surfaces (`#0B0F17` with `1px` hairline borders).
4. **Admin Panel Live Financial Control**:
   - **Admin API Gateway**: Displays real connection telemetry to `callex.exchange`, masks server-held keys (`ZERO EXPOSURE`), and triggers real batch sync across registered user emails instead of simulated counters.
   - **Admin Users & Overview**: Shows real Callex deposits, copy-trade profits, commission totals, and clear live vs. test account indicators (with filter support and single-user live Callex refresh).

### Visual Identity & Styling Discipline
- **Theme & Surfaces**: Deep obsidian canvas (`#05070A`) with subdued slate panels (`#0B0F17`, `1px` `border-white/[0.08]`), electric blue (`#2563EB`) primary actions, emerald (`#10B981`) for positive profit/verified Callex status, and amber (`#F59E0B`) exclusively for Test/Dev mode notices.
- **Typography & Tabular Discipline**: Existing `Vazirmatn` (RTL) and `Plus Jakarta Sans` (LTR) pairings paired with `JetBrains Mono` (`tabular-nums`) for all USD/USDT currency balances, deposit amounts, and percentages.
- **Zero-Pill & Single-Elevation Restraint**: Status indicators (such as Callex Synced vs. Test Account) use clean inline text and subtle typographic separators rather than heavy pill sandwiches or nested cards-within-cards.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1: Server-Side Proxy for Callex API Calls**
  - *Chosen Approach*: Route all requests to Callex (`POST` with `x-token` header and multipart/form-data `email` payload) through dedicated backend `/api/exchange/*` endpoints, keeping `EXCHANGE_API_URL`, `EXCHANGE_API_KEY`, and `EXCHANGE_API_SECRET` strictly in server `process.env`.
  - *Why*: Protects the `x-token` credential from browser inspection, avoids browser CORS failures against `callex.exchange`, and ensures secure server-side validation.
  - *Alternatives Considered*: Calling Callex directly from browser `fetch`—rejected because it leaks the private token in client network traffic and breaks on cross-origin restrictions.

- **Decision 2: Centralized Test-Mode Boundary & Flagging**
  - *Chosen Approach*: Encapsulate the Test/Dev Mode configuration in one centralized environment/feature config module and stamp test-created records with an explicit `accountMode: 'live' | 'test'` flag. Live Mode remains the calculation standard across dashboards and public aggregates, and disabling test mode requires flipping a single flag or removing one isolated block on Sign Up.
  - *Why*: Lets the team test balances effortlessly right now while guaranteeing zero fake money contamination and one-step removal for production launch.
  - *Alternatives Considered*: Mixing hardcoded mock balances into seed data—rejected because it violates real-money transparency and makes production cleanup error-prone.

- **Decision 3: Environment Variables & Credential Delivery**
  - *Chosen Approach*: Configure all required environment variable placeholders (`EXCHANGE_API_URL`, `EXCHANGE_API_KEY`, `EXCHANGE_API_SECRET`, `SMTP_USER`, `SMTP_PASS`, `RESEND_API_KEY`, `EMAIL_FROM`) in `.env.example` and read them exclusively on the backend, then present the exact structured values for the user to place into AI Studio / hosting Environment Variables after implementation completes.
  - *Why*: Keeps runtime secrets clean, portable between AI Studio Secrets and external hosting, and prevents accidental secret exposure in client bundles.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

```
┌──────────────────────────────┐        HTTPS (JSON)         ┌───────────────────────────────────┐
│   Browser Client (React)     │ ──────────────────────────► │   Backend Server (Express)        │
│                              │                             │                                   │
│  • Sign Up (Live / Test Box) │                             │  • /api/exchange/user-summary     │
│  • Login & Email OTP Flow    │                             │  • /api/exchange/sync-users       │
│  • User Dashboard & Sync Btn │                             │  • /api/exchange/status           │
│  • Admin Users & API Gateway │ ◄────────────────────────── │  • /api/auth/send-otp (SMTP/Resend│
└──────────────┬───────────────┘   Sanitized Balance JSON    └─────────────────┬─────────────────┘
               │                                                               │
               ▼                                                               │ POST (x-token + form email)
┌──────────────────────────────┐                                               ▼
│ Relational Store & Rules     │                             ┌───────────────────────────────────┐
│  • accountMode: live | test  │                             │   Callex Exchange API             │
│  • callexDepositsUsdt        │                             │   callex.exchange/api/v1/         │
│  • callexCopyProfitUsdt      │                             │   user/summary                    │
│  • 20-Level Commission Math  │                             └───────────────────────────────────┘
└──────────────────────────────┘
```

### Data Model & Financial Mapping
- **Synced User Financial Fields**:
  - `accountMode`: `'live' | 'test'` (live accounts always resolve balances from Callex; test accounts keep manually entered test balances until switched/deleted).
  - `callexDepositsUsdt`: Maps directly from `data.total_deposits` (`0` if unregistered on Callex).
  - `callexCopyProfitUsdt` / `profitUsdt`: Maps directly from `data.total_copytrade_profit` (`0` if unregistered on Callex).
  - `callexTotalBalanceUsdt`: Derived as `callexDepositsUsdt + callexCopyProfitUsdt`.
  - `callexSyncedAt` & `callexRegistered`: Tracks sync timestamp and whether Callex returned a valid user record (`404`/not-found resolves cleanly to `$0.00`).
- **Commission & Pool Rules**: Downline `profitUsdt` (`total_copytrade_profit`) drives the 20-level network tree percentages (`3.00%` down to `0.05%`, totaling `14%`), direct referral bonus (`3%`), and leadership pool (`3%`), removing hardcoded mock earnings overlays from dashboard charts and summaries when live data is active.

### Interactive Component & State Mapping
- **Sign Up Form**: Validates email, password, sponsor code, and optional Test/Dev Mode toggle + custom test deposit/profit fields; persists `accountMode` and triggers OTP verification before activating the session.
- **Auth & Session Sync**: On login or registration verification completion, invokes the backend Callex summary route for the authenticated email, updates the user's relational record and active session, and emits reactive database update events so all dashboard widgets update immediately.
- **Dashboard & Admin Sync Handlers**: Manual "Sync Callex" controls in the User Dashboard and "Batch Sync All Users" in Admin API Gateway / Admin Users call the server proxy, surface clear loading/success/error states, and avoid blocking login if Callex returns empty/not-found (`$0.00` fallback).
- **Security Safeguards**: Backend proxy validates email format, enforces admin bearer authentication on batch sync routes, omits raw upstream errors or tokens from client responses, and reads SMTP/Resend/Exchange credentials strictly from `process.env`.
