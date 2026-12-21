# گزارش جامع معماری فنی و آمادگی اپلیکیشن موبایل — پلتفرم TGEX

> **نوع سند:** ممیزی فنی فقط‌خواندنی (READ-ONLY Audit)
> **هدف:** مرجع فنی برای معمار هوش مصنوعی بعدی جهت طراحی اپلیکیشن‌های موبایل Android/iOS با React + Capacitor
> **دامنه:** کل ریپازیتوری `Tgex-Copy-Trading-Platform`
> **قید:** در جریان این ممیزی هیچ فایلی از پروژه تغییر نکرد، هیچ پکیجی نصب نشد و هیچ سکرتی افشا نشد. تنها خروجی، همین فایل گزارش است.

## راهنمای برچسب‌گذاری شواهد

در سراسر این گزارش، هر نتیجه با یکی از سه برچسب زیر مشخص شده است:

- **VERIFIED** — مستقیماً از کد منبع قابل اثبات است (فایل + تابع + محدودهٔ خط).
- **INFERRED** — از شواهد کد استنتاج شده، ولی نیازمند تأیید نهایی (مثلاً رفتار زیرساخت production).
- **UNKNOWN** — در کد موجود قابل اثبات نیست و نیازمند پرسش از مالک پروژه است.

---

# ۱. خلاصهٔ مدیریتی (Executive Summary)

**TGEX (تیجکس)** یک **پلتفرم کپی‌تریدینگ غیرحضانتی** فارسی/انگلیسی است که روی دامنهٔ `tgex.online` اجرا می‌شود. این سیستم یک **SPA با React 19 + Vite 6** است که توسط یک **سرور Node.js/Express 4 تک‌پروسه‌ای** (باندل‌شده به `dist/server.cjs` با esbuild) سرو می‌شود. سرور هم فایل‌های استاتیک SPA را ارائه می‌دهد و هم APIهای بک‌اند را در همان پروسه اجرا می‌کند؛ لایهٔ دادهٔ اصلی یک **دیتابیس SQLite** (فایل `data/tgex.sqlite`) است که از طریق `node:sqlite` (ماژول بومی Node ≥ 22.5) مدیریت می‌شود. **(VERIFIED)**

لایهٔ کسب‌وکار اصلی حول یک **موتور پورسانت ۲۰ سطحی** ساخته شده که به‌صورت یک ماژول TypeScript خالص و مشترک بین کلاینت و سرور پیاده‌سازی شده است تا هیچ‌گاه محاسبات مالی بین دو طرف واگرا نشود. **(VERIFIED — `src/services/db/commissionEngine.ts`)**

یکپارچه‌سازی خارجی با یک صرافی/پلتفرم با نام **Callex** انجام می‌شود: مجموع واریزها (`total_deposits`) و سود کپی‌تریدینگ (`total_copytrade_profit`) هر کاربر بر اساس **آدرس ایمیل** از API خارجی خوانده می‌شود و سپس در دیتابیس محلی ذخیره و منجر به بازمحاسبهٔ پورسانت شبکه می‌گردد. **(VERIFIED)**

**نکتهٔ کلیدی برای اپ موبایل:** در حال حاضر **هیچ پکیج یا کانفیگ Capacitor در پروژه وجود ندارد** و **هیچ سیستم احراز هویت سمت‌سرور برای کاربران عادی پیاده‌سازی نشده است** — احراز هویت کاربر فعلاً کاملاً سمت کلاینت (Mock) و بر پایهٔ `localStorage`/`documents` است. این دو مورد، مهم‌ترین شکاف‌ها برای مهاجرت به موبایل هستند. **(VERIFIED)**

---

# ۲. پشتهٔ فناوری (Project Technology Stack)

منبع اصلی: `package.json`. **(VERIFIED)**

## ۲.۱. زبان و زمان اجرا

| مورد | مقدار | منبع |
|---|---|---|
| زبان برنامه‌نویسی | TypeScript `~5.8.2` + TSX | `package.json:52` |
| نسخهٔ Node موردنیاز | `>=22.5.0` | `package.json:6-8` — دلیل: استفادهٔ `node:sqlite` |
| نوع ماژول | ESM (`"type": "module"`) | `package.json:5` |

## ۲.۲. فرانت‌اند

| مورد | نسخه | منبع |
|---|---|---|
| React | `^19.0.1` | `package.json:39` |
| React DOM | `^19.0.1` | `package.json:40` |
| Vite | `^6.4.6` | `package.json:42` |
| @vitejs/plugin-react | `^5.0.4` | `package.json:31` |
| Tailwind CSS | `^4.1.14` + `@tailwindcss/vite` | `package.json:27,50` |
| lucide-react (آیکون) | `^0.546.0` | `package.json:35` |
| motion (انیمیشن) | `^12.23.24` | `package.json:36` |
| recharts (نمودار) | `^3.10.1` | `package.json:41` |
| @google/genai | `^2.4.0` | `package.json:27` |

## ۲.۳. بک‌اند

| مورد | نسخه | منبع |
|---|---|---|
| Express | `^4.21.2` | `package.json:34` |
| compression | `^1.8.2` | `package.json:32` |
| mysql2 | `^3.26.1` | `package.json:37` (پشتیبانی اختیاری MySQL) |
| nodemailer | `^10.6.2` | `package.json:38` |
| dotenv | `^17.2.3` | `package.json:33` |
| ws | `^8.23.2` | `package.json:43` |
| node:sqlite | بومی Node ≥ 22.5 | `server/db/sqliteDriver.ts:36` |

## ۲.۴. ابزارهای ساخت و توسعه

| مورد | نسخه | منبع |
|---|---|---|
| tsx (اجرای dev) | `^4.21.0` | `package.json:51` |
| esbuild (باندل سرور) | `^0.28.1` | `package.json:49` |
| autoprefixer | `^10.4.21` | `package.json:48` |

**اسکریپت‌های کلیدی (`package.json:9-25`):**

- `dev`: `tsx server.ts` — اجرای سرور توسعه با Vite middleware.
- `build`: `vite build && node scripts/precompress-assets.mjs && esbuild server.ts --bundle --platform=node --format=cjs --packages=external --sourcemap --outfile=dist/server.cjs`
- `build:vercel`: `vite build` (فقط SPA، برای hosting serverless).
- `start`: `node dist/server.cjs`
- `lint`: `tsc --noEmit`
- `test`: `tsx --test src/services/db/commissionEngine.test.ts server/db/repository.integration.test.ts` (بر پایهٔ test runner بومی Node).
- `deploy:bundle` / `deploy:verify`: ساخت باندل استقرار و بررسی آن.

## ۲.۵. پکیج منیجر

**npm** — بر پایهٔ `package.json` و وجود فیلد `overrides` (ویژهٔ npm) و نبود `pnpm-lock.yaml`/`yarn.lock`. **(INFERRED)**

## ۲.۶. مدیریت وضعیت (State Management)

**بدون کتابخانهٔ state خارجی** (نه Redux، نه Zustand، نه MobX). وضعیت با `useState`/`useEffect`/`useContext` مدیریت می‌شود. تنها Context سراسری، `LanguageContext` است. منبع: نبود وابستگی state در `package.json` و ساختار `src/context/`. **(VERIFIED — عدم وجود وابستگی)**

## ۲.۷. مسیریابی (Routing)

**روتر دست‌ساز مبتنی بر History API مرورگر** — بدون react-router. تابع `resolveRouteFromPathname(pathname)` در `src/App.tsx:65` مسیر را به `PageId` نگاشت می‌کند و ناوبری با `window.history.pushState` + رویداد `popstate` انجام می‌شود (`src/App.tsx:84,155,261-266`). **(VERIFIED)**

---

# ۳. ساختار کامل پروژه (Complete Project Structure)

## ۳.۱. درخت پوشه‌ها

