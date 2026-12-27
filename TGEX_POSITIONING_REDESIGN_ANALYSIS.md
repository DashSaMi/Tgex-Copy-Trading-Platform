# TGEX — تحلیل معماری فعلی برای بازطراحی Positioning و کمیسیون ۲۰ لایه

> **وضعیت:** سند تحلیل پیش از پیاده‌سازی (Deliverable 1) — هیچ کدی تغییر نکرده است.
> **مبنا:** کد فعلی مخزن + دیتابیس زنده `data/tgex.sqlite` (۲۹ کاربر) + اجرای تست‌ها (۹۱ تست پاس).
> **قرارداد برچسب‌ها:** `VERIFIED` = مستقیماً در کد/دیتا دیده شد · `INFERRED` = استنتاج از کد یا سند · `UNKNOWN` = نیازمند تأیید کارفرما.
> **تاریخ:** 2026-12-25

---

## 1. تحلیل معماری فعلی (Current Architecture Analysis)

### 1.1 نمای کلی — `VERIFIED`

| لایه | فناوری | فایل اصلی |
|---|---|---|
| فرانت‌اند | React 19 + Vite (SPA) | `src/` |
| سرور | Express 4 (`server.ts`، ۱۹۰۷ خط) | `server.ts` |
| دیتابیس | SQLite از طریق `node:sqlite` (Node ≥ 22.5) | `server/db/sqliteDriver.ts` |
| اسکیمای آینده | MySQL/MariaDB (آینه دستی) | `server/db/schema.mysql.sql` |
| موتور کمیسیون | TypeScript خالص (بدون DB/DOM) | `src/services/db/commissionEngine.ts` (۱۸۷۳ خط) |
| کش مرورگر | سرویس دیتای کلاینت | `src/services/db/databaseService.ts` (۲۸۵۳ خط) |

### 1.2 مدل اجرای دوگانه (مهم‌ترین ویژگی معماری فعلی) — `VERIFIED`

```
                    ┌────────────────────────────────────────────┐
                    │   commissionEngine.ts  (pure, shared)      │
                    └───────────────┬────────────────────────────┘
                                    │ import
              ┌─────────────────────┴──────────────────────┐
              ▼                                            ▼
   server/db/repository.ts                     src/services/db/databaseService.ts
   (Node / SQLite)                             (Browser cache + localStorage mirror)
              │                                            │
   /api/db/*  ◄──────────── GET /snapshot ─────────────────┤ hydrate
              ◄──────────── PUT /users (کل آرایه کاربران) ──┤ saveUsers() بعد از هر تغییر
              ◄──────────── POST /recalculate ─────────────┤ syncServerRecalculate()
```

- موتور کمیسیون **یک بار** نوشته شده و هم سرور و هم مرورگر آن را اجرا می‌کنند.
- مرورگر کل snapshot را می‌گیرد، کمیسیون را **در کلاینت** حساب می‌کند و سپس **کل آرایه کاربران** را با `PUT /api/db/users` به سرور push می‌کند (`databaseService.ts:1473-1483` → `dbClient.pushUsers`).
- سرور در `/api/db/*` **هیچ middleware احراز هویتی ندارد** (`server.ts:356`؛ `router.ts`). فقط مسیرهای admin جداگانه (`rank-approvals`، `education`، `seo`، `blog`، `devops`) توکن Bearer را بررسی می‌کنند (`server.ts:930-950, 1451+`).
- **نتیجه:** امروز هیچ مرز اعتماد سروری بین «کاربر» و «داده شبکه» وجود ندارد؛ هر کلاینتی می‌تواند `sponsor_id`، `placement_parent_id`، `profit_usdt` یا `total_earnings_usdt` هر کاربری را بازنویسی کند. این نکته مستقیماً الزامات §۸ سند کارفرما (اعتبارسنجی سمت سرور، Audit، Idempotency) را مسدود می‌کند.

### 1.3 مسیر ثبت‌نام فعلی — `VERIFIED`

- ثبت‌نام کاملاً **سمت کلاینت** است: `MockAuthService.register()` در `src/services/authService.ts:510-683`.
  1. `databaseService.resolveSponsorAndPlacement(referralCode, placementCode)` (`databaseService.ts:1721-1789`) اسپانسر و والد جایگاه را تعیین می‌کند.
  2. `getLayerFromSponsor(sponsorUser)` (`databaseService.ts:494-518`) لایه را `sponsorNumber + 1` می‌گذارد و همان را در `level`, `levelLetter`, `globalPosition` می‌نویسد.
  3. کاربر با `accountStatus: 'active'` ساخته می‌شود (`authService.ts:614`, `787`) و بلافاصله وارد محاسبات کمیسیون می‌شود.
- سرور فقط OTP را در حافظه بررسی می‌کند (`server.ts:490-516`) و کاربر نمی‌سازد؛ ثبت‌نام سروری وجود ندارد.
- `verifyEmail()` هم در صورت نبود کاربر، او را با همان منطق کلاینتی auto-provision می‌کند (`authService.ts:725-806`).

### 1.4 داده زنده — `VERIFIED`

| مورد | مقدار |
|---|---|
| تعداد کاربران | ۲۹ |
| `placement_parent_id = sponsor_id` | ۲۷ از ۲۹ |
| استثناها | `DX-482917` (Apex: sponsor=`TGEX-ROOT`, placement=`TGEX-ROOT-01`) و `DX-239296` (sponsor=`DX-837964` ولی placement=`DX-482917`) |
| `level_number` | ۰ تا ۲۰ (توزیع متوالی: ۱ کاربر L0، ۵ کاربر L1، ۴ کاربر L2، … ۱ کاربر در هر لایه تا L20) |
| `global_position` | آینه `level_letter` (A…T)؛ فقط ۱ کاربر غیر-Apex مقدار NULL دارد |
| `commission_ledger` | **۰ ردیف** |
| `ranks.badge_color` | برای هر ۹ رنک **NULL** است |
| `platform_settings` | فقط ۵ کلید درصدی/سقف اسلات (`MAX_DIRECT_PLACEMENT_SLOTS=20`) |

