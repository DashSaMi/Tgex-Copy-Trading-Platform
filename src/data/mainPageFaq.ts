import { PageId } from '../types';

export type HomeFaqCategoryId =
  | 'general'
  | 'account'
  | 'trading'
  | 'academy'
  | 'web3ai'
  | 'affiliate'
  | 'security';

export interface BilingualText {
  fa: string;
  en: string;
}

export interface HomeFaqLink {
  label: BilingualText;
  /** In-app route to navigate to. */
  page?: PageId;
  /** External link (mailto:, tel:, https://). */
  href?: string;
}

export interface HomeFaqItem {
  id: string;
  number: number;
  category: HomeFaqCategoryId;
  question: BilingualText;
  answer: BilingualText;
  links?: HomeFaqLink[];
}

export interface HomeFaqCategory {
  id: HomeFaqCategoryId;
  label: BilingualText;
}

export const HOME_FAQ_CATEGORIES: HomeFaqCategory[] = [
  { id: 'general', label: { fa: 'سوالات عمومی', en: 'General Questions' } },
  { id: 'account', label: { fa: 'ثبت‌نام و حساب کاربری', en: 'Registration & Accounts' } },
  { id: 'trading', label: { fa: 'محصولات مالی و معاملات', en: 'Financial Products & Trading' } },
  { id: 'academy', label: { fa: 'آموزش‌ها', en: 'Academy' } },
  { id: 'web3ai', label: { fa: 'Web3 و هوش مصنوعی', en: 'Web3 & AI' } },
  { id: 'affiliate', label: { fa: 'همکاری در فروش و سیستم هیبرید', en: 'Affiliate & Hybrid System' } },
  { id: 'security', label: { fa: 'امنیت و پشتیبانی', en: 'Security & Support' } },
];