```text
Tgex-Copy-Trading-Platform/
├── server.ts                     # ورودی سرور Express (هم API، هم سرو SPA، هم SEO)
├── index.html                    # پوستهٔ SPA + JSON-LD + fallback بدون JS
├── site.config.json              # تنظیمات سایت (ایمیل تماس و …)
├── package.json                  # اسکریپت‌ها، وابستگی‌ها، overrides
├── vercel.json                   # کانفیگ استقرار serverless روی Vercel
├── tsconfig.json
│
├── api/                          # توابع serverless (فقط برای Vercel)
│   ├── admin/{login,verify}.ts
│   ├── auth/{send-otp,verify-otp}.ts
│   └── exchange/{status,sync-users,user-summary}.ts
│
├── server/
│   └── db/                       # لایهٔ دسترسی داده
│       ├── database.ts           # bootstrap دیتابیس، migration، seed
│       ├── sqliteDriver.ts       # wrapper همگام روی node:sqlite
│       ├── repository.ts         # تمام read/write (users, ledger, withdrawals…)
│       ├── router.ts             # Express Router روی /api/db/*
│       ├── types.ts              # تایپ‌های ردیف‌های دیتابیس
│       ├── schema.sqlite.sql     # اسکیمای SQLite
│       ├── schema.mysql.sql      # اسکیمای معادل MySQL
│       └── repository.integration.test.ts
│
├── src/                          # فرانت‌اند React
│   ├── main.tsx                  # نقطهٔ ورود کلاینت
│   ├── App.tsx                   # روتر اصلی + چیدمان + مدیریت صفحه
│   ├── types.ts                  # PageId، DashboardTab، User، …
│   ├── config/platformMode.ts    # آدرس‌های پروکسی Callex + حالت test/live
│   ├── context/{LanguageContext.tsx, translations.ts}
│   ├── data/mockData.ts          # داده‌های نمایشی/دموی داشبورد
│   ├── services/                 # لایهٔ سرویس فرانت‌اند
│   │   ├── authService.ts            # احراز هویت (Wrapper)
│   │   ├── adminAuthService.ts
│   │   ├── adminService.ts
│   │   ├── callexService.ts          # کلاینت پروکسی صرافی
│   │   ├── earningsService.ts
│   │   ├── rankService.ts
│   │   ├── seoService.ts
│   │   ├── blogService.ts / cmsService.ts / ticketService.ts
│   │   ├── emailService.ts / devopsTemplates.ts
│   │   └── db/                        # لایهٔ دادهٔ فرانت
│   │       ├── commissionEngine.ts   # ★ موتور خالص پورسانت (مشترک سرور/کلاینت)
│   │       ├── databaseService.ts    # کش سرور-محور + API دامنه
│   │       ├── dbClient.ts           # کلاینت HTTP روی /api/db/*
│   │       └── docStore.ts           # ذخیره‌سازی JSON (سessions, credentials, KYC…)
│   └── components/               # کامپوننت‌های UI
│       ├── {Navbar,Footer,AuthModal,LanguageSwitcher,LanguageLoadingOverlay}.tsx
│       ├── admin/                # ۲۷ صفحهٔ پنل مدیریت
│       ├── auth/                 # Login, Register, Forgot/Reset, Verify, AuthFlow
│       ├── dashboard/            # UserDashboard, Sidebar, Withdrawals, Support, AdCanvas
│       ├── earnings/             # UserEarningsPage
│       ├── levels/               # TwentyLevelsPage
│       ├── network/              # UserNetworkPage
│       ├── rank/                 # UserRankPage
│       └── pages/                # صفحات عمومی (Home, About, Blog, FAQ, …)
│
├── speed-kit/                    # ابزارهای خودکار SEO/Performance/Deploy
│   ├── seo-check.mjs / perf-audit.mjs / link-check.mjs
│   ├── build-deploy-bundle.mjs / lib.mjs / budgets.json
│
├── scripts/precompress-assets.mjs  # ساخت فایل‌های .br/.gz برای asset های build
├── deploy/                       # کانفیگ استقرار Apache/Passenger
│   ├── .htaccess / Passengerfile.json / apache-passenger.conf
├── data/tgex.sqlite              # فایل دیتابیس SQLite در زمان اجرا
└── public/                       # فایل‌های استاتیک (robots.txt، llms.txt، favicon…)
```

## ۳.۲. مسئولیت پوشه‌ها و فایل‌های کلیدی

| مسیر | مسئولیت | برچسب |
|---|---|---|
| `server.ts` | قلب بک‌اند: راه‌اندازی Express، سرو SPA، تمام APIها (`/api/auth`, `/api/admin`, `/api/exchange`, `/api/db`, SEO/sitemap/robots، MCP card) | VERIFIED |
| `server/db/database.ts` | باز کردن SQLite، اعمال schema، migration forward-only و seed اولیه (levels/ranks/settings/users/withdrawals) | VERIFIED |
| `server/db/repository.ts` | تمام عملیات CRUD و منطق مالی سرور (پورسانت، Callex، برداشت) | VERIFIED |
| `server/db/router.ts` | اکسپوز داده در `/api/db/*` (snapshot, users, ledger, withdrawals, documents) | VERIFIED |
| `src/services/db/commissionEngine.ts` | ریاضیات قراردادی پورسانت (۲۰ سطح، direct، leadership pool) — منبع حقیقت واحد | VERIFIED |
| `src/services/db/databaseService.ts` | کش سمت کلاینت + API دامنه؛ در حالت سرور-محور از snapshot پر می‌شود | VERIFIED |
| `src/services/db/dbClient.ts` | تنها نقطهٔ ارتباط مرورگر با `/api/db/*` | VERIFIED |
| `src/services/callexService.ts` | کلاینت سمت‌کلاینت برای پروکسی Callex | VERIFIED |
| `src/App.tsx` | روتر/client-side navigation و مونتاژ صفحات | VERIFIED |

## ۳.۳. وابستگی‌های مرتبط و نسخه‌ها

مطابق بخش ۲. هیچ وابستگی مرتبط با موبایل/Capacitor وجود ندارد. `npm overrides` برای وصلهٔ آسیب‌پذیری‌ها تنظیم شده است (`package.json:55-63`). **(VERIFIED)**

---

# ۴. فهرست جامع قابلیت‌های داشبورد کاربری (Website Dashboard Feature Inventory)

## ۴.۱. ساختار تب‌های داشبورد

`DashboardTab` در `src/types.ts:52-65` این تب‌ها را تعریف می‌کند: `overview`, `network`, `referrals`, `levels`, `earnings`, `withdrawals`, `rank`, `copy-trading`, `profile`, `security`, `notifications`, `support-tickets`, `ads`. **(VERIFIED)**

رندر تب‌ها در `src/components/dashboard/UserDashboard.tsx:580-1200` (شرط‌های `activeTab === '...'`). **(VERIFIED)**

## ۴.۲. فهرست امکانات (Feature Inventory)

| Feature | Frontend Component | Backend Endpoint | Database Source | Status |
|---|---|---|---|---|
| نمای کلی/موجودی و سود | `dashboard/UserDashboard.tsx` (`overview`) | `GET /api/db/snapshot` | `users` | VERIFIED |
| کیف پول/موجودی کل و در دسترس | `UserDashboard.tsx` | snapshot → `callex_deposits_usdt`, `callex_total_balance_usdt` | `users` | VERIFIED |
| سود کپی‌تریدینگ | `UserDashboard.tsx` | `POST /api/exchange/user-summary` | `users.callex_copy_profit_usdt` | VERIFIED |
| شبکه ۲۰ سطحی | `network/UserNetworkPage.tsx` | `GET /api/db/users/:id/network` | `users` (sponsor/placement) | VERIFIED |
| ۲۰ سطح (نمایش جداگانه) | `levels/TwentyLevelsPage.tsx` | snapshot/network | `commission_levels` + `users` | VERIFIED |
| ارجاع‌ها (referrals) | `UserDashboard.tsx` (`referrals`) | snapshot | `users.sponsor_id` | VERIFIED |
| لینک/کد دعوت شخصی | `databaseService.formatReferralCode` | — (محاسبهٔ کلاینت) | `users.id`/`referral_code` | VERIFIED |
| درآمد و پورسانت | `earnings/UserEarningsPage.tsx` | `GET /api/db/ledger` | `commission_ledger` | VERIFIED |
| رتبهٔ کاربر | `rank/UserRankPage.tsx` | `GET /api/db/snapshot` + rank overrides | `ranks`, `user_rank_overrides` | VERIFIED |
| درخواست برداشت | `dashboard/UserWithdrawalsSection.tsx` | `GET/POST /api/db/withdrawals` | `withdrawals` | VERIFIED |
| تاریخچه تراکنش/برداشت | `UserWithdrawalsSection.tsx` | `GET /api/db/withdrawals` | `withdrawals` | VERIFIED |
| تیکت پشتیبانی | `dashboard/UserSupportTicketsSection.tsx` | snapshot/documents | `support_tickets`, `ticket_messages` | VERIFIED |
| نمایه/پروفایل | `UserDashboard.tsx` (`profile`) | snapshot | `users` | VERIFIED |
| امنیت/۲FA | `UserDashboard.tsx` (`security`) | snapshot | `users.two_factor_enabled` | VERIFIED |
| اعلان‌ها | `UserDashboard.tsx` (`notifications`) | snapshot | `documents`/admin_activities | VERIFIED |
| تبلیغات (Ad Canvas) | `dashboard/AdCanvasPage.tsx` | `GET/POST /api/ad-boards/:boardId` | `documents` | VERIFIED |
| KYC / احراز هویت | (اقدام در جریان؛ جدول آماده) | snapshot/documents | `kyc_applications`, `kyc_documents`, `kyc_audit_logs` | VERIFIED (جدول) / INFERRED (UI) |
| کپی‌تریدینگ (تب) | `UserDashboard.tsx` (`copy-trading`) | `POST /api/exchange/user-summary` | `users`, `exchange_sync_log` | VERIFIED |

**نکتهٔ مهم:** بسیاری از این «ویژگی‌ها» از یک **snapshot واحد** (`GET /api/db/snapshot`) تغذیه می‌شوند، نه از endpointهای اختصاصی؛ یعنی کلاینت یک payload بزرگ می‌گیرد و روی آن محاسبات انجام می‌دهد. این الگو برای موبایل بهینه نیست (بخش ۱۲). **(VERIFIED — `server/db/router.ts:39-41`, `server/db/repository.ts:989-999`)**

## ۴.۳. کدام مقادیر واقعی‌اند و کدام محاسبهٔ داینامیک می‌شوند