---

## 2. مدل داده فعلی Sponsor و Placement

### 2.1 ستون‌های مرتبط در جدول `users` — `VERIFIED`

`sponsor_id`, `sponsor_name`, `placement_parent_id`, `placement_name`, `placement_side` (`left|center|right`), `level`, `level_letter`, `level_number` (MySQL: `TINYINT`), `global_position` (`TEXT` / `VARCHAR(8)`), `account_status`.

**چیزهایی که وجود ندارند:** `placement_status` (Pending)، `placement_depth`، `placement_offset`، `placed_by/at`، جدول `placement_history`، جدول `positioning_rules`، جدول closure، قید یکتایی روی `commission_ledger`.

### 2.2 معنای واقعی `placement_parent_id` امروز — `VERIFIED`

| مصرف‌کننده | فایل/تابع | آیا Placement است؟ |
|---|---|---|
| کمیسیون ماتریس ۱۴٪ (۲۰ لایه) | `commissionEngine.ts:1157-1176` و `1558-1586` — از `getDirectReferrals` (زنجیره **sponsor**) | ❌ **خیر** — مبتنی بر Sponsor |
| کمیسیون مستقیم ۳٪ | `commissionEngine.ts:1454` — `getDirectReferrals` | ❌ خیر — Sponsor |
| صلاحیت رنک (legs / AUM) | `countQualifyingLegs` (۶۷۱) و `computeLegVolumes` (۷۰۴) و `evaluateAllDynamicRanks` (۸۵۰) | ✅ بله — Placement |
| درخت شبکه UI | `buildNetworkTree` (`databaseService.ts:1951`) | ✅ بله |
| اندازه subtree | `getSubtreeUsers` (`databaseService.ts:1815`) | ✅ بله |
| جدول درآمد شاخه‌ها (ادمین) | `buildNetworkEarningsRows` (`databaseService.ts:1278`) | ✅ بله |
| Spillover (ماده ۹) | `resolvePlacementParent` (`commissionEngine.ts:595-614`) | ✅ بله |

> **نکته کلیدی:** در معماری فعلی، Placement فقط «ساختار تیمی/رنک» است و **مسیر پول (ماتریس ۲۰ لایه) از زنجیره Sponsor می‌آید**. سند کارفرما دقیقاً همین را برعکس می‌کند: «جایگاه جهانی از مسیر Placement مشتق می‌شود، نه ترتیب دعوت». این بزرگ‌ترین نقطه اصطکاک بازطراحی است.

### 2.3 نحوه تخصیص فعلی — `VERIFIED`

- ثبت‌نام: اگر `placementCode` معتبر باشد → همان کاربر؛ وگرنه `resolvePlacementParent(users, sponsor.id)` (BFS؛ هر گره حداکثر ۲۰ فرزند مستقیم Placement، از فرزند ۲۱ به بعد Spillover)؛ وگرنه خود اسپانسر.
- محافظ چرخه: `wouldCreateParentCycle()` در `repository.ts:283-303` برای هر دو فیلد.
- **عدم تقارن مهم:** `sponsor_id` قفل تغییرپذیری دارد (`repository.ts:319-333`) ولی `placement_parent_id` **ندارد** (`repository.ts:338` و `416`): هر `upsertUser` می‌تواند آن را بازنویسی کند. چون هر تغییر کلاینت کل آرایه را push می‌کند، هر کاربر می‌تواند جایگاه هر کاربر دیگری را در دیتابیس بازنویسی کند.
- `global_position` در `upsertUser` به‌صورت `user.globalPosition ?? existing ?? letter` نوشته می‌شود (`repository.ts:317`) — یعنی یک فیلد نمایشیِ مستقل که **هیچ‌جا در محاسبات کمیسیون استفاده نمی‌شود**.
- تبدیل حرفی Excel-style **از قبل وجود دارد**: `globalPositionLetterFromNumber` / `globalPositionNumberFromLetter` در `databaseService.ts:372-391` (1→A، 27→AA) و تست‌های 1003+ آن را پوشش می‌دهند.

---

## 3. جریان فعلی موتور کمیسیون (Commission Engine Flow)

### 3.1 ساختار نرخ‌ها — `VERIFIED`

- مجموع کارمزد بازاریابی: **۲۰٪** = مستقیم ۳٪ + ماتریس ۱۴٪ (۲۰ لایه: 3.0, 2.0, 1.6, 1.2, 0.9, 0.8, 0.7, 0.6, 0.5, 0.45, 0.4, 0.35, 0.3, 0.25, 0.25, 0.2, 0.2, 0.15, 0.1, 0.05) + استخر رهبری ۳٪.
- جدول نرخ در جدول `commission_levels` (۲۰ ردیف) و آینه `LEVEL_COMMISSION_RATES` (`databaseService.ts:290-311`).
- `MAX_LEVELS = 20`، `MIN_ACTIVE_CAPITAL_USDT = 50`، `MAX_DIRECT_PLACEMENT_SLOTS = 20`.
- Apex (`DX-482917`) از همه پرداخت‌ها حذف است (`isApexHeadRef`).

### 3.2 الگوریتم `computeSystemCommissions` — `VERIFIED`

1. **پیکربندی:** `buildAuthoritativeEngineConfig` (`commissionEngine.ts:1055`):
   - واجد شرایط بودن: `accountStatus === 'active' && effectiveCapitalUsdt >= 50` (بدون KYC).
   - رنک پویا: `evaluateAllDynamicRanks` (۸۵۰-۱۰۲۶) — رنک بر اساس legs روی درخت Placement، AUM، تمرکز، و تأیید مدیریتی تعیین می‌شود؛ `unlockedSpan` = ۳/۵/۱۰/۱۵/۲۰ برای Starter/Stager/Trainer/Advisor/Guide+؛ امتیاز استخر = ۰/۱۰/۲۰/۳۰/۴۰.