export const HOME_FAQ_ITEMS: HomeFaqItem[] = [
  // ───────────────────────── General (1–5) ─────────────────────────
  {
    id: 'faq-01',
    number: 1,
    category: 'general',
    question: {
      fa: 'آکادمی تیجکس (Tgex Academy) چیست؟',
      en: 'What is Tgex Academy?',
    },
    answer: {
      fa: 'آکادمی تیجکس یک اکوسیستم آموزش، تحلیل و فناوری مالی است که بر کپی تریدینگ و بازارهای مالی تمرکز دارد؛ ترکیبی از آموزش‌های ویدیویی و PDF، تحلیل و اخبار بازار، کپی تریدینگ غیرحضانتی، ساختار کمیسیون ۲۰ لایه و پنل کاربری یکپارچه.',
      en: 'Tgex Academy is an education, analysis and financial-technology ecosystem focused on copy trading and financial markets — combining video and PDF courses, market analysis and news, non-custodial copy trading, the 20-layer commission structure and an integrated user dashboard.',
    },
    links: [{ page: 'about', label: { fa: 'درباره آکادمی تیجکس', en: 'About Tgex Academy' } }],
  },
  {
    id: 'faq-02',
    number: 2,
    category: 'general',
    question: {
      fa: 'آکادمی تیجکس (Tgex Academy) چه خدماتی ارائه می‌دهد؟',
      en: 'What services does Tgex Academy provide?',
    },
    answer: {
      fa: 'آموزش‌های رتبه‌محور (ویدیو و PDF)، وبلاگ و اخبار تحلیل بازار، کپی تریدینگ غیرحضانتی با همگام‌سازی اطلاعات حساب کلکس، ماشین‌حساب و ساختار کمیسیون ۲۰ لایه، و پنل مدیریت حساب. بخش‌های Web3 و هوش مصنوعی هنوز در نقشه راه هستند و عملیاتی نشده‌اند.',
      en: 'Rank-based education (videos and PDFs), a market-analysis and news blog, non-custodial copy trading with Callex account synchronization, the 20-layer commission structure and calculator, and a personal dashboard. Web3 and AI are still on the roadmap and are not live yet.',
    },
    links: [
      { page: 'education', label: { fa: 'آموزش‌ها', en: 'Education' } },
      { page: 'affiliate', label: { fa: 'کپی تریدینگ و کمیسیون ۲۰ لایه', en: 'Copy Trading & 20-Layer Commission' } },
      { page: 'blog', label: { fa: 'وبلاگ و اخبار', en: 'Blog & News' } },
    ],
  },
  {
    id: 'faq-03',
    number: 3,
    category: 'general',
    question: {
      fa: 'اکوسیستم آکادمی تیجکس چگونه کار می‌کند؟',
      en: 'How does the Tgex Academy ecosystem work?',
    },
    answer: {
      fa: 'همه بخش‌ها حول یک حساب کاربری شکل می‌گیرند: در آکادمی می‌آموزید، اطلاعات کپی تریدینگ و موجودی از کلکس در پنل همگام می‌شود، از وبلاگ و اخبار بازار آگاه می‌شوید و در صورت تمایل با کد معرف و ساختار هیبرید ۲۰ سطحی شبکه خود را توسعه می‌دهید.',
      en: 'Every part revolves around one account: you learn in the Academy, copy-trading balances and profit are synced from Callex into your dashboard, you follow market analysis and news in the blog, and — if you choose — you grow a network through a referral code and the 20-level Hybrid System.',
    },
    links: [
      { page: 'dashboard', label: { fa: 'پنل کاربری', en: 'User Dashboard' } },
      { page: 'levels', label: { fa: 'سطوح ۲۰ گانه', en: '20 Levels' } },
    ],
  },
  {
    id: 'faq-04',
    number: 4,
    category: 'general',
    question: {
      fa: 'چه کسانی می‌توانند از آکادمی تیجکس استفاده کنند؟',
      en: 'Who can use Tgex Academy?',
    },
    answer: {
      fa: 'کاربران علاقه‌مند به آموزش بازارهای مالی و کپی تریدینگ. برای مشاهده آموزش‌ها و پنل کاربری باید ثبت‌نام کرده و وارد حساب شوید؛ برخی منابع آموزشی بر اساس رتبه کاربر در دسترس قرار می‌گیرند و برای دریافت اطلاعات زنده کلکس، حساب باید در کلکس نیز ثبت شده باشد.',
      en: 'Anyone interested in learning about financial markets and copy trading. You need an account to view the education hub and dashboard; some learning resources unlock according to your rank, and live Callex data requires an account registered on Callex.',
    },
    links: [
      { page: 'signup', label: { fa: 'ثبت‌نام', en: 'Sign Up' } },
      { page: 'education', label: { fa: 'آموزش‌ها', en: 'Education' } },
    ],
  },
  {
    id: 'faq-05',
    number: 5,
    category: 'general',
    question: {
      fa: 'آیا آکادمی تیجکس بین‌المللی است؟',
      en: 'Is Tgex Academy available internationally?',
    },
    answer: {
      fa: 'وب‌سایت دوزبانه فارسی و انگلیسی است و کاربران مختلف می‌توانند از محتوای آموزشی استفاده کنند. دسترسی به خدمات مالی و کپی تریدینگ تابع قوانین محلی و شرایط صرافی و کلکس است؛ جزئیات در صفحه قوانین و شرایط آمده است.',
      en: 'The website is bilingual (Persian and English) and users from different regions can access educational content. Access to financial and copy-trading services is subject to local regulations and the exchange and Callex terms; see the Terms & Conditions for details.',
    },
    links: [{ page: 'terms', label: { fa: 'قوانین و شرایط', en: 'Terms & Conditions' } }],
  },

  // ───────────────────────── Account (6–10) ─────────────────────────
  {
    id: 'faq-06',
    number: 6,
    category: 'account',
    question: {
      fa: 'چگونه در آکادمی تیجکس ثبت‌نام کنم؟',
      en: 'How can I register on Tgex Academy?',
    },
    answer: {
      fa: 'در صفحه ثبت‌نام، ایمیل، نام کاربری، رمز عبور قوی (حداقل ۸ کاراکتر شامل عدد، حرف بزرگ و نماد) و کد معرف معتبر را وارد کنید. سپس کد ۶ رقمی ارسال‌شده به ایمیل را تأیید کنید تا حساب فعال شود. اگر کد معرف ندارید، از گزینه درخواست پشتیبانی در همان صفحه استفاده کنید.',
      en: 'On the sign-up page enter your email, a username, a strong password (at least 8 characters with a number, uppercase letter and symbol) and a valid sponsor referral code. Then confirm the 6-digit code sent to your email to activate the account. If you do not have a referral code, use the support request option on the same page.',
    },
    links: [{ page: 'signup', label: { fa: 'صفحه ثبت‌نام', en: 'Sign-up Page' } }],
  },
  {
    id: 'faq-07',
    number: 7,
    category: 'account',
    question: {
      fa: 'چگونه وارد حساب کاربری‌ام شوم؟',
      en: 'How can I log in to my account?',
    },
    answer: {
      fa: 'از صفحه ورود، ایمیل و رمز عبور خود را وارد کنید. پس از ورود موفق به داشبورد یا صفحه اصلی هدایت می‌شوید. اگر رمز عبور را فراموش کرده‌اید، از گزینه «فراموشی کلمه عبور» استفاده کنید.',
      en: 'Use the login page with your email and password. After a successful login you are redirected to the dashboard or the homepage. If you forgot your password, use the “Forgot password” option.',
    },
    links: [{ page: 'login', label: { fa: 'صفحه ورود', en: 'Login Page' } }],
  },
  {
    id: 'faq-08',
    number: 8,
    category: 'account',
    question: {
      fa: 'چگونه به داشبورد شخصی‌ام دسترسی پیدا کنم؟',
      en: 'How can I access my personal dashboard?',
    },
    answer: {
      fa: 'پس از ثبت‌نام و ورود، از دکمه «داشبورد» یا نشانی /dashboard وارد پنل شوید. داشبورد شامل نمای کلی حساب، شبکه، معرفی‌های مستقیم، جدول ۲۰ سطح، درآمدها، برداشت‌ها، رتبه، تبلیغات، پروفایل و امنیت، اعلان‌ها و تیکت‌های پشتیبانی است.',
      en: 'After signing in, open /dashboard from the dashboard button. It includes the account overview, network, direct referrals, the 20-level table, earnings, withdrawals, rank, ads, profile & security, notifications and support tickets.',
    },
    links: [{ page: 'dashboard', label: { fa: 'داشبورد کاربری', en: 'User Dashboard' } }],
  },
  {
    id: 'faq-09',
    number: 9,
    category: 'account',
    question: {
      fa: 'چگونه اطلاعات حساب کاربری‌ام را به‌روزرسانی کنم؟',
      en: 'How can I update my account information?',
    },
    answer: {
      fa: 'در داشبورد، بخش «پروفایل و امنیت» اطلاعات حساب و گزینه فعال‌سازی احراز هویت دو مرحله‌ای (TOTP) را نمایش می‌دهد و بخش «تنظیمات» برای انتخاب زبان رابط کاربری است. برای تغییر اطلاعات هویتی یا ایمیل، از بخش تیکت‌های پشتیبانی درخواست ثبت کنید.',
      en: 'In the dashboard, “Profile & Security” shows your account details and the two-factor authentication (TOTP) toggle, while “Settings” controls the interface language. To change identity details or your email, submit a request via Support Tickets.',
    },
    links: [{ page: 'dashboard', label: { fa: 'پروفایل و امنیت', en: 'Profile & Security' } }],
  },
  {
    id: 'faq-10',
    number: 10,
    category: 'account',
    question: {
      fa: 'اگر رمز عبورم را فراموش کنم چه کار کنم؟',
      en: 'What should I do if I forget my password?',
    },
    answer: {
      fa: 'در صفحه ورود گزینه «فراموشی کلمه عبور» را انتخاب کنید، ایمیل حساب را وارد کنید، کد ۶ رقمی ارسال‌شده را تأیید کنید و سپس رمز عبور جدید را تعیین کنید.',
      en: 'Choose “Forgot password” on the login page, enter your account email, confirm the 6-digit code sent to you, and then set a new password.',
    },
    links: [{ page: 'forgot-password', label: { fa: 'بازیابی رمز عبور', en: 'Reset Password' } }],
  },

  // ───────────────────────── Trading (11–15) ─────────────────────────
  {
    id: 'faq-11',
    number: 11,
    category: 'trading',
    question: {
      fa: 'کپی تریدینگ چیست؟',
      en: 'What is copy trading?',
    },
    answer: {
      fa: 'کپی تریدینگ روشی است که در آن معاملات یک تریدر حرفه‌ای به‌صورت خودکار در حساب شما بازتاب داده می‌شود. در آکادمی تیجکس این کار با اتصال امن API و بدون دسترسی برداشت انجام می‌شود و دارایی شما در حساب صرافی خودتان باقی می‌ماند. عملکرد گذشته تضمین‌کننده سود آینده نیست.',
      en: 'Copy trading mirrors a professional trader’s positions automatically in your own account. At Tgex Academy this works through secure API access with no withdrawal permission, and your funds stay in your own exchange account. Past performance never guarantees future results.',
    },
    links: [
      { page: 'affiliate', label: { fa: 'راهنمای کپی تریدینگ', en: 'Copy Trading Guide' } },
      { page: 'risk', label: { fa: 'افشای ریسک', en: 'Risk Disclosure' } },
    ],
  },
  {
    id: 'faq-12',
    number: 12,
    category: 'trading',
    question: {
      fa: 'خدمات مالی آکادمی تیجکس چگونه کار می‌کنند؟',
      en: 'How do Tgex Academy financial services work?',
    },
    answer: {
      fa: 'کپی تریدینگ از طریق اتصال امن به صرافی و همگام‌سازی اطلاعات با کلکس انجام می‌شود و موجودی، سود کپی‌ترید و وضعیت حساب در داشبورد نمایش داده می‌شود. خدمات «سبد سرمایه‌گذاری» و «سیگنال معاملاتی» در حال حاضر ارائه نمی‌شوند و در وضعیت به‌زودی قرار دارند.',
      en: 'Copy trading runs through a secure exchange connection and Callex synchronization, with balance, copy-trade profit and account status shown in the dashboard. “Investment portfolios” and “trading signals” are not offered today and are marked as coming soon.',
    },
    links: [
      { page: 'affiliate', label: { fa: 'محصولات و خدمات مالی', en: 'Financial Products & Services' } },
      { page: 'dashboard', label: { fa: 'پنل کاربری', en: 'User Dashboard' } },
    ],
  },
  {
    id: 'faq-13',
    number: 13,
    category: 'trading',
    question: {
      fa: 'آیا حداقل مبلغی برای استفاده از خدمات وجود دارد؟',
      en: 'Is there a minimum amount required to use the services?',
    },
    answer: {
      fa: 'حداقل مبلغ سرمایه‌گذاری یا واریزی در وب‌سایت آکادمی تیجکس اعلام نشده و به شرایط حساب و سرویس کلکس بستگی دارد. در بخش برداشت پنل، حداقل مبلغ برداشت ۴ دلار USDT است.',
      en: 'No minimum deposit or investment amount is stated on the Tgex Academy website; it depends on your account and the Callex service terms. In the dashboard withdrawal section, the minimum withdrawal is 4 USDT.',
    },
    links: [{ page: 'affiliate', label: { fa: 'جزئیات خدمات مالی', en: 'Financial Services Details' } }],
  },
  {
    id: 'faq-14',
    number: 14,
    category: 'trading',
    question: {
      fa: 'فعالیت معاملاتی‌ام را از کجا پیگیری کنم؟',
      en: 'Where can I monitor my trading activity?',
    },
    answer: {
      fa: 'در داشبورد، کارت «موجودی کل حساب کلکس» واریز اولیه، سود کل و سود هفته را نمایش می‌دهد و بخش‌های «درآمدها»، «برداشت‌ها» و «اعلان‌ها» تاریخچه فعالیت‌ها را نشان می‌دهند.',
      en: 'The “Callex Account Balance” card in the dashboard shows your initial deposit, total profit and weekly profit, while Earnings, Withdrawals and Notifications sections list your activity history.',
    },
    links: [{ page: 'dashboard', label: { fa: 'مشاهده داشبورد', en: 'Open Dashboard' } }],
  },
  {
    id: 'faq-15',
    number: 15,
    category: 'trading',
    question: {
      fa: 'آیا سود معاملات تضمینی است؟',
      en: 'Are trading profits guaranteed?',
    },
    answer: {
      fa: 'خیر. معاملات در بازارهای مالی و کپی تریدینگ ریسک ذاتی دارند و هیچ سودی تضمین نمی‌شود. پیش از هر تصمیم مالی، افشای ریسک و قوانین و شرایط را مطالعه کنید.',
      en: 'No. Trading and copy trading carry inherent risk and no profit is guaranteed. Read the Risk Disclosure and Terms & Conditions before making any financial decision.',
    },
    links: [
      { page: 'risk', label: { fa: 'افشای ریسک', en: 'Risk Disclosure' } },
      { page: 'terms', label: { fa: 'قوانین و شرایط', en: 'Terms & Conditions' } },
    ],
  },

  // ───────────────────────── Academy (16–19) ─────────────────────────
  {
    id: 'faq-16',
    number: 16,
    category: 'academy',
    question: {
      fa: 'بخش آموزش آکادمی تیجکس چیست؟',
      en: 'What is the Tgex Academy education hub?',
    },
    answer: {
      fa: 'مرکز آموزش رسمی آکادمی تیجکس است که ویدیوها و فایل‌های PDF را درباره کپی تریدینگ، مدیریت ریسک، تحلیل تکنیکال، اخبار بازار و ساختار کمیسیون ۲۰ لایه، بر اساس رتبه کاربری، در اختیار اعضا قرار می‌دهد.',
      en: 'It is the official learning center of Tgex Academy, offering videos and PDF materials on copy trading, risk management, technical analysis, market news and the 20-layer commission structure, unlocked according to each member’s rank.',
    },
    links: [{ page: 'education', label: { fa: 'ورود به بخش آموزش', en: 'Open Education' } }],
  },
  {
    id: 'faq-17',
    number: 17,
    category: 'academy',
    question: {
      fa: 'آیا دوره‌های آموزشی برای همه در دسترس است؟',
      en: 'Are educational courses available to everyone?',
    },
    answer: {
      fa: 'دسترسی به آموزش‌ها نیازمند ثبت‌نام و ورود به حساب کاربری است. محتوای هر دوره در سمت سرور بر اساس رتبه کاربر فیلتر می‌شود: محتوای تعیین‌شده برای «عمومی» برای همه اعضا و محتوای رتبه‌دار فقط برای اعضای همان رتبه و بالاتر نمایش داده می‌شود.',
      en: 'Access requires a registered account and sign-in. Content is filtered server-side by member rank: items marked “global” are shown to every member, while rank-specific items are shown only to members at that rank and above.',
    },
    links: [
      { page: 'education', label: { fa: 'آموزش‌ها', en: 'Education' } },
      { page: 'ranks', label: { fa: 'رتبه‌ها', en: 'Ranks' } },
    ],
  },
  {
    id: 'faq-18',
    number: 18,
    category: 'academy',
    question: {
      fa: 'چگونه به ویدیوها و فایل‌های PDF دسترسی پیدا کنم؟',
      en: 'How can I access educational videos and PDF materials?',
    },
    answer: {
      fa: 'پس از ورود، وارد صفحه «آموزش‌ها» شوید؛ می‌توانید بین تب ویدیوها و PDF جابه‌جا شوید و با جستجو بر اساس عنوان یا توضیحات، محتوای مناسب را پیدا کنید. ویدیوها به‌صورت پخش‌آنلاین و فایل‌های PDF برای مشاهده یا دانلود نمایش داده می‌شوند.',
      en: 'After signing in, open the Education page. Switch between the Videos and PDF tabs and search by title or description. Playable videos open in an inline player and PDF resources are available to view or download.',
    },
    links: [{ page: 'education', label: { fa: 'صفحه آموزش‌ها', en: 'Education Page' } }],
  },
  {
    id: 'faq-19',
    number: 19,
    category: 'academy',
    question: {
      fa: 'آیا برخی منابع آموزشی محدود به رتبه عضویت هستند؟',
      en: 'Are some educational resources restricted by membership rank?',
    },
    answer: {
      fa: 'بله. هر منبع آموزشی برای یک یا چند رتبه تعیین می‌شود و محتوای رتبه‌دار فقط برای همان رتبه و رتبه‌های بالاتر قابل مشاهده است. منابعی که برای «عمومی» علامت‌گذاری شوند برای همه اعضای وارد‌شده نمایش داده می‌شوند.',
      en: 'Yes. Each resource is assigned to one or more ranks, and rank-restricted content is visible only to that rank and higher. Resources marked “global” are shown to all signed-in members.',
    },
    links: [
      { page: 'education', label: { fa: 'آموزش‌ها', en: 'Education' } },
      { page: 'ranks', label: { fa: 'راهنمای رتبه‌ها', en: 'Ranks Guide' } },
    ],
  },

  // ───────────────────────── Web3 & AI (20–24) ─────────────────────────
  {
    id: 'faq-20',
    number: 20,
    category: 'web3ai',
    question: {
      fa: 'اکوسیستم Web3 چیست؟',
      en: 'What is the Web3 ecosystem?',
    },
    answer: {
      fa: 'Web3 به نسل بعدی وب و زیرساخت‌های غیرمتمرکز مبتنی بر بلاکچین اشاره دارد؛ از جمله قراردادهای هوشمند، توکن‌ها، NFT و برنامه‌های غیرمتمرکز. بخش Web3 در نقشه راه آکادمی تیجکس قرار دارد و هنوز محصول عملیاتی در این حوزه ارائه نمی‌شود.',
      en: 'Web3 refers to the next generation of the web and decentralized, blockchain-based infrastructure — smart contracts, tokens, NFTs and decentralized applications. The Web3 section is on the Tgex Academy roadmap and no live Web3 product is offered yet.',
    },
  },
  {
    id: 'faq-21',
    number: 21,
    category: 'web3ai',
    question: {
      fa: 'استیکینگ (Staking) چیست؟',
      en: 'What is staking?',
    },
    answer: {
      fa: 'استیکینگ به قفل کردن دارایی دیجیتال در یک شبکه یا پروتکل برای کمک به امنیت یا عملیات آن و دریافت پاداش اشاره دارد. آکادمی تیجکس در حال حاضر هیچ سرویس استیکینگ فعالی ندارد.',
      en: 'Staking means locking digital assets in a network or protocol to help secure its operations and earn rewards. Tgex Academy does not currently offer any staking service.',
    },
  },
  {
    id: 'faq-22',
    number: 22,
    category: 'web3ai',
    question: {
      fa: 'کدام خدمات Web3 در حال حاضر در آکادمی تیجکس فعال است؟',
      en: 'Which Web3 services are currently available at Tgex Academy?',
    },
    answer: {
      fa: 'در حال حاضر هیچ سرویس Web3 عملیاتی در آکادمی تیجکس وجود ندارد. حوزه‌های استیکینگ، NFT، متاورس، محصولات بلاکچینی و رصد آن‌چین صرفاً به‌عنوان بخش‌های در حال بررسی در نقشه راه معرفی شده‌اند و هرگونه راه‌اندازی به‌صورت رسمی اطلاع‌رسانی خواهد شد.',
      en: 'There are currently no live Web3 services at Tgex Academy. Staking, NFT, metaverse, blockchain products and on-chain monitoring are listed only as roadmap areas under evaluation; any launch will be announced officially.',
    },
  },
  {
    id: 'faq-23',
    number: 23,
    category: 'web3ai',
    question: {
      fa: 'هوش مصنوعی آکادمی تیجکس (Tgex Academy AI) چیست؟',
      en: 'What is Tgex Academy AI?',
    },
    answer: {
      fa: 'یک دستیار هوشمند در حال توسعه که قرار است برای آموزش، راهنمایی استفاده از محصولات و تحلیل فعالیت کاربران به کار رود. این قابلیت هنوز راه‌اندازی نشده و در وضعیت «به‌زودی» قرار دارد.',
      en: 'An AI assistant under development intended to support learning, guide users through the products and analyze account activity. It is not live yet and is marked as coming soon.',
    },
  },
  {
    id: 'faq-24',
    number: 24,
    category: 'web3ai',
    question: {
      fa: 'هوش مصنوعی آکادمی تیجکس چطور به کاربران کمک خواهد کرد؟',
      en: 'How will Tgex Academy AI help users?',
    },
    answer: {
      fa: 'قابلیت‌های برنامه‌ریزی‌شده شامل پاسخ‌گویی به پرسش‌های آموزشی، راهنمایی برای استفاده از بخش‌های آکادمی و پنل، تحلیل فعالیت و عملکرد کاربر و راهنمایی برای ناوبری در اکوسیستم است. این موارد در حال حاضر جنبه چشم‌انداز دارند و عملیاتی نیستند.',
      en: 'Planned capabilities include answering educational questions, guiding users through Academy and dashboard features, analyzing activity and performance, and helping navigate the ecosystem. These are currently vision items and are not operational.',
    },
  },

  // ───────────────────────── Affiliate & Hybrid (25–30) ─────────────────────────
  {
    id: 'faq-25',
    number: 25,
    category: 'affiliate',
    question: {
      fa: 'برنامه همکاری در فروش آکادمی تیجکس چیست؟',
      en: 'What is the Tgex Academy Affiliate Marketing program?',
    },
    answer: {
      fa: 'برنامه‌ای برای معرفی آکادمی تیجکس به دیگران با کد معرف اختصاصی. اعضای شبکه در ۲۰ لایه شکل می‌گیرند و کمیسیون شبکه بر پایه سود واقعی معاملات بسته‌شده (Realized Profit) محاسبه می‌شود؛ نه بر اساس صرفاً واریز یا حجم صوری.',
      en: 'A program for introducing Tgex Academy to others with a personal referral code. The network spans 20 layers, and network commissions are calculated on the realized profit of closed trades — not on deposits or artificial volume.',
    },
    links: [
      { page: 'affiliate', label: { fa: 'صفحه همکاری در فروش', en: 'Affiliate Page' } },
      { page: 'levels', label: { fa: 'ساختار ۲۰ لایه', en: '20-Layer Structure' } },
    ],
  },
  {
    id: 'faq-26',
    number: 26,
    category: 'affiliate',
    question: {
      fa: 'سیستم هیبرید چیست؟',
      en: 'What is the Hybrid System?',
    },
    answer: {
      fa: 'سیستم هیبرید، ساختار شبکه‌ای ۲۰ سطحی (سطوح A تا T) آکادمی تیجکس است که ۲۰ جایگاه مستقیم برای هر عضو و مکانیزم Spillover در خطوط پر را شامل می‌شود و با ۹ رتبه لیدری از Starter تا Senior Leader و استخر رهبری ۳٪ تکمیل می‌گردد.',
      en: 'The Hybrid System is the 20-level network structure of Tgex Academy (levels A to T), featuring 20 direct placement slots per member and spillover when a frontline is full, paired with nine leadership ranks from Starter to Senior Leader and a 3% leadership pool.',
    },
    links: [
      { page: 'levels', label: { fa: 'جدول سطوح A تا T', en: 'A–T Levels Table' } },
      { page: 'ranks', label: { fa: 'رتبه‌های لیدری', en: 'Leadership Ranks' } },
    ],
  },
  {
    id: 'faq-27',
    number: 27,
    category: 'affiliate',
    question: {
      fa: 'سیستم معرفی چگونه کار می‌کند؟',
      en: 'How does the referral system work?',
    },
    answer: {
      fa: 'هنگام ثبت‌نام، کد معرف وارد می‌شود و اسپانسر واقعی ثبت می‌گردد. هر عضو حداکثر ۲۰ جایگاه مستقیم دارد؛ از معرفی بیست‌ویکم به بعد، جایگاه در خطوط زیرمجموعه (Spillover) پر می‌شود. کمیسیون‌ها بر اساس ساختار ۲۰ لایه و سود واقعی محاسبه می‌شوند.',
      en: 'A referral code is entered at sign-up and the real sponsor is recorded. Each member holds up to 20 direct placement slots; from the 21st direct referral onward, new members spill over into existing legs. Commissions follow the 20-layer structure and realized profit.',
    },
    links: [
      { page: 'signup', label: { fa: 'ثبت‌نام با کد معرف', en: 'Sign Up with a Referral Code' } },
      { page: 'levels', label: { fa: 'منطق Spillover', en: 'Spillover Logic' } },
    ],
  },
  {
    id: 'faq-28',
    number: 28,
    category: 'affiliate',
    question: {
      fa: 'رتبه‌های عضویت کدام‌اند؟',
      en: 'What are the membership ranks?',
    },
    answer: {
      fa: 'رتبه‌های لیدری آکادمی تیجکس ۹ سطح هستند: از Starter تا Senior Leader. هر رتبه شرایط ارتقا، مزایا و امتیاز استخر رهبری مخصوص خود را دارد و جزئیات آن در صفحه رتبه‌ها آمده است.',
      en: 'Tgex Academy has nine leadership ranks, from Starter to Senior Leader. Each rank has its own qualification requirements, perks and leadership-pool points, detailed on the Ranks page.',
    },
    links: [{ page: 'ranks', label: { fa: 'مشاهده رتبه‌ها', en: 'View Ranks' } }],
  },
  {
    id: 'faq-29',
    number: 29,
    category: 'affiliate',
    question: {
      fa: 'چگونه عملکرد شبکه‌ام را ببینم؟',
      en: 'How can I monitor my network performance?',
    },
    answer: {
      fa: 'در داشبورد، بخش‌های «شبکه من»، «معرفی‌های مستقیم»، «سیستم هیبرید ۲۰ سطحی» و «درآمدها» وضعیت اعضا، لایه‌ها و پاداش‌های شبکه شما را نمایش می‌دهند.',
      en: 'In the dashboard, the Network, Direct Referrals, 20-Level Hybrid System and Earnings sections show your members, layer status and network rewards.',
    },
    links: [{ page: 'dashboard', label: { fa: 'پنل شبکه و درآمد', en: 'Network & Earnings Dashboard' } }],
  },
  {
    id: 'faq-30',
    number: 30,
    category: 'affiliate',
    question: {
      fa: 'ساختار کمیسیون و سطوح را از کجا یاد بگیرم؟',
      en: 'Where can I learn about commission structures and network levels?',
    },
    answer: {
      fa: 'صفحه «همکاری در فروش» کپی تریدینگ و کمیسیون ۲۰ لایه را همراه با ماشین‌حساب و پرسش‌های متداول توضیح می‌دهد؛ جدول کامل سطوح A تا T در صفحه «سطوح ۲۰ گانه» و شرایط رتبه‌ها در صفحه «رتبه‌ها» آمده است.',
      en: 'The Affiliate page explains copy trading and the 20-layer commission with a calculator and FAQ; the full A–T table is on the 20 Levels page and rank requirements are on the Ranks page.',
    },
    links: [
      { page: 'affiliate', label: { fa: 'همکاری در فروش', en: 'Affiliate' } },
      { page: 'levels', label: { fa: 'سطوح ۲۰ گانه', en: '20 Levels' } },
      { page: 'ranks', label: { fa: 'رتبه‌ها', en: 'Ranks' } },
    ],
  },

  // ───────────────────────── Security & Support (31–34) ─────────────────────────
  {
    id: 'faq-31',
    number: 31,
    category: 'security',
    question: {
      fa: 'آکادمی تیجکس چطور از اطلاعات کاربران محافظت می‌کند؟',
      en: 'How does Tgex Academy protect user information?',
    },
    answer: {
      fa: 'معماری غیرحضانتی به این معناست که دارایی در حساب صرافی خود کاربر می‌ماند و کلیدهای API فقط برای خواندن و معامله استفاده می‌شوند، بدون مجوز برداشت. در پنل امکان فعال‌سازی احراز هویت دو مرحله‌ای (TOTP) وجود دارد، ثبت‌نام با کد یک‌بارمصرف ایمیل تأیید می‌شود، محتوای آموزشی با کنترل دسترسی رتبه در سمت سرور محافظت می‌شود و ارتباطات وب با TLS رمزنگاری می‌شوند.',
      en: 'The non-custodial design keeps funds in each user’s own exchange account, and API keys are used only for reading and trading with no withdrawal permission. The dashboard offers a TOTP two-factor toggle, sign-up is verified by email one-time codes, educational content is guarded by server-side rank access control, and web traffic is encrypted with TLS.',
    },
    links: [
      { page: 'privacy', label: { fa: 'حریم خصوصی', en: 'Privacy Policy' } },
      { page: 'auth-architecture', label: { fa: 'معماری امنیتی', en: 'Security Architecture' } },
    ],
  },
  {
    id: 'faq-32',
    number: 32,
    category: 'security',
    question: {
      fa: 'قوانین و شرایط را از کجا بخوانم؟',
      en: 'Where can I read the platform’s terms and conditions?',
    },
    answer: {
      fa: 'صفحه «قوانین و شرایط» تمام آیین‌نامه‌ها، قواعد کمیسیون، شرایط عضویت و مسئولیت‌های کاربر را توضیح می‌دهد.',
      en: 'The Terms & Conditions page covers the rules, commission terms, membership conditions and user responsibilities.',
    },
    links: [{ page: 'terms', label: { fa: 'قوانین و شرایط', en: 'Terms & Conditions' } }],
  },
  {
    id: 'faq-33',
    number: 33,
    category: 'security',
    question: {
      fa: 'افشای ریسک در کدام صفحه است؟',
      en: 'Where can I find risk disclosures?',
    },
    answer: {
      fa: 'صفحه «افشای ریسک» اطلاعات کامل درباره ریسک بازارهای مالی، کپی تریدینگ و نوسانات قیمت را ارائه می‌دهد. توصیه می‌شود پیش از شروع هر فعالیتی آن را مطالعه کنید.',
      en: 'The Risk Disclosure page explains financial-market risk, copy-trading risk and price volatility in full. We recommend reading it before starting any activity.',
    },
    links: [{ page: 'risk', label: { fa: 'افشای ریسک', en: 'Risk Disclosure' } }],
  },
  {
    id: 'faq-34',
    number: 34,
    category: 'security',
    question: {
      fa: 'چگونه با پشتیبانی تماس بگیرم؟',
      en: 'How can I contact customer support?',
    },
    answer: {
      fa: 'پس از ورود به حساب، از داشبورد بخش «تیکت‌های پشتیبانی» تیکت ثبت کنید. همچنین می‌توانید به info@tgex.online ایمیل بزنید؛ برای مسائل امنیتی security@tgex.io و شماره تلفن +98 935 165 7685 در دسترس است.',
      en: 'After signing in, submit a ticket from the Support Tickets section of the dashboard. You can also email info@tgex.online; for security matters use security@tgex.io or call +98 935 165 7685.',
    },
    links: [
      { page: 'contact', label: { fa: 'ارتباط با ما', en: 'Contact & Support' } },
      { href: 'mailto:info@tgex.online', label: { fa: 'info@tgex.online', en: 'info@tgex.online' } },
    ],
  },
];

/** Default category for newly created FAQ items. */
export const DEFAULT_FAQ_CATEGORY: HomeFaqCategoryId = 'general';

/**
 * Maps any legacy or unknown category value to one of the seven canonical
 * FAQ categories so admin-managed items always land in a visible group.
 */
export const normalizeFaqCategory = (raw: string | null | undefined): HomeFaqCategoryId => {
  const value = String(raw || '').trim().toLowerCase();
  const direct = HOME_FAQ_CATEGORIES.find((category) => category.id === value);
  if (direct) return direct.id;

  switch (value) {
    case 'registration':
    case 'signup':
    case 'account':
      return 'account';
    case 'education':
    case 'learning':
      return 'academy';
    case 'marketing':
    case 'levels':
    case 'earnings':
    case 'affiliate':
    case 'network':
      return 'affiliate';
    case 'news':
    case 'trading':
    case 'markets':
      return 'trading';
    case 'security':
    case 'support':
    case 'verification':
      return 'security';
    default:
      return DEFAULT_FAQ_CATEGORY;
  }
};

export const getFaqCategory = (id: string): HomeFaqCategory =>
  HOME_FAQ_CATEGORIES.find((category) => category.id === id) || HOME_FAQ_CATEGORIES[0];