- **ذخیره‌شده و پایدار در DB:** `callex_deposits_usdt`, `callex_copy_profit_usdt`, `callex_total_balance_usdt`, `total_earnings_usdt`, `current_month_earnings_usdt`, `profit_usdt`, `volume_usdt` — در `users` (VERIFIED، `server/db/schema.sqlite.sql:36-63`).
- **محاسبهٔ داینامیک روی کلاینت:** شمارش زیرمجموعه‌ها/اعضای فعال و تعداد directs در `authService.ts:225-227` و در `UserDashboard.tsx` (INFERRED/VERIFIED برای توابع `databaseService.getSubtreeUsers`/`getDirectReferrals`).
- **محاسبهٔ داینامیک سمت سرور:** پورسانت شبکه، direct referral و leadership pool — فقط در `recalculateAllNetworkEarnings` (`repository.ts:692-739`) و موتور خالص `computeSystemCommissions` (`commissionEngine.ts:1368`). **(VERIFIED)**

---

# ۵. تحلیل یکپارچه‌سازی API خارجی (External API Integration — Callex)

این بخش یکی از مهم‌ترین بخش‌های ممیزی است. **(همهٔ موارد VERIFIED مگر خلاف آن ذکر شود)**

## ۵.۱. پیکربندی API خارجی

- **متغیرهای محیطی:** `EXCHANGE_API_KEY` (یا `EXCHANGE_API_SECRET`) به‌عنوان توکن، و `EXCHANGE_API_URL` برای endpoint.
- **مقدار پیش‌فرض endpoint:** `https://callex.exchange/api/v1/user/summary`
- **منابع:**
  - سرور Express: `server.ts:628-637` تابع `getCallexConfig()`
  - تابع serverless: `api/exchange/user-summary.ts:15-16`
  - کلاینت: `src/config/platformMode.ts:9-11`

```ts
// server.ts:628-637 (خلاصه)
const token = (process.env.EXCHANGE_API_KEY || process.env.EXCHANGE_API_SECRET || '').trim();
const endpoint = (process.env.EXCHANGE_API_URL || 'https://callex.exchange/api/v1/user/summary').trim();
```

**سکرت هرگز به کلاینت نمی‌رود:** تنها نسخهٔ ماسک‌شده (`maskedToken`) در `GET /api/exchange/status` برگردانده می‌شود (`server.ts:744-757`). **(VERIFIED)**

## ۵.۲. سرویس/ماژولِ سازندهٔ درخواست

| لایه | فایل | تابع |
|---|---|---|
| سرور (اصلی) | `server.ts:639-719` | `fetchCallexUserSummary(email)` |
| سرور (لیست‌گروهی) | `server.ts:801-883` | route `/api/exchange/sync-users` |
| serverless | `api/exchange/user-summary.ts:13-86` | `fetchCallexUserSummary` |
| کلاینت | `src/services/callexService.ts:75-131` | `CallexService.fetchUserSummary` |

## ۵.۳. endpoint فراخوانی‌شده و پارامترها

- **متد:** `POST` به endpoint Callex.
- **هدرها:** `Accept: application/json` و **`x-token: <EXCHANGE_API_KEY>`**.
- **بدنه:** `FormData` با یک فیلد `email` (ایمیل نرمال‌شده به lowercase).
- **timeout:** ۱۰ ثانیه با `AbortController`.

```ts
// server.ts:666-678 (ساختار درخواست — نمونهٔ پاک‌سازی‌شده)
const formData = new FormData();
formData.append('email', cleanEmail);
const response = await fetch(endpoint, {
  method: 'POST',
  headers: { 'Accept': 'application/json', 'x-token': token },
  body: formData,
  signal: controller.signal
});
```

## ۵.۴. نحوهٔ شناسایی کاربر با ایمیل

- ایمیل **کلید شناسایی** در هر دو جهت است: درخواست به Callex با ایمیل، و در بازگشت، نگاشت به کاربر داخلی با `getUserById(email)` که در SQL روی `id OR lower(email)` جست‌وجو می‌کند (`repository.ts:104-110`, `applyCallexSummary` در `repository.ts:746-753`). **(VERIFIED)**

## ۵.۵. ساختار پاسخ Callex (نمونهٔ پاک‌سازی‌شده)

پاسخ موفق Callex در کد به این شکل تفسیر می‌شود:

```json
{
  "success": true,
  "data": {
    "email": "user@example.com",
    "total_deposits": 1000.00,
    "total_copytrade_profit": 125.50
  }
}
```

- `total_balance` در کد سمت سرور از `deposits + copyProfit` ساخته می‌شود (`server.ts:696`).
- شرط اعتبار: `response.ok && payload.success && payload.data` (`server.ts:682`).

## ۵.۶. ساختار پاسخ بک‌اند داخلی TGEX

`POST /api/exchange/user-summary` (`server.ts:760-798`):

```json
{
  "success": true,
  "configured": true,
  "registered": true,
  "syncedAt": "2026-...Z",
  "data": {
    "email": "user@example.com",
    "total_deposits": 1000,
    "total_copytrade_profit": 125.5,
    "total_balance": 1125.5
  },
  "message": null
}
```

## ۵.۷. نحوهٔ محاسبه/دریافت مجموع واریز و سود کپی‌تریدینگ

- **واریزها:** مستقیم از `payload.data.total_deposits` (بدون محاسبه) → `Math.max(0, …)` و گرد به سنت.
- **سود کپی‌تریدینگ:** Callex فقط یک **مقدار تجمعی (cumulative)** برمی‌گرداند؛ بنابراین TGEX «دلتا» را محاسبه می‌کند:
  - `computePeriodProfit(cumulativeNow, prevCumulative, existingPeriodProfit, lastPeriodKey, periodKey)` در `commissionEngine.ts:192-218`.
  - تفکیک مرز دوره با `classifyPeriodBoundary` → `initial | same | carryover | gap` (`commissionEngine.ts:176-185`).
  - در حالت `gap` (فاصلهٔ ۲+ ماه)، دلتا **به دورهٔ جاری نسبت داده نمی‌شود** بلکه در `callex_pending_review_profit_usdt` نگه داشته می‌شود تا ادمین صریحاً تصمیم بگیرد (`repository.ts:799-810`). **(VERIFIED)**

## ۵.۸. کشینگ

- **در سمت Callex:** کد کش صریح ندارد؛ هر فراخوانی مستقیم به API می‌رود (VERIFIED — نبود لایهٔ cache).
- **در TGEX:** مقدار در ستون‌های `callex_*` کاربر ذخیره می‌شود و `callex_synced_at` مهر زمانی آخرین همگام‌سازی است. یک محافظ «out-of-order» وجود دارد که رویداد قدیمی‌تر را رد می‌کند (`repository.ts:756-763`). **(VERIFIED)**

## ۵.۹. ذخیره در دیتابیس محلی

بله. `applyCallexSummary` (repository.ts:746-837) این ستون‌ها را به‌روزرسانی می‌کند:

```
volume_usdt, profit_usdt, callex_deposits_usdt, callex_copy_profit_usdt,
callex_total_balance_usdt, callex_synced_at, callex_registered,
callex_cumulative_profit_usdt, callex_week_profit_usdt, callex_prev_cumulative_usdt,
callex_last_period_key, callex_week_key, callex_weekly_profit_usdt,
callex_sync_status, callex_pending_review_profit_usdt
```

و یک ردیف در `exchange_sync_log` درج می‌کند. سپس `recalculateAllNetworkEarnings(periodKey)` را فراخوانی می‌کند. **(VERIFIED — `repository.ts:817-835`)**

## ۵.۱۰. فرانت‌اند مستقیم API خارجی را صدا می‌زند یا بک‌اند؟

**فرانت‌اند هرگز مستقیماً Callex را صدا نمی‌زند.** `callexService` فقط به مسیرهای **داخلی** (`/api/exchange/status`, `/api/exchange/user-summary`, `/api/exchange/sync-users`) درخواست می‌زند (منبع: `src/config/platformMode.ts:9-11`). **این معماری برای موبایل مناسب است**، چون توکن سمت سرور می‌ماند. **(VERIFIED)**

## ۵.۱۱. مدیریت خطا/تایم‌اوت/کاربر ناموجود

| سناریو | رفتار | منبع |
|---|---|---|
| توکن پیکربندی نشده | `configured:false`، مقادیر صفر، پیام توضیحی | `server.ts:651-661` |
| تایم‌اوت (>۱۰s) | `AbortError` → `total_*: 0`، پیام `Callex request timed out` | `server.ts:706-715` |
| غیرقابل‌دسترس | `message: 'Callex API unreachable'` | همان |
| کاربر ناموجود (`registered:false`) | `applyCallexSummary` در sync گروهی **رد می‌شود** تا موجودی ذخیره‌شده صفر نشود | `server.ts:856-866` |
| پاسخ نامعتبر | مقادیر صفر + پیام وضعیت HTTP | `server.ts:682-692` |

## ۵.۱۲. همگام‌سازی دوره‌ای یا بر اساس تقاضا؟