2. **مستقیم ۳٪:** برای هر اسپانسر واجد شرایط، از هر زیرمجموعه مستقیم (sponsor_id) واجد شرایط با سود مثبت.
3. **ماتریس ۱۴٪:** برای هر منبع سود مثبت و واجد شرایط، **زنجیره اسپانسر** به بالا پیموده می‌شود؛ اجداد غیرواجد شرایط **فشرده (compress)** می‌شوند؛ عمق فشرده `d = 1..20`؛ نرخ = `levels[d].rate`؛ ذی‌نفع طبیعی = `d`-امین جد واجد شرایط. اگر `unlockedSpan` ذی‌نفع `< d` باشد، مبلغ به جد بعدی که باز است **Roll-up** می‌شود؛ اگر نبود → «unallocated».
4. **استخر رهبری ۳٪:** بین رنک‌های واجد شرایط به نسبت امتیاز تقسیم می‌شود.
5. **سقف ۲۰٪:** بررسی و اعمال ضریب دفاعی.
6. **ریاضیات:** BigInt با مقیاس micro-USDT (۶ رقم اعشار)، گرد کردن یک‌بار در هر سبد `(recipient, level, own|rollup)` + largest-remainder.

### 3.3 ذخیره‌سازی و Idempotency — `VERIFIED`

- `recalculateAllNetworkEarnings(periodKey)` (`repository.ts:693-740`):
  - در یک تراکنش: `DELETE FROM commission_ledger WHERE period_key = ? AND origin = 'engine'` سپس درج ردیف‌های `level_commission` / `direct_referral` / `leadership_pool` با `origin='engine'`.
  - `users.total_earnings_usdt = users.current_month_earnings_usdt = totalCommissionUsdt` (یعنی این ستون‌ها **جمع دوره جاری‌اند، نه تجمعی**).
  - `commission_ledger` هیچ قید یکتایی یا `idempotency_key` ندارد؛ Idempotency فقط با «حذف و درج مجدد دوره» تأمین می‌شود.
- محرک‌ها: `applyCallexSummary` → recalculate، `seedTestAccountBalance`، `resolveCallexPendingReview`، `POST /api/db/recalculate`، و `databaseService.recalculateAllNetworkEarnings()` در مرورگر.
- `db.transaction` در `sqliteDriver.ts:62-72` با `BEGIN`/`COMMIT`/`ROLLBACK` ساده است (بدون `BEGIN IMMEDIATE` و بدون retry برای قفل نوشتن).

### 3.4 معنی «لایه» در موتور امروز — `VERIFIED`

«لایه» = **عمق فشرده در زنجیره اسپانسر** (پس از حذف اعضای غیرواجد شرایط)، نه عمق ساختاری Placement و نه `level_number` ذخیره‌شده. یعنی سه مفهوم متفاوت «لایه» هم‌زمان در سیستم وجود دارد:
1. `users.level_number` / `global_position` — مقدار seed، ترتیبی، بدون رابطه با درخت واقعی.
2. عمق Placement (در `buildNetworkTree` و `buildNetworkEarningsRows`).
3. عمق فشرده اسپانسر (در موتور کمیسیون).

سند جدید یک چهارمی اضافه می‌کند: Global depth مشتق از مسیر Placement. **باید تکلیف این چهار مفهوم روشن شود.**

---

## 4. فایل‌ها و توابع دقیقاً متأثر

### 4.1 سرور / دیتابیس

| فایل | بخش | تغییر لازم |
|---|---|---|
| `server/db/schema.sqlite.sql` / `schema.mysql.sql` | `users` | افزودن `placement_status`, `placement_offset`, `placement_depth`, `placed_by`, `placed_at`؛ جداول جدید (بخش ۵). **توجه:** `level_number TINYINT` در MySQL برای عمق جهانی کافی نیست (حداکثر ۱۲۷) — ستون عمق باید `INT` باشد. |
| `server/db/database.ts` | `migrateSchema()` (۵۶-۹۰)، `seedSettings`، `seedUsers` | افزودن ستون‌ها به‌صورت idempotent؛ seed قواعد جایگاه‌گذاری. `migrateSchema` فقط SQLite است (PRAGMA) — برای MySQL runner وجود ندارد. |
| `server/db/types.ts` | `DbUser`, `AccountStatus` | فیلدهای جدید + نوع `PlacementStatus`. |
| `server/db/repository.ts` | `rowToUser` (۳۹), `upsertUser` (۳۰۵-۴۳۶), `bulkUpsertUsers` (۴۳۸) | **قفل کردن** `placement_parent_id/offset/depth/status` در برابر upsert عمومی؛ ثبت تاریخچه؛ جلوگیری از بازنویسی Placements توسط push کلاینت. |
| `server/db/repository.ts` | توابع جدید | `assignPlacement(actor, target, position, requestId)`، `listPendingPlacements(sponsorId)`، `getPositioningRules()` / `setPositioningRule()`، `getPlacementHistory(userId)`، `getPlacementDepth(userId)`، `resolvePositionLabel(level)`. |
| `server/db/repository.ts` | `recalculateAllNetworkEarnings` (۶۹۳) | فیلتر `placement_status='ACTIVE'`؛ ردیف‌های لجر بر اساس عمق Placement؛ کلید idempotency. |
| `server/db/router.ts` | همه مسیرها | افزودن middleware احراز هویت (توکن کاربر + نقش ادمین)؛ اندپوینت‌های جدید placement؛ محدود کردن `PUT /users` به فیلدهای مجاز. |
| `server.ts` | ثبت مسیرها | اندپوینت ثبت‌نام سروری (یا حداقل `POST /api/db/register` معتبرساز) + اتصال احراز هویت کاربر. |