**بر اساس تقاضا (on-demand):**
- در **ورود کاربر** (login) یک sync تکی انجام می‌شود (`authService.ts:454-479`).
- در **ثبت‌نام/تأیید ایمیل** نیز sync می‌شود (`authService.ts:636-645, 819-828`).
- در **پنل ادمین**، دکمهٔ sync گروهی `POST /api/exchange/sync-users` را با لیست ایمیل‌ها فراخوانی می‌کند (batch size = 5، حداکثر ۲۰۰ ایمیل).

هیچ cron/scheduler دوره‌ای در کد وجود ندارد. **(VERIFIED — نبود scheduler)**

## ۵.۱۳. چند حساب خارجی برای یک کاربر TGEX؟

**خیر.** نگاشت یک‌به‌یک بر اساس ایمیل است؛ ساختار داده فقط یک مجموعهٔ `callex_*` برای هر کاربر دارد. **(VERIFIED)**
> پاسخ به پرسش ۱۴ پرامپت: تنها یک حساب Callex به‌ازای هر ایمیل.

## ۵.۱۴. نگاشت حساب خارجی به شناسهٔ داخلی

`getUserById(email)` روی `id OR lower(email)` جست‌وجو می‌کند و کاربر را برمی‌گرداند؛ سپس به‌روزرسانی روی `WHERE id = user.id` انجام می‌شود. یعنی **ایمیل، شناسهٔ اتصال** و **`users.id` (فرمت `DX-xxxxxx`)، کلید اصلی داخلی** است. **(VERIFIED)**

## ۵.۱۵. نمودار جریان یکپارچه‌سازی (خلاصهٔ متنی)

```
Frontend (React)
  └─ callexService.fetchUserSummary(email)
       └─ POST /api/exchange/user-summary        (بک‌اند TGEX، توکن سمت سرور)
            └─ fetchCallexUserSummary(email)
                 └─ POST https://callex.exchange/api/v1/user/summary
                      headers: { x-token: EXCHANGE_API_KEY }
                      body:    FormData(email)
                          │
                          ▼
              parse: total_deposits, total_copytrade_profit
              computePeriodProfit (delta vs prevCumulative)
              classifyPeriodBoundary (initial|same|carryover|gap)
                          │
                          ▼
       applyCallexSummary → UPDATE users (callex_* columns)
                          + INSERT exchange_sync_log
                          + recalculateAllNetworkEarnings(periodKey)
                          │
                          ▼
                 GET /api/db/snapshot → Dashboard UI
```

---

# ۶. معماری دیتابیس (Database Architecture and Data Model)

## ۶.۱. موتور دیتابیس و اتصال

- **موتور:** **SQLite** از طریق ماژول بومی `node:sqlite` (`DatabaseSync`). فایل: `data/tgex.sqlite` (قابل override با `DB_FILE`).
- **درایور:** `server/db/sqliteDriver.ts` یک wrapper همگام با متدهای `exec/prepare/transaction` ارائه می‌دهد و `PRAGMA journal_mode = DELETE; PRAGMA foreign_keys = ON;` را اعمال می‌کند (`sqliteDriver.ts:53-57`).
- **راه‌اندازی:** `getDb()` (database.ts:40-49) → اجرای schema → `migrateSchema` (forward-only).
- **بوت استرپ کامل:** `initDatabase()` (database.ts:291-299) → `seedCommissionLevels`, `seedRanks`, `seedSettings`, `seedUsers`, `seedWithdrawals`.

**(VERIFIED)**

## ۶.۲. MySQL: پشتیبانی می‌شود ولی پیکربندی نشده

- `server/db/schema.mysql.sql` **وجود دارد** (اسکیمای معادل).
- `mysql2` در dependencies هست.
- ولی: `getDb()` **همیشه** `createSqliteDatabase` را صدا می‌زند و مسیر MySQL در `database.ts` پیاده‌سازی نشده است (فقط در کامنت به `DB_CLIENT=mysql` اشاره شده؛ `database.ts:6-8`).
- در `router.ts:35` فقط شناسهٔ `engine` گزارش می‌شود (`process.env.DB_CLIENT || 'sqlite'`) — سطح گزارش، نه انتخاب درایور.

**نتیجه:** **production فعلاً SQLite است مگر در آینده مسیر MySQL پیاده‌سازی شود.** پاسخ صریح پرامپت (پرسش «آیا از SQLite، MySQL یا هر دو استفاده می‌شود؟»): **در کد اجرایی فقط SQLite؛ MySQL «پشتیبانی‌شده ولی پیکربندی‌نشده» است.** **(VERIFIED/INFERRED)**

## ۶.۳. لایهٔ مخزن (Repository)

`server/db/repository.ts` تمام read/write را در خود دارد و اشیای camelCase معادل `DbUserEntity` فرانت را برمی‌گرداند (repository.ts:1-5). رابط HTTP آن `server/db/router.ts` روی `/api/db/*` است. **(VERIFIED)**

## ۶.۴. فهرست جداول (Database Inventory)

منبع: `server/db/schema.sqlite.sql`. **(VERIFIED)**

| Table | Purpose | Primary Key | ستون‌های مهم | روابط |
|---|---|---|---|---|
| `users` | کاربران و دادهٔ مالی | `id` (TEXT) | `email`, `username`, `sponsor_id`, `placement_parent_id`, `rank_name`, `callex_*` | self-ref: `sponsor_id`, `placement_parent_id` |
| `user_credentials` | رمز کاربران (سطح سرور) | `user_id` | `email`, `password_hash`, `password_salt` | ← `users.id` (منطقی) |
| `auth_sessions` | نشست‌های سرور | `token` | `refresh_token`, `user_id`, `expires_at` | ← `users.id` |
| `pending_verifications` | OTP در DB | `email` | `otp_hash`, `expires_at` | — |
| `user_rank_overrides` | override دستی رتبه | `user_key` | `rank_id` | ← کاربر |
| `commission_levels` | نرخ ۲۰ سطح (A–T) | `level_number` | `letter`, `rate_percent`, `tier_group` | — |
| `ranks` | ۹ رتبهٔ قراردادی | `id` | `commission_multiplier`, `leadership_pool_percent`, `unlocked_levels` | — |
| `commission_ledger` | دفتر پورسانت | `id` (INTEGER) | `beneficiary_id`, `source_user_id`, `source_type`, `period_key`, `origin` | ← `users.id` (منطقی) |
| `withdrawals` | درخواست برداشت | `id` (TEXT) | `user_id`, `wallet_address`, `amount_usdt`, `status` | ← `users.id` |
| `payouts` | لاگ پرداخت‌ها | `id` | `user_id`, `payout_type`, `period_key` | ← `users.id` |
| `kyc_applications` | KYC | `id` | `user_id`, `status`, `id_number` | ← `users.id` |
| `kyc_documents` | مدارک KYC | `id` | `application_id`, `doc_type`, `file_path` | ← `kyc_applications.id` |
| `kyc_audit_logs` | لاگ KYC | `id` | `application_id`, `action` | ← `kyc_applications.id` |
| `admin_users` | ادمین‌ها | `id` | `email`, `password_hash`, `permissions` | — |
| `admin_audit_logs` | لاگ ادمین | `id` | `admin_email`, `action`, `target_*` | — |
| `admin_activities` | فعالیت‌های نمایشی | `id` | `type`, `title`, `badge_color` | — |
| `support_tickets` | تیکت‌ها | `id` | `user_id`, `category`, `status` | ← `users.id` |
| `ticket_messages` | پیام تیکت | `id` | `ticket_id`, `sender`, `message` | ← `support_tickets.id` |
| `deleted_users` | tombstone حذف | `user_key` | `deleted_at` | ← کاربر |
| `exchange_sync_log` | لاگ همگام‌سازی Callex | `id` | `email`, `total_deposits`, `total_copytrade_profit`, `period_key` | ← ایمیل |
| `platform_settings` | تنظیمات کلید-مقدار | `setting_key` | `setting_value` | — |
| `documents` | ذخیره‌سازی JSON عمومی | `doc_key` | `doc_value` (JSON) | polimorphic |
| `admin_sessions` | نشست ادمین | `token` | `admin_id`, `expires_at` | ← `admin_users.id` |

## ۶.۵. ایندکس‌ها

`idx_sponsor`, `idx_placement`, `idx_level_number` روی `users`؛ `idx_session_user`؛ `idx_ledger_beneficiary`, `idx_ledger_source`؛ `idx_wd_user`؛ `idx_payout_user`؛ `idx_kyc_user`, `idx_doc_app`, `idx_klog_app`؛ `idx_ticket_user`, `idx_msg_ticket`؛ `idx_sync_email`؛ `idx_admin_session`. **(VERIFIED)**

> **توجه:** روی `users.email` (کلید جست‌وجوی Hot در `getUserById`) ایندکس صریح وجود ندارد؛ اما `email TEXT NOT NULL UNIQUE` است و SQLite برای UNIQUE یک ایندکس خودکار می‌سازد. **(VERIFIED/INFERRED)**

## ۶.۶. تراکنش‌ها و ایمنی همزمانی مالی