### 4.2 موتور مشترک

| فایل / تابع | خطوط | تأثیر |
|---|---|---|
| `commissionEngine.ts` → `getDirectReferrals` | ۵۲۲ | بدون تغییر (کمیسیون مستقیم روی اسپانسر می‌ماند) |
| `getPlacementChildren` / `collectPlacementSubtree` | ۵۶۷ / ۵۷۳ | باید offset-aware شود |
| `resolvePlacementParent` (Spillover) | ۵۹۵ | یا حذف یا تبدیل به «پیشنهاد پیش‌فرض» چون جایگاه‌گذاری دستی جای آن را می‌گیرد |
| `evaluateAllDynamicRanks` | ۸۵۰-۱۰۲۶ | باید کاربران PENDING را از legs و AUM حذف کند |
| `computeUserNetwork` | ۱۱۲۶-۱۲۵۴ | **بازنویسی:** پیمایش از زنجیره اسپانسر به مسیر Placement؛ تعریف «سطح محلی»؛ تصمیم درباره compression |
| `computeSystemCommissions` | ۱۳۶۸-۱۸۷۳ | **بازنویسی بخش ماتریس:** جد اهداکننده بر اساس مسیر Placement، پنجره مستقل ۲۰ لایه برای هر ذی‌نفع، حذف/بازتعریف roll-up |
| `EngineUser` | ۲۲۴ | افزودن `placementOffset`, `placementDepth`, `placementStatus` |
| `commissionEngine.test.ts` | تست‌های ۲۴۴ و ۶۸۳ | این دو تست صریحاً «Placement روی عمق ماتریس اثر ندارد» را تأیید می‌کنند — با تغییر قواعد باید بازنویسی شوند |

### 4.3 کلاینت

| فایل / تابع | خطوط | تأثیر |
|---|---|---|
| `authService.ts` → `register` / `verifyEmail` | ۵۱۰ / ۶۸۵ | حذف محاسبه محلی لایه؛ کاربر با `PENDING_PLACEMENT` ساخته شود؛ `getLayerFromSponsor` دیگر در ثبت‌نام استفاده نشود |
| `authService.ts` → `determinePlacementLevel` | ۲۷۹-۳۴۷ | کد legacy مبتنی بر رشته؛ کاندید حذف |
| `databaseService.ts` → `resolveSponsorAndPlacement` | ۱۷۲۱ | فقط اسپانسر را برمی‌گرداند؛ Placement از سرور |
| `getLayerFromSponsor` / `resolveGlobalPositionNumber` | ۴۹۴ / ۳۹۹ | تبدیل به توابع نمایشی روی عمق واقعی |
| `globalPositionLetterFromNumber` | ۳۷۲ | همان فرمول موردنیاز سند است (1→A, 27→AA) — قابل استفاده مجدد |
| `buildNetworkTree` | 1951-2040 | `levelNumber` محلی از offset واقعی؛ نمایش Global Position واقعی |
| `getUserRelationalData` | ۲۱۰۱ | افزودن وضعیت Pending و پیام مربوطه |
| `recalculateAllNetworkEarnings` | ۲۵۵۰ | هم‌راستا با موتور |
| `buildNetworkEarningsRows` | ۱۲۷۸ | عمق/مسیر بر اساس offset |
| `dbClient.ts` | کل فایل | متدهای placement + احراز هویت |

### 4.4 رابط کاربری

| کامپوننت | کار |
|---|---|
| `src/components/dashboard/UserDashboard.tsx` | بنر «جایگاه کمیسیون‌دهی شما توسط فرد بالادستی در حال تعیین است…» + بخش جدید **Pending Referrals** برای اسپانسر |
| `src/components/network/UserNetworkPage.tsx` | نمایش Local Level و Global Position به‌صورت مستقل |
| `src/components/levels/TwentyLevelsPage.tsx` | لایه‌های محلی ۱..۲۰ + برچسب جهانی |
| `src/components/auth/RegisterPage.tsx` | پیام پس از ثبت‌نام: در انتظار تعیین جایگاه |
| `src/components/admin/AdminNetworkPage.tsx` / `AdminUsersPage.tsx` | نمایش/مدیریت جایگاه، تاریخچه، Pending |
| `src/components/admin/AdminSettingsPage.tsx` (یا صفحه جدید) | CRUD قواعد `PositioningRule` |
| `src/types.ts` | `User`, `DbUserEntity`, `NetworkTreeNode` — افزودن فیلدهای جدید |

---

## 5. تغییرات پیشنهادی دیتابیس

### 5.1 نکته بنیادی مدل داده: یال وزن‌دار — `INFERRED` (نیازمند تأیید، سؤال Q8)

در مثال سند، A کاربر B را در «سطح جهانی ۱۵» قرار می‌دهد بدون اینکه از ۱۴ نفر میانی نام برده شود؛ سپس B کاربر C را در سطح محلی ۱ می‌گذارد و C می‌شود ۱۶ = ۱۵+۱. در درخت با یال‌های واحد (هر یال = ۱ سطح)، این حالت **فقط وقتی ممکن است که ۱۴ نفر میانی از قبل وجود داشته باشند**. اگر قرار است A بتواند B را «مستقیماً در لایه ۱۵» بنشاند بدون وجود افراد میانی، مدل باید **یال وزن‌دار** باشد:

```
users.placement_parent_id = A
users.placement_offset    = 15      -- فاصله این گره از والد جایگاهی‌اش
global_depth(u)           = global_depth(parent) + placement_offset(u)
local_level(desc, anc)    = global_depth(desc) - global_depth(anc)
```

این مدل هر دو مثال سند (۱۵، ۲۱=۱۵+۶، ۱۶=۱۵+۱) را بدون نیاز به گره‌های میانی پشتیبانی می‌کند. اگر کارفرما در عوض «درخت واحد با گره‌های میانی واقعی» بخواهد، `placement_offset` همیشه ۱ است و سؤال Q8 منتفی می‌شود. **این تصمیم قبل از هر DDL باید قطعی شود.**

### 5.2 ستون‌های جدید `users`

```sql
ALTER TABLE users ADD COLUMN placement_status TEXT NOT NULL DEFAULT 'ACTIVE';   -- 'PENDING_PLACEMENT' | 'ACTIVE'
ALTER TABLE users ADD COLUMN placement_offset INTEGER NOT NULL DEFAULT 1;      -- فاصله از والد جایگاهی (اگر مدل وزن‌دار تأیید شود)
ALTER TABLE users ADD COLUMN placement_depth  INTEGER;                         -- عمق جهانی مطلق از ریشه (canonical عددی)
ALTER TABLE users ADD COLUMN placed_by        TEXT;
ALTER TABLE users ADD COLUMN placed_at        TEXT;
CREATE INDEX IF NOT EXISTS idx_placement_status ON users (placement_status, sponsor_id);
CREATE INDEX IF NOT EXISTS idx_placement_depth  ON users (placement_depth);
```

- `placement_depth` عددی و canonical است؛ برچسب حرفی (`A`, `AA`, …) فقط در نمایش تولید می‌شود.
- `placement_status` عمداً از `account_status` جدا است، چون `account_status='active'` امروز گیت اصلی واجد شرایط بودن است و ثبت‌نام فعلی آن را `active` می‌گذارد.

### 5.3 جدول تاریخچه تغییرناپذیر (Audit)

```sql
CREATE TABLE IF NOT EXISTS placement_history (
  id                 TEXT PRIMARY KEY,
  user_id            TEXT NOT NULL,
  action             TEXT NOT NULL,          -- 'INITIAL_PLACEMENT' | 'REPLACEMENT' | 'ADMIN_OVERRIDE' | 'REJECTED_ATTEMPT'
  sponsor_id         TEXT,
  previous_parent_id TEXT,
  new_parent_id      TEXT,
  previous_depth     INTEGER,
  new_depth          INTEGER,
  placement_offset   INTEGER,
  local_level        INTEGER,                -- سطح نسبت به actor
  actor_id           TEXT NOT NULL,
  actor_role         TEXT NOT NULL,          -- 'sponsor' | 'admin'
  reason             TEXT,
  request_id         TEXT UNIQUE,            -- idempotency
  created_at         TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ph_user ON placement_history (user_id, created_at);
```

قاعده: فقط `INSERT`؛ هیچ `UPDATE`/`DELETE` در کد اپلیکیشن.

### 5.4 جدول قواعد جایگاه‌گذاری

```sql
CREATE TABLE IF NOT EXISTS positioning_rules (
  id                    TEXT PRIMARY KEY,
  rank_id               TEXT,                -- e.g. 'rank_starter' (nullable اگر مبتنی بر رنگ باشد)
  color_key             TEXT,                -- nullable؛ امروز ranks.badge_color برای همه NULL است
  max_placement_depth   INTEGER NOT NULL,    -- حداکثر سطح محلی که این کاربر می‌تواند برای دعوت‌شده انتخاب کند
  max_global_depth      INTEGER,             -- سقف اختیاری عمق جهانی
  max_direct_placements INTEGER,             -- ظرفیت اختیاری هر لایه
  is_active             INTEGER NOT NULL DEFAULT 1,
  updated_by            TEXT,
  updated_at            TEXT NOT NULL DEFAULT (datetime('now'))
);
```

هیچ عددی hardcode نمی‌شود؛ مقادیر نمونه (۳/۶/۱۵) فقط به‌عنوان داده seed قابل ویرایش توسط ادمین وارد می‌شوند.

### 5.5 جدول Closure برای پرس‌وجوی سریع اجداد/اعماق

```sql
CREATE TABLE IF NOT EXISTS placement_closure (
  ancestor_id   TEXT NOT NULL,
  descendant_id TEXT NOT NULL,
  depth         INTEGER NOT NULL,   -- فاصله وزن‌دار (مجموع offset ها)
  PRIMARY KEY (ancestor_id, descendant_id)
);
CREATE INDEX IF NOT EXISTS idx_pc_desc ON placement_closure (descendant_id);
```

در ۲۹ کاربر فعلی درخت کوچک است و پیمایش در حافظه کافی است، اما برای «هر کاربر پنجره مستقل ۲۰ لایه» و گزارش‌های ادمین، closure یک `JOIN` ساده می‌دهد: ذی‌نفعان یک منبع = `SELECT ancestor_id, depth FROM placement_closure WHERE descendant_id = ? AND depth BETWEEN 1 AND 20`.

### 5.6 Idempotency لجر

```sql
CREATE UNIQUE INDEX IF NOT EXISTS uq_ledger_engine
  ON commission_ledger (period_key, beneficiary_id, source_user_id, source_type, COALESCE(level_number, 0))
  WHERE origin = 'engine';
```
(در MySQL: ستون `level_number NOT NULL DEFAULT 0` + unique index معمولی، چون partial index ندارد.)

### 5.7 Backfill داده موجود — `VERIFIED` (۲۹ ردیف)

- همه کاربران موجود → `placement_status='ACTIVE'`, `placement_offset=1`, `placement_depth = عمق واقعی از ریشه Placement`.
- `DX-239296` (sponsor ≠ placement) تنها موردی است که عمق Placement او با `level_number` ذخیره‌شده فرق خواهد کرد؛ باید قبل از migration با کارفرما بررسی شود.
- `level_number`/`level_letter`/`global_position` فعلی مقادیر seed ترتیبی هستند؛ پس از مهاجرت باید از `placement_depth` بازتولید شوند (یا صرفاً به‌عنوان فیلد نمایشی legacy نگه داشته شوند).