- **عملیات تراکنشی:** `recalculateAllNetworkEarnings` (DELETE+INSERT داخل `db.transaction`)؛ `bulkUpsertUsers`؛ `seedUsers`؛ `seedWithdrawals`؛ `markUserDeleted`؛ `putDocuments`؛ `replaceWithdrawals`؛ `seedCommissionLevels`؛ `seedRanks`؛ `seedSettings`. **(VERIFIED)**
- **توزیع دقیق مالی:** موتور از اعداد صحیح `BigInt` (میکرو/سنت) و largest-remainder برای توزیع استفاده می‌کند تا خطای اعشاری ممیز شناور صفر شود (`commissionEngine.ts:390-467`). **(VERIFIED)**
- **Idempotency:** در `recalculateAllNetworkEarnings` فقط ردیف‌های `origin='engine'` برای همان `period_key` حذف و بازتولید می‌شوند؛ ردیف‌های `origin='manual'` و دوره‌های دیگر دست‌نخورده می‌مانند (`repository.ts:699-704`). **(VERIFIED)**
- **محافظ ترتیب رویداد:** رد کردن `syncedAt` قدیمی‌تر (`repository.ts:756-763`). **(VERIFIED)**

### پاسخ به پرسش‌های صریح بخش ۴ پرامپت

1. **SQLite یا MySQL؟** در کد اجرایی: **SQLite**. (VERIFIED)
2. **لایهٔ انتزاع چند-موتوری؟** رابط یکسان `SqlDatabase` تعریف شده و کامنت‌ها به «Phase 2: MySQL adapter» اشاره می‌کنند، اما **پیاده‌سازی MySQL موجود نیست**. (VERIFIED/INFERRED)
3. **دیتابیس توسعه؟** SQLite — `data/tgex.sqlite`. (VERIFIED)
4. **دیتابیس production؟** بر اساس شواهد کد: همان SQLite (چون `getDb` فقط SQLite را صدا می‌زند). (INFERRED)
5. **راه‌اندازی اتصال؟** `initDatabase()` → `getDb()` → `createSqliteDatabase(DB_FILE)`. (VERIFIED)
6. **امکان استفادهٔ همزمان چند کلاینت از همان DB؟** با یک پروسهٔ Node تک‌نمونه، بله؛ اما SQLite در حالت `journal_mode=DELETE` و بدون WAL برای **همزمانی نوشتن بالا** محدودیت دارد و Passenger با `PassengerMinInstances 2` **چند پروسه** اجرا می‌کند → ریسک قفل نوشتن. (INFERRED — بخش ۱۲)
7. **آیا عملیات مالی در تراکنش محافظت می‌شوند؟** بازمحاسبهٔ پورسانت بله؛ ولی به‌روزرسانی `applyCallexSummary` و سپس فراخوانی جداگانهٔ `recalculateAllNetworkEarnings` **در یک تراکنش واحد نیستند**. (VERIFIED)
8. **رسیدگی به به‌روزرسانی همزمان؟** محافظ out-of-order و idempotency نسبی موجود است، ولی قفل صریح نیست. (INFERRED)
9. **ریسک‌های سازگاری داده؟** چند-پروسه‌ای بودن Passenger + SQLite غیر-WAL؛ نبود FK واقعی (SQLite با `PRAGMA foreign_keys=ON` ولی جداول FK تعریف نکرده‌اند — فقط ایندکس). (INFERRED)

---

# ۷. مستندات API بک‌اند (Backend API Documentation)

منبع: `server.ts` و `server/db/router.ts`. **(VERIFIED)**

## ۷.۱. سلامت و آمادگی

| Method | Endpoint | Purpose | Auth | Request | Response |
|---|---|---|---|---|---|
| GET | `/api/health` | سلامت سرویس | — | — | `{status, service, timestamp}` |
| GET | `/api/ready` | آمادگی DB | — | — | `{status, database, uptimeSeconds}` |
| GET | `/api/db/health` | سلامت لایهٔ داده | — | — | `{status, engine, users, timestamp}` |

## ۷.۲. احراز هویت کاربر

| Method | Endpoint | Handler | Auth | Request | Response |
|---|---|---|---|---|---|
| POST | `/api/auth/send-otp` | `server.ts:331` (rateLimit 10/60s) | — | `{email, purpose}` | `{success, message, code?, expiresInSeconds, provider}` |
| POST | `/api/auth/verify-otp` | `server.ts:451` (rateLimit 20/60s) | — | `{email, code}` | `{success, message}` |

> **توجه مهم:** هیچ endpoint سروری برای `login`/`register` کاربران عادی وجود ندارد. `ExchangeAuthService.apiBaseUrl = '/api/auth'` در `authService.ts:1095` به مسیرهای `/login`, `/register`, `/verify-email`, … اشاره می‌کند که **در `server.ts` وجود ندارند**. (VERIFIED)

## ۷.۳. احراز هویت ادمین

| Method | Endpoint | Handler | Auth | Request | Response |
|---|---|---|---|---|---|
| POST | `/api/admin/login` | `server.ts:521` (rateLimit 8/60s) | — | `{identifier, password}` | `{success, token, expiresAt, admin{…}}` |
| GET | `/api/admin/verify` | `server.ts:592` | Bearer | — | `{valid, sub, role}` |

## ۷.۴. صرافی (Callex)

| Method | Endpoint | Handler | Auth | Request | Response |
|---|---|---|---|---|---|
| GET | `/api/exchange/status` | `server.ts:744` | — | — | `{connected, configured, endpoint, maskedToken, lastSyncAt, recentEvents}` |
| POST | `/api/exchange/user-summary` | `server.ts:760` | — | `{email}` | `{success, configured, registered, syncedAt, data{…}}` |
| POST | `/api/exchange/sync-users` | `server.ts:801` | **Bearer (admin)** | `{emails[]}` | `{success, configured, syncedAt, applied, results[]}` |

## ۷.۵. رتبه/تأییدیهٔ مدیریت

| Method | Endpoint | Handler | Auth | Request | Response |
|---|---|---|---|---|---|
| GET | `/api/admin/rank-approvals` | `server.ts:890` | Bearer | — | `{success, data[]}` |
| POST | `/api/admin/rank-approvals` | `server.ts:900` | Bearer | `{userId?, userEmail?, rankId, status, note?}` | `{success, data}` |

## ۷.۶. لایهٔ داده (`/api/db/*` — `server/db/router.ts`)

> **هشدار امنیتی:** این router **بدون هیچ احراز هویتی** روی Express mount شده است (`server.ts:317` → `app.use('/api/db', createDbRouter())`). همهٔ endpointها عمومی هستند. (VERIFIED — بخش ۱۲)

| Method | Endpoint | Purpose | Auth |
|---|---|---|---|
| GET | `/api/db/snapshot` | کل snapshot (users + withdrawals + documents + …) | ❌ |
| GET | `/api/db/users` | لیست کاربران | ❌ |
| GET | `/api/db/users/:id` | یک کاربر | ❌ |
| POST | `/api/db/users` | upsert کاربر | ❌ |
| PUT | `/api/db/users` | bulk upsert | ❌ |
| DELETE | `/api/db/users/:id` | mark deleted | ❌ |
| POST | `/api/db/users/restore` | بازگردانی | ❌ |
| GET | `/api/db/users/:id/network` | شبکهٔ ۲۰ سطحی | ❌ |
| GET | `/api/db/commission-levels` | نرخ سطوح | ❌ |
| GET | `/api/db/ledger` | دفتر پورسانت | ❌ |
| POST | `/api/db/recalculate` | بازمحاسبهٔ کل پورسانت‌ها | ❌ |
| POST | `/api/db/callex/apply` | اعمال خلاصهٔ Callex | ❌ |
| POST | `/api/db/callex/test-seed` | seed حساب تست | ❌ |
| POST | `/api/db/callex/resolve-pending` | تصمیم ادمین روی دلتای مبهم | ❌ |
| GET | `/api/db/withdrawals` | لیست برداشت‌ها | ❌ |
| POST | `/api/db/withdrawals` | upsert برداشت | ❌ |
| PUT | `/api/db/withdrawals` | replace کامل | ❌ |
| GET | `/api/db/documents` | همهٔ JSON docs | ❌ |
| PUT | `/api/db/documents` / `/:key` | نوشتن docs | ❌ |
| GET | `/api/db/rank-overrides` / PUT | override رتبه | ❌ |