---

## 6. جریان پیشنهادی جایگاه‌گذاری (Placement Workflow)

```
1) ثبت‌نام با کد دعوت (سمت سرور)
   ├─ اعتبارسنجی کد معرف → sponsor_id (رابطه اسپانسر دائمی و تغییرناپذیر)
   ├─ INSERT users: placement_status='PENDING_PLACEMENT',
   │                placement_parent_id=NULL, placement_offset=NULL, placement_depth=NULL
   └─ پاسخ: وضعیت PENDING → داشبورد B پیام فارسی مشخص‌شده را نشان می‌دهد

2) داشبورد A (اسپانسر)
   └─ GET /api/db/placement/pending  → لیست کاربرانی که sponsor_id=A و placement_status='PENDING_PLACEMENT'

3) A جایگاه را انتخاب می‌کند
   └─ POST /api/db/placement/assign { targetUserId, mode:'under_self'|'under_node', parentId?, level, requestId }

4) سرور — در یک تراکنش اتمیک:
   ├─ احراز هویت: actor = کاربر لاگین‌شده؛ باید sponsor(target) باشد یا ادمین مجاز
   ├─ Idempotency: requestId تکراری → همان نتیجه قبلی؛ UPDATE ... WHERE placement_status='PENDING_PLACEMENT' و بررسی changes=1
   ├─ قواعد: رنک/رنگ actor → positioning_rules → level ≤ max_placement_depth، max_global_depth، ظرفیت
   ├─ ساختار: والد موجود و ACTIVE باشد؛ عدم چرخه؛ عمق جدید = depth(parent) + offset
   ├─ ثبت: users (parent, offset, depth, status='ACTIVE', placed_by/at)
   │        + placement_closure (برای هر جد والد + خودش)
   │        + placement_history (action='INITIAL_PLACEMENT')
   │        + admin_audit_logs
   └─ COMMIT → سپس recalculate (یا علامت‌گذاری dirty برای job بعدی)

5) جایگاه‌گذاری مجدد (فقط اگر کارفرما تأیید کند)
   └─ فقط برگ‌ها (بدون زیرمجموعه)؛ رکورد جدید در history؛
      لجر دوره‌های گذشته بازنویسی نمی‌شود؛ فقط دوره جاری/آینده.
```

**قاعده طلایی:** تا وقتی `placement_status <> 'ACTIVE'`، کاربر نباید در هیچ محاسبه کمیسیون (به‌عنوان منبع یا ذی‌نفع) و نه در legs/AUM رنک وارد شود. این باید در **دو لایه** اعمال شود: فیلتر در `computeSystemCommissions`/`evaluateAllDynamicRanks` و گیت در `recalculateAllNetworkEarnings`.

---

## 7. الگوریتم پیشنهادی محاسبه کمیسیون

### 7.1 تعریف‌ها

- `depth(u)` = عمق جهانی مطلق از ریشه (مجموع offset ها).
- `localLevel(S, U)` = `depth(S) − depth(U)` برای هر جد U در مسیر Placement.
- **پنجره کمیسیون هر ذی‌نفع U** = `{ S | 1 ≤ localLevel(S, U) ≤ 20 }` — کاملاً مستقل برای هر U.
- `globalLabel(n)` = تبدیل Excel-style (۱→A، ۲۷→AA) — فقط نمایش.

### 7.2 شبه‌کد

```
for each source S where placement_status='ACTIVE' and eligible(S) and profit(S) > 0:
    p = profit(S)

    # 1) مستقیم ۳٪ — بدون تغییر، روی رابطه اسپانسر
    if eligible(sponsor(S)): pay sponsor(S) 3% of p

    # 2) ماتریس ۱۴٪ — روی مسیر Placement
    for each ancestor U of S in placement_closure where 1 <= depth <= 20:
        L = depth(S, U)                     # سطح محلی S نسبت به U
        if not eligible(U): continue        # ذی‌نفع باید active + ≥۵۰ USDT باشد
        if L > unlockedSpan(U): continue    # پنجره بازشده بر اساس رنک U (تصمیم Q11)
        rate = levels[L].rate
        pay U = p * rate                    # تجمیع در سبد (U, L) و گرد کردن یک‌باره

    # 3) استخر رهبری ۳٪ — بدون تغییر ساختاری، فقط کاربران ACTIVE/placed
    # 4) سقف ۲۰٪ — بدون تغییر
```

### 7.3 تفاوت‌های کلیدی با موتور فعلی (باید با کارفرما تأیید شود)

| موضوع | امروز | پیشنهاد جدید | وضعیت |
|---|---|---|---|
| مسیر پیمایش ماتریس | زنجیره Sponsor | مسیر Placement | طبق سند |
| تعریف لایه | عمق فشرده (حذف غیرفعال‌ها) | عمق ساختاری Placement (`15+6=21`) | `INFERRED` — سؤال Q10 |
| Roll-up وقتی رنک ذی‌نفع باز نیست | به جد بعدی منتقل می‌شود | پیشنهاد: پرداخت نمی‌شود (پنجره مستقل) | `UNKNOWN` — سؤال Q11 |
| کاربر Pending | وجود ندارد؛ ثبت‌نام `active` است | حذف کامل از محاسبات | طبق سند |
| «لایه» ذخیره‌شده | `level_number` ترتیبی | `placement_depth` محاسبه‌شده | طبق سند |
| برچسب > ۲۰ | وجود ندارد (A..T) | Excel-style نامحدود (A..Z, AA…) | طبق سند — تابعش هست |
| کمیسیون مستقیم | Sponsor | Sponsor (بدون تغییر) | `INFERRED` — سؤال Q16 |
| دقت و Idempotency | BigInt + delete/insert دوره | حفظ + unique key | طبق سند |

### 7.4 کارایی

با `placement_closure`، محاسبه برای هر منبع یک پرس‌وجوی `depth BETWEEN 1 AND 20` است؛ کل بازمحاسبه O(N·20) می‌شود و برای اندازه فعلی (و حتی هزاران کاربر) کافی است. نیازی به موتور incremental رویدادمحور در فاز اول نیست.

---

## 8. ریسک‌های Migration و سازگاری عقب‌رو

1. **امنیت/یکپارچگی (بحرانی — `VERIFIED`):** `PUT /api/db/users` بدون احراز هویت، کل آرایه کاربران را upsert می‌کند و `placement_parent_id` قفل تغییرپذیری ندارد. تا وقتی این مسیر بسته نشود، «جایگاه‌گذاری فقط از طریق Backend» و «Audit» قابل تضمین نیست. این پیش‌نیاز است، نه بخشی از بازطراحی.
2. **دو محاسبه‌گر (کلاینت + سرور):** `databaseService.recalculateAllNetworkEarnings()` در مرورگر هم موتور را اجرا و `total_earnings_usdt` را در کش می‌نویسد. پس از تغییر موتور، نسخه‌های قدیمی کش‌شده در مرورگر کاربران ممکن است مقادیر قدیمی push کنند. نیاز به نسخه‌بندی snapshot/engine یا حذف محاسبه کلاینتی.
3. **تغییر معنای پول:** با انتقال ماتریس از زنجیره Sponsor به مسیر Placement، هر کاربری که `placement ≠ sponsor` دارد (فعلاً ۱ کاربر واقعی + هر Spillover آینده) مبلغ متفاوتی می‌گیرد. لجر فعلی خالی است (۰ ردیف) پس ریسک داده تاریخی کم است، ولی محاسبه دوره جاری تغییر می‌کند.
4. **تست‌های قدیمی:** تست ۲۴۴ («sponsor vs spillover placement do not affect matrix depth») و ۶۸۳ («direct commission follows the real sponsor, not the placement parent») قاعده قدیمی را قفل کرده‌اند. تست ۶۸۳ باید بماند (کمیسیون مستقیم)، تست ۲۴۴ باید آگاهانه بازنویسی شود. ۹۱ تست فعلی همگی پاس‌اند.
5. **`TINYINT` در MySQL:** `level_number TINYINT` برای عمق جهانی نامحدود کافی نیست؛ ستون جدید باید `INT` باشد و `schema.mysql.sql` هم به‌روز شود. `migrateSchema()` فقط SQLite را پوشش می‌دهد؛ MySQL مسیر مهاجرت ندارد.
6. **`global_position VARCHAR(8)`:** برچسب حرفی برای عمق‌های خیلی بزرگ در ۸ کاراکتر جا نمی‌شود (تا ~۲×۱۰^۱۱ کافی است، عملاً بی‌خطر) — ولی عدد canonical باید جدا ذخیره شود.
7. **رنگ (Color):** `ranks.badge_color` برای هر ۹ رنک NULL است؛ مفهوم «رنگ» در داده وجود ندارد. قواعد مبتنی بر رنگ تا تعریف نگاشت رنگ توسط کارفرما قابل اجرا نیست.
8. **حالت Pending و `account_status`:** ثبت‌نام فعلی `accountStatus='active'` می‌گذارد و موتور فقط همین را چک می‌کند. اگر فقط به `placement_status` تکیه شود، هر مسیر قدیمی که کاربر می‌سازد (مثل `adminService.registerNewUser` یا `verifyEmail`) باید هم‌زمان به‌روز شود وگرنه کاربر PENDING وارد محاسبات می‌شود.
9. **بازنویسی لجر دوره جاری:** `recalculateAllNetworkEarnings` ردیف‌های `origin='engine'` دوره جاری را حذف و بازدرج می‌کند. اگر جایگاه کاربری در میانه دوره عوض شود، لجر همان دوره بازنویسی می‌شود (سند می‌گوید سوابق مالی تاریخی نباید بی‌صدا بازنویسی شوند). نیاز به سیاست «قفل دوره» یا ثبت `placement_snapshot` روی ردیف لجر.
10. **Spillover موجود:** `resolvePlacementParent` (BFS با سقف ۲۰ فرزند) با جایگاه‌گذاری دستی هم‌پوشانی دارد. باید مشخص شود آیا برای کاربرانی که اسپانسرشان جایگاه را تعیین نمی‌کند، Spillover خودکار جایگزین می‌شود یا خیر (سؤال Q17).

---

## 9. قواعد کسب‌وکار حل‌نشده (Unresolved Business Rules)

### 9.1 سؤالات صریح سند کارفرما (§۹)

| # | سؤال | اثر معماری |
|---|---|---|
| Q1 | آیا A می‌تواند B را در هر جایگاه خالی شبکه خودش قرار دهد یا فقط در شاخه‌های مشخص؟ | تعریف دامنه مجاز `parent` در `assignPlacement` |
| Q2 | آیا B هم می‌تواند جایگاه افراد دعوت‌شده‌اش را انتخاب کند؟ | استقلال عمل هر اسپانسر؛ تقریباً قطعی «بله» ولی باید تأیید شود |
| Q3 | بعد از تأیید جایگاه، امکان جابه‌جایی هست؟ | نیاز به `REPLACEMENT` + قواعد برگ‌بودن + تاریخچه |
| Q4 | محدودیت رنگ/Rank فقط برای جایگاه‌گذاری است یا روی دریافت کمیسیون هم اثر دارد؟ | `positioning_rules` در مقابل `unlockedSpan` موجود |
| Q5 | جایگاه‌گذاری دستی با ظرفیت هر لایه و محدودیت تعداد زیرمجموعه کنترل شود؟ | ستون `max_direct_placements` |
| Q6 | آیا B (در Global 15) از D (در Local 6 خودش) کمیسیون می‌گیرد حتی اگر D برای A خارج از ۲۰ لایه باشد؟ | پاسخ سند: بله — پنجره مستقل. باید در تست قفل شود |
| Q7 | آیا A فقط از ۲۰ لایه خودش کمیسیون می‌گیرد یا استثنا دارد؟ | پاسخ سند: فقط ۲۰ لایه، بدون استثنا |