## ۷.۷. SEO / عمومی

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/sitemap.xml` | سایت‌مپ داینامیک (`server.ts:1072`) |
| GET | `/robots.txt` | robots داینامیک + `Content-Signal` (`server.ts:1108`) |
| GET | `/.well-known/mcp/server-card.json` | کارت MCP Server (SEP-1649) (`server.ts:1178`) |
| GET | `/index.md` | نمایش Markdown صفحهٔ اصلی (`server.ts:1202`) |
| GET | `/` | SPA shell + مذاکرهٔ محتوا (`server.ts:1212`) |
| GET | `/api/seo/public`, POST `/api/seo/config`, POST `/api/seo/upload-image` | تنظیمات SEO (`server.ts:1222,1236,1296`) |
| GET | `/api/devops/status` | وضعیت DevOps (`server.ts:1349`) |
| GET/POST | `/api/ad-boards/:boardId` | تخته‌های تبلیغاتی (`server.ts:1413,1432`) |
| GET | `/api/blog/engagement`, POST `/api/blog/posts/:slug/view|like` | تعامل بلاگ (`server.ts:1534,1550,1587`) |
| GET | `*` | SPA fallback + 404 واقعی برای مسیرهای ناشناخته (`server.ts:1652`) |

## ۷.۸. کدام endpointها برای موبایل مناسب‌اند؟

- **مناسب و قابل استفادهٔ مستقیم:** `/api/exchange/user-summary` (بدون auth ولی فقط خواندنی)، `/api/auth/send-otp`, `/api/auth/verify-otp`، `/api/health`, `/api/ready`.
- **نامناسب برای موبایل (نیازمند تغییر):** تمام `/api/db/*` چون **بدون احراز هویت**، **بدون scoping کاربر** و بازگردانی دادهٔ **کل کاربران** در `snapshot` هستند؛ همچنین منطق کسب‌وکار (محاسبهٔ پورسانت) سمت کلاینت اجرا می‌شود.

---

# ۸. احراز هویت و امنیت (Authentication and Security)

## ۸.۱. جریان ورود کاربر (کلاینت-محور)

- **سرویس فعال:** `MockAuthService` — `export const authService = new MockAuthService()` (`authService.ts:1192`). **(VERIFIED)**
- **اعتبارسنجی:** `validateUserCredentials` (authService.ts:357-420) ایمیل را در `databaseService`/`MOCK_USERS` می‌جوید و رمز را با مقدار ذخیره‌شده مقایسه می‌کند.
- **ذخیرهٔ رمز:** در سند JSON با کلید `user_credentials` از طریق `docStore` (authService.ts:39-58) — یعنی در جدول `documents` سرور یا `localStorage`. **(VERIFIED)**
- **نشست:** `AuthSession` با توکن تصادفی `tgex_session_<rand>` و انقضای ۷ روزه، در `docStore` ذخیره می‌شود (`authService.ts:486-493, 1080-1086`). **این توکن هیچ امضای سروری یا اعتبارسنجی‌ای ندارد.**
- **Google Auth:** `googleAuth()` کاملاً mock است و یک کاربر ثابت می‌سازد (`authService.ts:985-1041`). **(VERIFIED)**

## ۸.۲. otp

- سرور دارای `POST /api/auth/send-otp` و `POST /api/auth/verify-otp` با `Map` در حافظه (`server.ts:328`) و انقضای ۵ دقیقه است.
- نسخهٔ serverless (`api/auth/send-otp.ts`) کد را در کوکی امضاشده (HttpOnly, HMAC-SHA256 با `OTP_SECRET`) می‌فرستد تا بین cold start ها معتبر بماند (`api/auth/send-otp.ts:18-37`). **(VERIFIED)**
- **ریسک:** در مسیر Express، کد OTP **در پاسخ JSON** هم برگردانده می‌شود (`server.ts:440` → `code: code`) حتی در حالت mock. (VERIFIED)

## ۸.۳. احراز هویت ادمین (تنها احراز هویت واقعی سروری)

- **رمز:** مقایسه با `ADMIN_PASSWORD` (constant-time) یا بررسی scrypt-hash پیش‌فرض (`server.ts:534-543`). **(VERIFIED)**
- **توکن:** HMAC-SHA256 با `ADMIN_SESSION_SECRET`، ساختار `<base64url(payload)>.<sig>` و انقضای ۸ ساعت (`server.ts:497-519`). **(VERIFIED)**
- **هشدار:** اگر `ADMIN_SESSION_SECRET` ست نشود، در Express مقدار تصادفی تولید می‌شود که با هر restart عوض می‌شود؛ در نسخهٔ serverless یک **fallback ثابت هاردکد** (`tgex-admin-session-fallback-v1`) استفاده می‌شود (`api/admin/login.ts:19`). **(VERIFIED — ریسک امنیتی)**
- **رمز پیش‌فرض ادمین هاردکد شده است** (`server.ts:483-485`, `api/admin/login.ts:13-15`). (VERIFIED — ریسک)

## ۸.۴. رمزنگاری، CORS، Rate limiting، CSRF، اعتبارسنجی ورودی

| مورد | وضعیت | منبع |
|---|---|---|
| هش رمز کاربر | scrypt در `hashPassword` سرور موجود ولی `MockAuthService` از آن استفاده نمی‌کند | `repository.ts:126-129` / VERIFIED |
| JWT/Refresh برای کاربر | **پیاده‌سازی نشده** (فقط جدول `auth_sessions` آماده است) | VERIFIED |
| RBAC | نقش `role` روی کاربر + `permissions` ثابت برای ادمین | VERIFIED |
| CORS | **پیکربندی نشده** (بدون `cors` یا هدر `Access-Control-Allow-*`) | VERIFIED |
| Rate limiting | فقط درون‌حافظه‌ای برای OTP و admin-login | `server.ts:270-286` / VERIFIED |
| CSRF | برای مسیرهای Bearer بی‌ربط؛ برای OTP serverless از `SameSite=Lax` استفاده می‌شود | VERIFIED |
| اعتبارسنجی ورودی | دستی (regex ایمیل، بررسی نوع) — بدون schema validator | VERIFIED |
| هدرهای امنیتی | `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, HSTS | `server.ts:247-266` / VERIFIED |

## ۸.۵. آیا معماری فعلی از کلاینت مستقل موبایل پشتیبانی می‌کند؟

**خیر — در وضعیت کنونی نه.** دلایل (VERIFIED):

1. ورود کاربر سمت کلاینت است و توکن قابل‌اعتماد سروری صادر نمی‌شود.
2. هیچ endpoint سروری برای login/register کاربران عادی وجود ندارد.
3. احراز هویت مسیر `/api/db/*` وجود ندارد و CORS تنظیم نشده است (برای اپ بومی Capacitor که `origin` متفاوت دارد مشکل‌ساز است).
4. `ExchangeAuthService` که مسیر آیندهٔ سرور-محور است، فقط یک stub بدون پیاده‌سازی سروری است.

---

# ۹. جریان دادهٔ داشبورد (Frontend and API Data Flow)

## ۹.۱. الگوی کلی

```
[Boot]
  App.tsx (main.tsx → hydrate)
    └─ databaseService hydrate
         └─ dbClient.snapshot()  →  GET /api/db/snapshot
              └─ repository.getSnapshot()
                   ├─ getAllUsers()          ← users
                   ├─ listWithdrawals()      ← withdrawals
                   ├─ getCommissionLevels()  ← commission_levels
                   ├─ getDeletedKeys()       ← deleted_users
                   ├─ getAllRankOverrides()  ← user_rank_overrides
                   └─ getAllDocuments()      ← documents
                        │
                        ▼
              کَش درون‌حافظهٔ کلاینت (_cache در databaseService)
                        │
                        ▼
     کامپوننت‌های داشبورد از کش می‌خوانند و محاسبه می‌کنند
```

**(VERIFIED — `server/db/router.ts:39-41`, `server/db/repository.ts:989-999`, `src/services/db/dbClient.ts:39`)**

## ۹.۲. برای هر کامپوننت مهم داشبورد

| کامپوننت | داده را می‌گیرد از | Endpoint بک‌اند | سرویس بک‌اند | جدول/API |
|---|---|---|---|---|
| نمای کلی (`UserDashboard` overview) | `databaseService` (از snapshot) | `GET /api/db/snapshot` | `repository.getSnapshot` | `users`, `documents` |
| شبکه (`UserNetworkPage`) | `dbClient.network(id)` | `GET /api/db/users/:id/network` | `getRelative20LevelsForUser` → `computeUserNetwork` | `users` |
| درآمد (`UserEarningsPage`) | `dbClient.ledger()` | `GET /api/db/ledger` | `getCommissionLedger` | `commission_ledger` |
| برداشت (`UserWithdrawalsSection`) | `dbClient.getWithdrawals()` | `GET /api/db/withdrawals` | `listWithdrawals` | `withdrawals` |
| رتبه (`UserRankPage`) | snapshot + `rankService` | `GET /api/db/snapshot` | snapshot | `ranks`, `user_rank_overrides` |
| سود کپی‌تریدینگ | `callexService.fetchUserSummary` | `POST /api/exchange/user-summary` | `fetchCallexUserSummary` → `applyCallexSummary` | `users`, `exchange_sync_log` |

## ۹.۳. منطق کسب‌وکاری که در فرانت است و باید به بک‌اند منتقل شود

**مهم (VERIFIED):**

1. **محاسبهٔ سود دوره‌ای/هفتگی و مرز دوره در ثبت‌نام/ورود:** `authService.login`/`register`/`verifyEmail` سمت کلاینت `callexService.fetchUserSummary` و سپس محاسبات را انجام می‌دهند (authService.ts:454-479, 636-645, 819-828). این منطق در سرور هم تکرار شده (`applyCallexSummary`) → **دو نسخه از منطق یکسان**.
2. **محاسبهٔ شماره‌های نمایشی (active/subtree counts):** `authService.ts:224-265` (`buildUserFromDbEntity`).
3. **پورسانت در کلاینت:** موتور خالص در `commissionEngine.ts` توسط `databaseService` هم روی کلاینت اجرا می‌شود (`databaseService.ts:13-32`).

هر سه مورد باید در معماری موبایل **فقط سمت سرور** اجرا شوند.

## ۹.۴. کامپوننت‌های React قابل استفادهٔ مجدد در Capacitor

- **قابل استفادهٔ مجدد با احتمال بالا:** کامپوننت‌های ارائه‌ای خالص و صفحات داشبورد (`components/dashboard/*`, `earnings/*`, `levels/*`, `network/*`, `rank/*`) چون به DOM/History API فقط در لبه وابسته‌اند.
- **نیازمند تغییر:** `App.tsx` (روتر History-محور به‌جای آن مناسب موبایل)، کامپوننت‌های وابسته به `window.location`، و هر جایی که مستقیماً `localStorage` را می‌خواند (`databaseService`, `docStore`).

**(INFERRED — بر پایهٔ بازرسی ساختار کد)**

---

# ۱۰. آمادگی موبایل و Capacitor (Capacitor and Mobile Application Readiness)

## پاسخ به پرسش‌های صریح بخش ۸ پرامپت

| # | پرسش | پاسخ | برچسب |
|---|---|---|---|
| 1 | آیا فرانت‌اند React فعلی قابل استفادهٔ مجدد است؟ | **تاحدی.** کامپوننت‌های UI قابل استفاده‌اند، ولی روتر History-محور، ورود کلاینت-محور و اتکای مستقیم به `localStorage` مانع استفادهٔ «بدون تغییر» می‌شوند. | INFERRED |
| 2 | آیا فرانت‌اند جدا برای موبایل بهتر است؟ | **ترجیحاً یک فرانت‌اند مشترک** با لایهٔ API و احراز هویت واقعی سروری؛ اگر منطق کسب‌وکار به سرور منتقل شود، یک پروژهٔ Capacitor کافی است. | INFERRED |
| 3 | کدام کامپوننت‌ها قابل استفادهٔ مجددند؟ | بخش ۹.۴. | INFERRED |
| 4 | آیا Android و iOS می‌توانند یک پروژهٔ Capacitor مشترک داشته باشند؟ | **بله** — Capacitor از یک `webDir` برای هر دو پلتفرم استفاده می‌کند. (امکان فنی) | VERIFIED (فنی) |
| 5 | چه تغییراتی در بک‌اند لازم است؟ | افزودن endpointهای سرور-محور برای کاربر (`/api/auth/login`, `/register`, `/refresh`)، افزودن احراز هویت + scoping کاربر به `/api/db/*`، تنظیم CORS، و انتقال محاسبات به سرور. | VERIFIED |
| 6 | آیا endpointهای فعلی برای موبایل مناسب‌اند؟ | فقط چند endpoint خواندنی؛ `/api/db/*` نامناسب و ناامن برای موبایل. | VERIFIED |
| 7 | آیا سیستم احراز هویت فعلی برای موبایل کار می‌کند؟ | **خیر** — کلاینت-محور و بدون توکن سروری. | VERIFIED |
| 8 | چه plugin های بومی ممکن است لازم شود؟ | به‌احتمال زیاد: Secure Storage (ذخیرهٔ توکن)، Push Notifications، App/Browser، Keyboard، Status Bar، Splash Screen، Filesystem (برای KYC/مدارک). (هیچ‌کدام نصب نشده‌اند) | INFERRED |
| 9 | آیا مشکل مسیریابی/استقرار/API مانع موبایل است؟ | **بله:** (الف) SPA rewrite و روتر History-محور؛ (ب) وابستگی به `origin` و نبود CORS؛ (ج) URLهای نسبی `/api/...` که در Capacitor نیاز به base URL مطلق سرور دارند؛ (د) challenge جاوااسکریپت CDN هاستینگر (`/hcdn-cgi/jschallenge`) روی بستر وب، ولی خارج از اپ بومی. | VERIFIED/INFERRED |

## ۱۰.۱. آمادگی فنی برای Capacitor

- **نصب‌نشده:** هیچ پکیج `@capacitor/*` و هیچ فایل `capacitor.config.*` وجود ندارد. (VERIFIED — grep)
- **قابل‌استفاده بودن `webDir`:** خروجی `vite build` در `dist/` قرار می‌گیرد و می‌تواند مستقیماً `webDir` باشد. **(VERIFIED — `package.json:11`, `vercel.json:5`)**
- **نکتهٔ کلیدی URLهای API:** تمام فراخوانی‌ها نسبی‌اند (`/api/...`); در اپ بومی باید `server.url` یا یک base URL مطلق تنظیم شود.

---

# ۱۱. نمودارهای معماری (Architecture Diagrams)

## A. معماری کلی سیستم

```mermaid
graph TD
    W[Website SPA - React 19 / Vite] --> API[Backend Express - dist/server.cjs]
    M[Mobile Angular? No - React + Capacitor پلن] --> API
    API --> AUTH[Admin Auth - HMAC token]
    API --> BIZ[Business Logic - repository.ts]
    API --> DB[(SQLite - data/tgex.sqlite)]
    BIZ --> ENG[Commission Engine - commissionEngine.ts]
    ENG --> DB
    BIZ --> CALLEX[External API - Callex]
    CALLEX --> DB
    API --> SEO[SEO / sitemap / robots / MCP card]
```

## B. جریان احراز هویت کاربر (وضعیت فعلی)

```mermaid
sequenceDiagram
    participant U as User (Browser/Mobile)
    participant FE as MockAuthService (Client)
    participant DS as docStore / localStorage
    participant DB as /api/db (Snapshot)
    participant CX as Callex Proxy

    U->>FE: login(email,password)
    FE->>DS: getStoredCredentials()
    DS-->>FE: credentials
    FE->>FE: validateUserCredentials()
    Note over FE: توکن صادر می‌شود: tgex_session_<rand> (بدون امضای سروری)
    FE->>DS: saveSession()
    FE->>CX: fetchUserSummary(email)
    CX-->>FE: deposits / copy profit
    FE->>DB: (snapshot) → حساب کاربر
    FE-->>U: AuthResult(success)
```

## C. جریان دادهٔ داشبورد

```mermaid
graph LR
    BOOT[databaseService hydrate] --> SNAP[GET /api/db/snapshot]
    SNAP --> REPO[repository.getSnapshot]
    REPO --> T1[(users)]
    REPO --> T2[(withdrawals)]
    REPO --> T3[(commission_levels)]
    REPO --> T4[(documents)]
    SNAP --> CACHE[Client in-memory cache]
    CACHE --> OVERVIEW[Overview tab]
    CACHE --> NETWORK[Network / 20 levels]
    CACHE --> EARN[Earnings / Ledger]
```

## D. جریان یکپارچه‌سازی API خارجی (Callex)

```mermaid
sequenceDiagram
    participant FE as Frontend (callexService)
    participant BE as Backend /api/exchange
    participant CX as Callex API
    participant DB as SQLite

    FE->>BE: POST /api/exchange/user-summary {email}
    BE->>CX: POST endpoint {FormData(email), x-token}
    CX-->>BE: {data:{total_deposits,total_copytrade_profit}}
    BE->>BE: computePeriodProfit + classifyPeriodBoundary
    BE->>DB: applyCallexSummary → UPDATE users + INSERT exchange_sync_log
    BE->>DB: recalculateAllNetworkEarnings(periodKey)
    BE-->>FE: {success, data{email,deposits,copy_profit,balance}}
```

## E. نمودار روابط دیتابیس (Entity Relationships)

```mermaid
erDiagram
    users ||--o{ withdrawals : "user_id"
    users ||--o{ commission_ledger : "beneficiary_id"
    users ||--o{ payouts : "user_id"
    users ||--o{ kyc_applications : "user_id"
    users ||--o{ support_tickets : "user_id"
    users ||--o{ auth_sessions : "user_id"
    users }o--|| users : "sponsor_id self-ref"
    users }o--|| users : "placement_parent_id self-ref"
    kyc_applications ||--o{ kyc_documents : "application_id"
    kyc_applications ||--o{ kyc_audit_logs : "application_id"
    support_tickets ||--o{ ticket_messages : "ticket_id"
    admin_users ||--o{ admin_sessions : "admin_id"
    users ||--o{ exchange_sync_log : "email"
```

> **توجه:** این روابط منطقی‌اند؛ در SQLite **کلید خارجی سختگیرانه (FOREIGN KEY) تعریف نشده است** — فقط ایندکس. (VERIFIED — `schema.sqlite.sql`)

---

# ۱۲. مشکلات و ریسک‌ها (Identified Problems and Risks)

## 🔴 CRITICAL — باید پیش از یکپارچه‌سازی موبایل حل شوند

### C1. نبود احراز هویت کاربر در بک‌اند
- **شواهد:** `authService.ts:1192` (`MockAuthService` فعال)؛ `ExchangeAuthService.apiBaseUrl='/api/auth'` به endpointهایی اشاره می‌کند که در `server.ts` وجود ندارند.
- **تأثیر:** اپ موبایل نمی‌تواند به‌صورت امن کاربر را وارد کند؛ هیچ مرجع قابل‌اعتماد سروری برای هویت وجود ندارد.

### C2. مسیر `/api/db/*` کاملاً بدون احراز هویت و باز است
- **شواهد:** `server.ts:317` → `app.use('/api/db', createDbRouter())` بدون هیچ middleware auth.
- **تأثیر:** هر کسی می‌تواند `GET /api/db/snapshot` بگیرد و **کل کاربران + مدارک + برداشت‌ها** را بخواند؛ همچنین `POST /api/db/recalculate` و `PUT /api/db/users` می‌توانند دادهٔ مالی را دستکاری کنند.

### C3. توکن نشست کاربر قابل‌جعل است
- **شواهد:** `authService.ts:486-491` توکن `tgex_session_<rand>` بدون امضای سروری، اعتبارسنجی یا انقضای سرور-محور.

## 🟠 HIGH — باید پیش از انتشار موبایل حل شوند

### H1. دو نسخهٔ موازی از منطق Callex (کلاینت + سرور)
- **شواهد:** `authService.ts:454-479` در برابر `repository.ts:746-837`.
- **تأثیر:** احتمال واگرایی محاسبات و ناسازگاری دادهٔ مالی.

### H2. نبود CORS
- **شواهد:** نبود `cors()`/هدرهای `Access-Control-Allow-*` (grep).
- **تأثیر:** اپ بومی Capacitor (origin `capacitor://` یا `http://localhost`) بدون CORS رد می‌شود.

### H3. secretهای پیش‌فرض هاردکد شده
- **شواهد:** `server.ts:483-485` و `api/admin/login.ts:13-19` (رمز ادمین + fallback secret ثابت).
- **تأثیر:** خطر دسترسی غیرمجاز در صورت عدم تنظیم env.

### H4. SQLite در حالت چند-پروسه‌ای Passenger
- **شواهد:** `deploy/apache-passenger.conf` → `PassengerMinInstances 2`; `sqliteDriver.ts:56` → `journal_mode=DELETE` (بدون WAL).
- **تأثیر:** ریسک `SQLITE_BUSY` و قفل نوشتن در همزمانی بالا.

### H5. نبود FK سختگیرانه در اسکیمای SQLite
- **شواهد:** جداول هیچ `FOREIGN KEY ... REFERENCES` ندارند (`schema.sqlite.sql`).
- **تأثیر:** ریسک یتیم‌شدن رکوردها و ناسازگاری ارجاعی.

## 🟡 MEDIUM — بهبود توصیه‌شده

### M1. الگوی «snapshot کامل» برای داشبورد
- **شواهد:** `router.ts:39-41`.
- **تأثیر:** بار شبکه/حافظه در موبایل نامناسب؛ نیاز به endpointهای سبک و صفحه‌بندی‌شده.

### M2. افشای کد OTP در پاسخ JSON (مسیر Express)
- **شواهد:** `server.ts:440`.
- **تأثیر:** در محیط غیر mock باید حذف شود.

### M3. نبود schema validation ورودی
- **شواهد:** اعتبارسنجی دستی؛ بدون zod/joi.
- **تأثیر:** ریسک ورودی‌های نامعتبر.

### M4. منطق کسب‌وکار در فرانت
- **شواهد:** `authService.ts:224-265`, `databaseService.ts:13-32`.
- **تأثیر:** دوباره‌کاری و ریسک واگرایی با موبایل.

### M5. نبود ایندکس روی `email` جست‌وجوهای hot
- **شواهد:** `getUserById` روی `id OR lower(email)` (`repository.ts:104-110`).
- **تأثیر:** کارایی در مقیاس بزرگ.

## 🟢 LOW — اختیاری

- **L1.** نبود تست برای لایهٔ احراز هویت کاربر (تنها تست‌ها: `commissionEngine.test.ts`, `repository.integration.test.ts`).
- **L2.** `console.log` شامل کد OTP در لاگ سرور (`server.ts:427-433`).
- **L3.** `data/tgex.sqlite` در ریشهٔ پروژه — باید از باندل استقرار حذف شود.

### یافته‌های دیگر که پرامپت خواسته بود
- **داده‌های هاردکد فرانت:** `src/data/mockData.ts` و `MOCK_USERS` در `authService.ts:127-222` (VERIFIED).
- **شناسه‌های ناسازگار کاربر:** دو فضای شناسه وجود دارد: `usr_xxxxxx` (کلاینت) و `DX-xxxxxx` (DB)؛ نگاشت در `buildUserFromDbEntity` (`authService.ts:233`) — ریسک اشتباه در نگاشت. (VERIFIED)
- **نبود مستندات API:** هیچ Swagger/OpenAPI وجود ندارد (VERIFIED).

---

# ۱۳. معماری فنی پیشنهادی (Recommended Technical Architecture)

پیشنهاد برای مرحلهٔ موبایل (بدون تغییر فعلی پروژه — این بخش صرفاً توصیه است):

1. **لایهٔ احراز هویت سرور-محور برای کاربران:** پیاده‌سازی `POST /api/auth/login`, `/register`, `/refresh`, `/logout` با توکن امضاشده (HMAC یا JWT) و استفادهٔ جدول `auth_sessions` که الان آماده ولی بی‌استفاده است. هش رمز با `hashPassword` موجود در `repository.ts:126` (scrypt) و ذخیره در `user_credentials`.
2. **محافظت از `/api/db/*`:** افزودن middleware احراز هویت + scoping کاربر (کاربر فقط دادهٔ خودش را ببیند). برای صفحات ادمین، توکن ادمین موجود کافی است.
3. **انتقال منطق Callex به سرور:** حذف فراخوانی `callexService` از `authService` و اکتفا به backend.
4. **CORS + base URL قابل تنظیم:** افزودن `cors` با allowlist و متغیر `APP_API_BASE` برای اپ Capacitor.
5. **endpointهای سبک موبایلی:** مثلاً `GET /api/me/summary`, `GET /api/me/network`, `GET /api/me/ledger?period=` به‌جای snapshot کامل.
6. **یک پروژهٔ Capacitor مشترک** با `webDir = dist`، به‌همراه pluginهای Secure Storage و Push.
7. **مهاجرت اختیاری به MySQL در production** برای رفع محدودیت همزمانی SQLite (کد اسکیمای MySQL از قبل موجود است).

---

# ۱۴. اطلاعات مفقود و پرسش‌ها (Missing Information and Questions)

موارد زیر در کد قابل اثبات نبودند و نیازمند پاسخ مالک پروژه‌اند: **(UNKNOWN)**

1. آیا دیتابیس production واقعاً SQLite است یا قرار است به MySQL مهاجرت کند؟
2. آیا مستندات رسمی API صرافی Callex در دسترس است؟ (فرمت خطاها، محدودیت نرخ درخواست، فیلدهای بیشتر)
3. سیاست رفرش توکن و چرخهٔ عمر نشست کاربر در production چیست؟
4. آیا از سرویس ایمیل واقعی (Gmail SMTP / Resend) در production استفاده می‌شود یا صرفاً mock؟
5. محدودیت‌های قانونی/داده‌ای برای انتشار اپ موبایل در ایران/بین‌الملل (KYC، GDPR) چیست؟
6. فرآیند فعلی احراز هویت (KYC) در UI چقدر پیاده‌سازی شده است؟ (جدول‌های DB آماده‌اند ولی مسیر UI کامل تأیید نشد)
7. آیا هاست production روی Passenger چند-نمونه اجرا می‌شود؟
8. آیا `ADMIN_SESSION_SECRET`, `EXCHANGE_API_KEY`, `OTP_SECRET` در محیط production تنظیم می‌شوند؟

---

# ۱۵. ارزیابی نهایی آمادگی توسعه (Final Development Readiness Assessment)

| حوزه | آمادگی | دلیل |
|---|---|---|
| موتور پورسانت و منطق مالی | 🟢 بالا | موتور خالص، تست‌شده، دقیق با BigInt (`commissionEngine.ts`) |
| لایهٔ داده و اسکیما | 🟡 متوسط | اسکیمای کامل و دو-موتوری، ولی FK و ایندکس hot کم؛ SQLite تک‌نقطه |
| API بک‌اند | 🟠 پایین-متوسط | endpointها موجود ولی برای موبایل نامناسب و `/api/db` ناامن |
| احراز هویت | 🔴 پایین | کلاینت-محور، بدون توکن سروری، بدون endpointlogin کاربر |
| آمادگی Capacitor | 🟠 پایین-متوسط | خروجی Vite مناسب است، ولی هیچ پکیج/کانفیگ Capacitor نیست و URLها نسبی‌اند |
| امنیت | 🔴 پایین | `/api/db` بی‌محافظ، secret پیش‌فرض، نبود CORS |

**حکم کلی:** **پلتفرم وب به‌خودی‌خود بالغ است اما برای اپلیکیشن موبایل آماده نیست.** پیش از شروع موبایل، سه مورد **CRITICAL** (احراز هویت سرور-محور کاربر، محافظت `/api/db/*`، انتقال منطق از کلاینت به سرور) باید حل شوند. خوشبختانه **قلب کسب‌وکار (موتور پورسانت) از قبل به‌درستی روی سرور متمرکز شده** و همین، بزرگ‌ترین نقطهٔ قوت برای مهاجرت است.

---

*پایان گزارش — ممیزی فقط‌خواندنی. هیچ فایلی از پروژهٔ TGEX در جریان این بررسی تغییر نکرد و هیچ سکرتی افشا نشد.*