### 9.2 سؤالات جدید کشف‌شده از کد

| # | سؤال | چرا مهم است |
|---|---|---|
| Q8 | «قرار دادن در سطح ۱۵» یعنی یال وزن‌دار (offset=15 بدون افراد میانی) یا درخت واحد با ۱۴ گره میانی واقعی؟ | **بحرانی‌ترین سؤال.** مدل داده، closure و الگوریتم به آن وابسته است. سند فقط «۱۵» را می‌گوید و از میانی‌ها نام نمی‌برد → `INFERRED`: یال وزن‌دار |
| Q9 | پنجره ۲۰ لایه B از جایگاه خودش شروع می‌شود (L1 = اولین سطح زیر B)؟ | تأیید نحوه محاسبه local level |
| Q10 | آیا فشرده‌سازی اعضای غیرفعال/غیرواجد شرایط حذف می‌شود؟ (مثال ۱۵+۶=۲۱ حساب ساختاری است) | اگر فشرده‌سازی بماند، عمق‌ها با تغییر وضعیت اعضا جابه‌جا می‌شوند و «۱۵» و «۲۱» بی‌معنا می‌شوند |
| Q11 | اگر رنک ذی‌نفع سطح L را باز نکرده باشد، مبلغ به جد بالاتر Roll-up شود یا پرداخت نشود؟ | امروز Roll-up دارد؛ «پنجره مستقل» با Roll-up در تضاد است |
| Q12 | مقادیر واقعی `maxPlacementDepth` برای هر رنک/رنگ چیست؟ و «رنگ» چگونه به رنک نگاشت می‌شود؟ | `badge_color` همه NULL است |
| Q13 | سقف تعداد فرزندان مستقیم هر گره (اسلات) چقدر است؟ آیا سقف ۲۰ فعلی ماده ۹ حفظ می‌شود؟ | `resolvePlacementParent` و ظرفیت لایه |
| Q14 | اگر اسپانسر جایگاه را تعیین نکند چه می‌شود؟ مهلت زمانی؟ جایگاه‌گذاری خودکار با Spillover؟ ورود ادمین؟ | جلوگیری از گیر کردن کاربران در PENDING |
| Q15 | کاربر PENDING آیا یک «سطح» را اشغال می‌کند (جای خالی می‌گیرد) یا اصلاً در ساختار نیست؟ | تعیین عمق فرزندان بعدی |
| Q16 | کمیسیون مستقیم ۳٪ روی اسپانسر می‌ماند حتی وقتی Placement متفاوت است؟ | سند می‌گوید Sponsor حفظ شود → `INFERRED` بله |
| Q17 | تکلیف `level_number` / `level_letter` / `global_position` فعلی در UI و API چیست؟ حذف، یا صرفاً نمایشی؟ | سازگاری با کامپوننت‌های موجود |
| Q18 | سیاست دوره مالی هنگام تغییر جایگاه: آیا لجر دوره جاری بازنویسی شود یا از لحظه تغییر اعمال شود؟ | الزام «عدم بازنویسی بی‌صدای سوابق مالی» |
| Q19 | داده موجود `DX-239296` (sponsor ≠ placement) چگونه مهاجرت کند؟ | تنها رکورد anomaly واقعی |

---

## 10. جمع‌بندی و پیشنهاد مسیر

**سه یافته‌ای که بیشترین اثر را روی طراحی دارند:**

1. **موتور امروز ماتریس ۲۰ لایه را روی زنجیره Sponsor می‌پیماید، نه Placement** (`commissionEngine.ts:1157-1176, 1558-1586`). سند جدید این را برعکس می‌کند — این «بازطراحی موتور» است نه تغییر پارامتر.
2. **`placement_parent_id` امروز قابل بازنویسی از سمت کلاینت است** و کل API دیتا بدون احراز هویت است. بدون بستن این مسیر، Pending Placement و Audit قابل اتکا نیست.
3. **مثال «۱۵ + ۶ = ۲۱» فقط با یال وزن‌دار (offset) قابل پیاده‌سازی است** مگر اینکه کارفرما صریحاً بگوید باید ۱۴ گره میانی واقعی وجود داشته باشند (Q8).

**پیشنهاد ترتیب فازها (پس از تأیید کارفرما):**

- **فاز ۰:** پاسخ به Q8، Q10، Q11، Q12 و Q3/Q14 (بدون کد).
- **فاز ۱:** قفل کردن `/api/db/*` با احراز هویت + جلوگیری از بازنویسی Placement توسط upsert عمومی + migration ستون‌ها و جداول.
- **فاز ۲:** اندپوینت `assignPlacement` + `positioning_rules` + `placement_history` + UI Pending (بدون تغییر موتور؛ کاربران PENDING فقط از محاسبات خارج می‌شوند).
- **فاز ۳:** بازنویسی `computeUserNetwork` و ماتریس `computeSystemCommissions` روی مسیر Placement + تست‌های سناریوهای سند (۱۵/۱۶/۲۱) + به‌روزرسانی UI.
- **فاز ۴:** (اختیاری) جایگاه‌گذاری مجدد + قفل دوره مالی.

**هیچ کدی تا تأیید کارفرما تغییر نمی‌کند.**
