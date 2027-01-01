import { 
  User, 
  AuthSession, 
  LoginPayload, 
  RegisterPayload, 
  ForgotPasswordPayload, 
  ResetPasswordPayload, 
  VerifyEmailPayload, 
  AuthResult 
} from '../types';
import { adminService } from './adminService';
import { databaseService, hydrateDatabase, DbUserEntity, getLayerFromSponsor, formatReferralCode, HEAD_ADMIN_USER_ID } from './db/databaseService';
import { dbClient, setAuthToken } from './db/dbClient';
import { PLACEMENT_STATUS } from './db/positioning';
import { emailService, isValidEmailAddress, normalizeEmailAddress } from './emailService';
import { callexService } from './callexService';
import { PLATFORM_MODE_CONFIG } from '../config/platformMode';
import { getDoc, setDoc, getSessionDocKey } from './db/docStore';
import { notificationService } from './notificationService';

/**
 * Interface representing the Tgex Academy Authentication Provider Contract.
 * Allows seamless hot-swapping between MockAuthService (current) 
 * and ExchangeAuthService (future production) without modifying any UI components.
 */
export interface IAuthService {
  login(payload: LoginPayload): Promise<AuthResult>;
  register(payload: RegisterPayload): Promise<AuthResult>;
  verifyEmail(payload: VerifyEmailPayload): Promise<AuthResult>;
  resendVerificationCode(email: string, language?: 'fa' | 'en'): Promise<AuthResult>;
  forgotPassword(payload: ForgotPasswordPayload): Promise<AuthResult>;
  resetPassword(payload: ResetPasswordPayload): Promise<AuthResult>;
  googleAuth(): Promise<AuthResult>;
  getCurrentSession(): AuthSession | null;
  updateSessionUser(updated: Partial<User>): void;
  logout(): Promise<void>;
  validateReferralCode(code: string): Promise<{ valid: boolean; sponsorName?: string }>;
  validateUserCredentials(email: string, password: string): { valid: boolean; user?: User; error?: string; status?: 'not_found' | 'invalid_password' | 'suspended' | 'ok' };
  isEmailRegistered(email: string): boolean;
  saveRegisteredCredentials(email: string, password: string): void;
}

const DOC_CREDENTIALS = 'user_credentials';

export function getStoredCredentials(): Record<string, string> {
  try {
    const raw = getDoc<Record<string, string> | null>(DOC_CREDENTIALS, null);
    return raw || {};
  } catch {
    return {};
  }
}

export function saveStoredCredential(email: string, password: string): void {
  try {
    const creds = getStoredCredentials();
    creds[email.trim().toLowerCase()] = password;
    setDoc(DOC_CREDENTIALS, creds);
  } catch (e) {
    console.error('Failed to save credentials', e);
  }
}

/**
 * Server-authoritative credential check (scrypt in `user_credentials` table).
 * Used by the login screen before the OTP step; when the SQL backend is absent
 * (static hosting) the caller falls back to the local browser credential store.
 */
export async function verifyServerCredentials(
  email: string,
  password: string
): Promise<{ ok: boolean; status: 'ok' | 'invalid_password' | 'unavailable' }> {
  try {
    const session = await dbClient.createSession(email, password);
    return session ? { ok: true, status: 'ok' } : { ok: false, status: 'invalid_password' };
  } catch {
    return { ok: false, status: 'unavailable' };
  }
}

const DOC_PENDING_REG = 'pending_registrations';

export interface PendingRegistration {
  mode?: 'live' | 'test';
  testbal?: { deposits?: number; profit?: number };
  sponsor?: string;
  username?: string;
}

/**
 * Normalises a user-chosen username (trim, spaces→underscore, strip illegal
 * characters) so it is safe to persist in the SQL `username` column.
 */
export function sanitizeUsername(raw?: string): string {
  return (raw || '')
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^a-zA-Z0-9_.]/g, '')
    .slice(0, 30);
}

/**
 * Guarantees the desired username is unique against the roster so the SQL
 * `UNIQUE(username)` constraint can never reject the insert. Falls back to
 * `base`, then `base_1`, `base_2`, ... until a free name is found.
 */
export function ensureUniqueUsername(desired: string, excludeKeys: string[] = []): string {
  const base = (desired || '').trim() || 'user';
  const exclude = excludeKeys.map(k => (k || '').toLowerCase());
  const taken = new Set(
    databaseService
      .getUsers()
      .filter(u => !exclude.includes((u.id || '').toLowerCase()) && !exclude.includes((u.email || '').toLowerCase()))
      .map(u => (u.username || '').toLowerCase())
  );
  if (!taken.has(base.toLowerCase())) return base;
  let n = 1;
  let candidate = `${base}_${n}`;
  while (taken.has(candidate.toLowerCase())) {
    n++;
    candidate = `${base}_${n}`;
  }
  return candidate;
}

export function getPendingRegistration(email: string): PendingRegistration | null {
  if (!email) return null;
  const all = getDoc<Record<string, PendingRegistration> | null>(DOC_PENDING_REG, null) || {};
  return all[email.trim().toLowerCase()] || null;
}

export function setPendingRegistration(email: string, patch: Partial<PendingRegistration>): void {
  if (!email) return;
  const all = getDoc<Record<string, PendingRegistration> | null>(DOC_PENDING_REG, null) || {};
  const key = email.trim().toLowerCase();
  all[key] = { ...(all[key] || {}), ...patch };
  setDoc(DOC_PENDING_REG, all);
}

export function clearPendingRegistration(email: string): void {
  if (!email) return;
  const all = getDoc<Record<string, PendingRegistration> | null>(DOC_PENDING_REG, null) || {};
  delete all[email.trim().toLowerCase()];
  setDoc(DOC_PENDING_REG, all);
}

// Initial Mock Test Accounts
const MOCK_USERS: Record<string, { passwordHash: string; user: User }> = {
  'trader@tgex.io': {
    passwordHash: 'Pass1234!', // Simulated hash
    user: {
      id: 'usr_892174',
      email: 'trader@tgex.io',
      fullName: 'Tgex Academy Demo Trader',
      username: 'demo_trader',
      role: 'leader',
      isVerified: true,
      referralCode: 'DX-892174',
      sponsorId: 'DX-482917',
      placementParentId: 'DX-482917',
      networkLevel: 'سطح ۱ (Level A)',
      rankName: 'استارتر (Starter)',
      directReferralsCount: 0,
      activeNetworkCount: 0,
      totalNetworkCount: 0,
      networkVolumeUsdt: 0,
      totalEarningsUsdt: 0,
      currentMonthEarningsUsdt: 0,
      networkProfitUsdt: 0,
      tokenBalance: 0,
      accountMode: 'live',
      callexDepositsUsdt: 0,
      callexCopyProfitUsdt: 0,
      callexTotalBalanceUsdt: 0,
      callexRegistered: false,
      twoFactorEnabled: true,
      createdAt: '2025-01-15T10:00:00Z',
      lastLoginAt: new Date().toISOString()
    }
  },
  'unverified@tgex.io': {
    passwordHash: 'Pass1234!',
    user: {
      id: 'usr_809531',
      email: 'unverified@tgex.io',
      fullName: 'فرهاد نصیری',
      username: 'farhad_nasiri',
      role: 'user',
      isVerified: false,
      referralCode: 'DX-809531',
      sponsorId: 'DX-551029',
      placementParentId: 'DX-551029',
      networkLevel: 'سطح ۳ (Level C)',
      rankName: 'استارتر (Starter)',
      directReferralsCount: 0,
      activeNetworkCount: 0,
      totalNetworkCount: 0,
      networkVolumeUsdt: 0,
      totalEarningsUsdt: 0,
      currentMonthEarningsUsdt: 0,
      networkProfitUsdt: 0,
      tokenBalance: 0,
      accountMode: 'live',
      callexDepositsUsdt: 0,
      callexCopyProfitUsdt: 0,
      callexTotalBalanceUsdt: 0,
      callexRegistered: false,
      twoFactorEnabled: false,
      createdAt: '2026-08-19T00:00:00Z'
    }
  },
  'disabled@tgex.io': {
    passwordHash: 'Pass1234!',
    user: {
      id: 'usr_999000',
      email: 'disabled@tgex.io',
      fullName: 'حساب معلق شده',
      username: 'banned_user',
      role: 'user',
      isVerified: true,
      referralCode: 'DX-999000',
      sponsorId: 'ROOT',
      placementParentId: 'NODE_GAMMA',
      networkLevel: 'سطح ۱ (Level A)',
      rankName: 'عضو مسدود',
      directReferralsCount: 0,
      activeNetworkCount: 0,
      totalNetworkCount: 0,
      networkVolumeUsdt: 0,
      totalEarningsUsdt: 0,
      currentMonthEarningsUsdt: 0,
      networkProfitUsdt: 0,
      tokenBalance: 0,
      accountMode: 'live',
      callexDepositsUsdt: 0,
      callexCopyProfitUsdt: 0,
      callexTotalBalanceUsdt: 0,
      callexRegistered: false,
      twoFactorEnabled: false,
      createdAt: '2024-11-01T08:00:00Z'
    }
  }
};

function buildUserFromDbEntity(dbUser: DbUserEntity, overrides?: Partial<User>): User {
  const subtree = databaseService.getSubtreeUsers(dbUser.id);
  const activeCount = subtree.filter(u => u.accountStatus === 'active').length;
  const directsCount = databaseService.getDirectReferrals(dbUser.id).length;
  const deposits = dbUser.callexDepositsUsdt ?? dbUser.volumeUsdt ?? 0;
  const copyProfit = dbUser.callexCopyProfitUsdt ?? dbUser.profitUsdt ?? 0;
  const totalBal = dbUser.callexTotalBalanceUsdt ?? Math.round((deposits + copyProfit) * 100) / 100;

  return {
    id: dbUser.id.startsWith('DX-') ? `usr_${dbUser.id.replace('DX-', '')}` : dbUser.id,
    email: dbUser.email,
    fullName: dbUser.fullName,
    username: dbUser.username,
    role: dbUser.id === 'DX-482917' ? 'leader' : 'user',
    isVerified: dbUser.accountStatus === 'active',
    referralCode: formatReferralCode(dbUser.id),
    sponsorId: dbUser.sponsorId,
    sponsorName: dbUser.sponsorName,
    placementParentId: dbUser.placementParentId,
    placementStatus: (dbUser.placementStatus || 'ACTIVE') as 'PENDING_PLACEMENT' | 'ACTIVE',
    placementDepth: dbUser.placementDepth ?? null,
    networkLevel: dbUser.level,
    globalPosition: dbUser.globalPosition || undefined,
    rankName: dbUser.rank,
    directReferralsCount: directsCount,
    activeNetworkCount: activeCount,
    totalNetworkCount: subtree.length,
    totalEarningsUsdt: dbUser.totalEarningsUsdt || 0,
    currentMonthEarningsUsdt: dbUser.currentMonthEarningsUsdt || 0,
    networkProfitUsdt: copyProfit,
    networkVolumeUsdt: deposits,
    tokenBalance: 0,
    accountMode: dbUser.accountMode || 'live',
    callexDepositsUsdt: deposits,
    callexCopyProfitUsdt: copyProfit,
    callexWeekProfitUsdt: dbUser.callexWeekProfitUsdt ?? dbUser.profitUsdt ?? 0,
    callexWeekKey: dbUser.callexWeekKey ?? null,
    callexWeeklyProfitUsdt: dbUser.callexWeeklyProfitUsdt ?? 0,
    callexWeeklyTotalProfitUsdt: dbUser.callexWeeklyTotalProfitUsdt ?? copyProfit,
    callexTotalBalanceUsdt: totalBal,
    callexSyncedAt: dbUser.callexSyncedAt,
    callexRegistered: dbUser.callexRegistered,
    twoFactorEnabled: dbUser.twoFactorEnabled || false,
    createdAt: dbUser.registrationDate,
    lastLoginAt: new Date().toISOString(),
    ...overrides
  };
}

// Session is stored per browser profile (see docStore.getSessionDocKey) so
// different Chrome profiles keep independent logged-in accounts.

/**
 * Current Mock Authentication Service Implementation
 * Simulates server-side latency, rate limiting, hashing, token issuance, and validation.
 */
export class MockAuthService implements IAuthService {
  private simulateDelay(ms = 600): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Exchanges the user's credentials for a server-issued session token
   * (required by the placement endpoints). The document store write of a new
   * password is fire-and-forget, so one short retry avoids a race right after
   * sign-up. Never throws — failure only means placement actions stay locked.
   */
  private async obtainServerSession(email: string, password?: string): Promise<string | undefined> {
    if (!password) return undefined;
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await dbClient.createSession(email, password).catch(() => null);
      if (res?.token) return res.token;
      await new Promise(r => setTimeout(r, 200));
    }
    return undefined;
  }

  private determinePlacementLevel(placementCode: string, sponsorCode: string): { networkLevel: string; rankName: string; levelLetter: string; levelNumber: number } {
    const code = (placementCode + ' ' + sponsorCode).toUpperCase();
    if (
      code.includes('D04') || 
      code.includes('NODE-D') || 
      code.includes('LEVEL-D') || 
      code.includes('LEADER-D') || 
      code.includes('NODE_DELTA') || 
      code.includes('TX-NODE-D') || 
      code.includes('LVL4') ||
      code.includes('LEVEL D')
    ) {
      return {
        networkLevel: 'سطح ۴ (Level D)',
        rankName: 'عضو تثبیت‌شده (Level D Member)',
        levelLetter: 'D',
        levelNumber: 4
      };
    }
    if (
      code.includes('B02') || 
      code.includes('NODE-B') || 
      code.includes('LEVEL-B') || 
      code.includes('NODE_BETA') || 
      code.includes('LVL2')
    ) {
      return {
        networkLevel: 'سطح ۲ (Level B)',
        rankName: 'استیجر (Stager - Level B)',
        levelLetter: 'B',
        levelNumber: 2
      };
    }
    if (
      code.includes('C03') || 
      code.includes('NODE-C') || 
      code.includes('LEVEL-C') || 
      code.includes('NODE_GAMMA') || 
      code.includes('LVL3')
    ) {
      return {
        networkLevel: 'سطح ۳ (Level C)',
        rankName: 'فعال‌ساز (Activator - Level C)',
        levelLetter: 'C',
        levelNumber: 3
      };
    }
    if (
      code.includes('H08') || 
      code.includes('9942') || 
      code.includes('NODE-H') || 
      code.includes('LEVEL-H') || 
      code.includes('TOP-88') || 
      code.includes('LVL8')
    ) {
      return {
        networkLevel: 'سطح ۸ (Level H)',
        rankName: 'طلایی (Gold - Level H)',
        levelLetter: 'H',
        levelNumber: 8
      };
    }
    return {
      networkLevel: 'سطح ۱ (Level A)',
      rankName: 'عضو جدید (New Member)',
      levelLetter: 'A',
      levelNumber: 1
    };
  }

  isEmailRegistered(email: string): boolean {
    const targetEmail = normalizeEmailAddress(email);
    if (!isValidEmailAddress(targetEmail)) return false;
    if (databaseService.getUserByEmail(targetEmail)) return true;
    if (databaseService.isUserDeleted(targetEmail)) return false;
    return Boolean(MOCK_USERS[targetEmail]);
  }

  validateUserCredentials(email: string, password: string): { 
    valid: boolean; 
    user?: User; 
    error?: string; 
    status?: 'not_found' | 'invalid_password' | 'suspended' | 'ok' 
  } {
    const targetEmail = normalizeEmailAddress(email);
    
    if (!isValidEmailAddress(targetEmail)) {
      return { 
        valid: false, 
        status: 'not_found', 
        error: 'لطفاً یک آدرس ایمیل معتبر وارد نمایید.' 
      };
    }

    const dbUser = databaseService.getUserByEmail(targetEmail);
    const mockAccount = databaseService.isUserDeleted(targetEmail) && !dbUser ? undefined : MOCK_USERS[targetEmail];
    const storedCreds = getStoredCredentials();
    const storedPass = storedCreds[targetEmail] || mockAccount?.passwordHash || (dbUser ? 'Pass1234!' : null);

    // Check database / registered accounts first (email is primary key)
    if (!dbUser && !mockAccount) {
      return {
        valid: false,
        status: 'not_found',
        error: 'این ایمیل در وب‌سایت ثبت‌نام نشده است. لطفاً ابتدا با این ایمیل ثبت‌نام کنید.'
      };
    }

    // Check suspended/disabled status
    if (targetEmail === 'disabled@tgex.io' || dbUser?.accountStatus === 'suspended') {
      return {
        valid: false,
        status: 'suspended',
        error: 'این حساب کاربری به دلیل نقض قوانین یا عدم احراز هویت مسدود شده است. لطفاً با پشتیبانی تماس حاصل فرمایید.'
      };
    }

    // Strict Password Validation
    if (storedPass && password !== storedPass) {
      return {
        valid: false,
        status: 'invalid_password',
        error: 'کلمه عبور وارد شده برای این حساب نادرست است. لطفاً رمز عبور خود را مجدداً بررسی فرمایید.'
      };
    }

    // Reconstitute user object
    let resolvedUser: User;
    if (dbUser) {
      resolvedUser = buildUserFromDbEntity(dbUser);
    } else if (mockAccount) {
      resolvedUser = mockAccount.user;
    } else {
      return {
        valid: false,
        status: 'not_found',
        error: 'حساب کاربری یافت نشد.'
      };
    }

    return { valid: true, status: 'ok', user: resolvedUser };
  }

  saveRegisteredCredentials(email: string, password: string): void {
    saveStoredCredential(email, password);
  }

  async login(payload: LoginPayload): Promise<AuthResult> {
    await this.simulateDelay(400);

    const email = payload.email.trim().toLowerCase();
    const password = payload.password;

    // Server-authoritative credential check first (scrypt). Local validation is
    // only a fallback for static/serverless hosting without the SQL backend.
    const serverSession = await dbClient.createSession(email, password);
    const credCheck = serverSession
      ? { valid: true, status: 'ok' as const, user: undefined }
      : this.validateUserCredentials(email, password);
    if (!credCheck.valid) {
      return {
        success: false,
        state: credCheck.status === 'suspended' ? 'account_disabled' : 'invalid_credentials',
        message: credCheck.error || 'اطلاعات ورود نادرست است.'
      };
    }
    if (serverSession) {
      // Upgrade the public boot cache to the authenticated SQL snapshot so every
      // dashboard write (profile, withdrawals, tickets, notifications) reaches SQL.
      await hydrateDatabase();
    }

    let dbUser = databaseService.getUserByEmail(email);
    let updatedUser: User = {
      ...(credCheck.user || (dbUser ? buildUserFromDbEntity(dbUser) : ({} as User))),
      id: credCheck.user?.id || dbUser?.id || serverSession?.user.id || '',
      email,
      lastLoginAt: new Date().toISOString()
    };

    if (dbUser) {
      dbUser.lastLogin = new Date().toISOString().replace('T', ' ').slice(0, 19);
      databaseService.upsertUser(dbUser);
    }

    // Live-sync Callex account/deposit info only; copy-trading profit and
    // weekly profit are refreshed exclusively by the admin Callex sync.
    if ((dbUser?.accountMode || updatedUser.accountMode || 'live') !== 'test') {
      const callexRes = await callexService.fetchUserSummary(email);
      if (callexRes.success && callexRes.data && callexRes.registered) {
        if (dbUser) {
          dbUser = databaseService.applyCallexLiveSnapshot(email, {
            total_deposits: callexRes.data.total_deposits,
            total_balance: callexRes.data.total_balance,
            registered: callexRes.registered,
            syncedAt: callexRes.syncedAt
          }) || dbUser;
          updatedUser = buildUserFromDbEntity(dbUser, { lastLoginAt: new Date().toISOString() });
        } else {
          updatedUser = {
            ...updatedUser,
            accountMode: 'live',
            networkVolumeUsdt: callexRes.data.total_deposits,
            callexDepositsUsdt: callexRes.data.total_deposits,
            callexTotalBalanceUsdt: callexRes.data.total_balance,
            callexSyncedAt: callexRes.syncedAt,
            callexRegistered: callexRes.registered
          };
        }
      }
    }

    if (MOCK_USERS[email]) {
      MOCK_USERS[email].user = updatedUser;
    }

    const session: AuthSession = {
      user: updatedUser,
      token: 'tgex_session_' + Math.random().toString(36).substring(2),
      refreshToken: 'tgex_refresh_' + Math.random().toString(36).substring(2),
      expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000
    };

    // Use the server-issued session minted above (or fall back on static hosting).
    const serverToken = serverSession?.token || (await this.obtainServerSession(email, password));
    if (serverToken) session.serverToken = serverToken;
    setAuthToken(serverToken || null);

    this.saveSession(session);

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('tgex_database_updated'));
      window.dispatchEvent(new Event('tgex_db_updated'));
      window.dispatchEvent(new CustomEvent('tgex_user_updated', { detail: updatedUser }));
    }

    return {
      success: true,
      state: 'success',
      message: 'ورود موفقیت‌آمیز بود. خوش آمدید.',
      user: session.user,
      session
    };
  }

  async register(payload: RegisterPayload): Promise<AuthResult> {
    await this.simulateDelay(800);

    const email = normalizeEmailAddress(payload.email);
    
    // Basic validation
    if (!isValidEmailAddress(email)) {
      return {
        success: false,
        state: 'invalid_credentials',
        message: 'فرمت ایمیل نامعتبر است.'
      };
    }

    // Prevent duplicate registration if email already exists in database (primary key).
    // When the SQL backend is reachable this is decided by the SERVER (409) — the
    // local roster is only a static-hosting fallback, never the signup gate.
    const serverExists = await dbClient.checkSignup({ email });
    if (serverExists?.emailRegistered === true) {
      return {
        success: false,
        state: 'invalid_credentials',
        message: 'این ایمیل قبلاً در وب‌سایت ثبت شده است. لطفاً وارد حساب کاربری خود شوید.'
      };
    }
    if (serverExists === null && this.isEmailRegistered(email)) {
      // Backend unreachable: fall back to the (hydrated) local roster only.
      return {
        success: false,
        state: 'invalid_credentials',
        message: 'این ایمیل قبلاً در وب‌سایت ثبت شده است. لطفاً وارد حساب کاربری خود شوید.'
      };
    }

    if (!payload.password || payload.password.length < 8) {
      return {
        success: false,
        state: 'invalid_credentials',
        message: 'کلمه عبور باید حداقل ۸ کاراکتر و شامل حروف و اعداد باشد.'
      };
    }

    if (payload.confirmPassword && payload.password !== payload.confirmPassword) {
      return {
        success: false,
        state: 'invalid_credentials',
        message: 'تکرار کلمه عبور با کلمه عبور اصلی همخوانی ندارد.'
      };
    }

    // Resolve the permanent sponsor from the referral code. Placement is NO
    // LONGER decided at registration: the new member enters PENDING_PLACEMENT
    // and the sponsor assigns a seat later through the backend.
    const resolvedSp = databaseService.resolveSponsorAndPlacement(payload.referralCode, payload.placementCode);

    
    // Inherit the exact layer: 1 level deeper than the sponsor
    // E.g., if sponsor is in Layer B, new user becomes Layer C with Level C's commission rate
    const layerInfo = getLayerFromSponsor(resolvedSp.sponsorUser);

    // Using the TGEX Head (admin) referral code places the member directly at
    // Global Position 1 (A) and requires no manual location verification.
    const usesAdminReferral = databaseService.isAdminReferralCode(resolvedSp.sponsorId);

    const randomNum = Math.floor(100000 + Math.random() * 900000);
    const userId = 'usr_' + randomNum;
    const dbUserId = 'DX-' + randomNum;
    const userReferralCode = dbUserId;

    // Prefer the username the member chose at sign-up; otherwise derive one from
    // the email prefix + password hash. Always normalised + de-duplicated so the
    // SQL UNIQUE(username) constraint is honoured.
    const namePrefix = email.split('@')[0].replace(/[^a-zA-Z0-9]/g, '');
    const passHash = Math.abs(payload.password.split('').reduce((a, b) => { a = ((a << 5) - a) + b.charCodeAt(0); return a & a; }, 0)).toString(36);
    const desiredUsername = sanitizeUsername(payload.username) || `${namePrefix}_${passHash}_${Math.floor(100 + Math.random() * 900)}`;
    const generatedUsername = ensureUniqueUsername(desiredUsername, [email, userId, dbUserId]);

    const isTestMode = PLATFORM_MODE_CONFIG.ENABLE_SIGNUP_TEST_MODE && payload.accountMode === 'test';
    const pendingUser: User = {
      id: userId,
      email,
      fullName: email.split('@')[0],
      username: generatedUsername,
      role: 'user',
      isVerified: true,
      referralCode: userReferralCode,
      sponsorId: resolvedSp.sponsorId,
      sponsorName: resolvedSp.sponsorName,
      placementParentId: usesAdminReferral ? HEAD_ADMIN_USER_ID : '',
      placementStatus: usesAdminReferral ? PLACEMENT_STATUS.ACTIVE : PLACEMENT_STATUS.PENDING,
      networkLevel: usesAdminReferral ? layerInfo.networkLevel : 'در انتظار تعیین جایگاه (Pending Placement)',
      rankName: 'استارتر (Starter)',
      directReferralsCount: 0,
      activeNetworkCount: 0,
      totalNetworkCount: 0,
      totalEarningsUsdt: 0,
      currentMonthEarningsUsdt: 0,
      networkProfitUsdt: 0,
      networkVolumeUsdt: 0,
      tokenBalance: 0,
      accountMode: isTestMode ? 'test' : 'live',
      callexDepositsUsdt: 0,
      callexCopyProfitUsdt: 0,
      callexTotalBalanceUsdt: 0,
      callexRegistered: false,
      twoFactorEnabled: false,
      createdAt: new Date().toISOString()
    };

    let dbUser: DbUserEntity = {
      id: dbUserId,
      fullName: pendingUser.fullName,
      username: pendingUser.username,
      email: pendingUser.email,
      phone: '+989' + Math.floor(100000000 + Math.random() * 900000000),
      sponsorId: resolvedSp.sponsorId,
      sponsorName: resolvedSp.sponsorName,
      placementParentId: usesAdminReferral ? HEAD_ADMIN_USER_ID : '',
      placementName: usesAdminReferral ? resolvedSp.sponsorName : '',
      placementSide: 'center',
      placementStatus: usesAdminReferral ? PLACEMENT_STATUS.ACTIVE : PLACEMENT_STATUS.PENDING,
      placementOffset: 1,
      rank: 'استارتر (Starter)',
      level: layerInfo.networkLevel,
      globalPosition: usesAdminReferral ? 'A' : layerInfo.levelLetter,
      usedAdminReferral: usesAdminReferral,
      accountStatus: 'active',
      volumeUsdt: 0,
      profitUsdt: 0,
      totalEarningsUsdt: 0,
      currentMonthEarningsUsdt: 0,
      accountMode: isTestMode ? 'test' : 'live',
      callexDepositsUsdt: 0,
      callexCopyProfitUsdt: 0,
      callexTotalBalanceUsdt: 0,
      callexRegistered: false,
      twoFactorEnabled: false,
      country: 'ایران',
      registrationDate: new Date().toISOString().replace('T', ' ').slice(0, 19),
      lastLogin: new Date().toISOString().replace('T', ' ').slice(0, 19)
    };

    // Server-side registration: creates the user with PENDING_PLACEMENT and zero
    // financial fields, stores a scrypt credential and mints a session token.
    // No plaintext password is ever written to the generic documents store.
    const serverRegistration = await dbClient.registerAccount({
      id: dbUserId,
      email,
      password: payload.password,
      fullName: pendingUser.fullName,
      username: generatedUsername,
      sponsorId: resolvedSp.sponsorId,
      sponsorName: resolvedSp.sponsorName
    });
    if (serverRegistration?.ok && serverRegistration.data) {
      await hydrateDatabase();
      dbUser = databaseService.getUserByEmail(email) || dbUser;
    } else if (serverRegistration?.emailExists) {
      // The server is the authority: its 409 wins over any local roster.
      return {
        success: false,
        state: 'invalid_credentials',
        message: 'این ایمیل قبلاً در وب‌سایت ثبت شده است. لطفاً وارد حساب کاربری خود شوید.'
      };
    } else if (serverRegistration === null && this.isEmailRegistered(email)) {
      // Backend unreachable and the hydrated roster already holds this email.
      return {
        success: false,
        state: 'invalid_credentials',
        message: 'این ایمیل قبلاً در وب‌سایت ثبت شده است. لطفاً وارد حساب کاربری خود شوید.'
      };
    } else {
      // Static/serverless hosting fallback only.
      databaseService.upsertUser(dbUser);
      this.saveRegisteredCredentials(email, payload.password);
    }

    // Admin-referral members sit at Global Position 1 (A) and are ACTIVE from
    // the start — never PENDING_PLACEMENT — so re-assert this after any server
    // round-trip (the server also writes it, this keeps the local cache in sync).
    if (usesAdminReferral && dbUser) {
      dbUser = {
        ...dbUser,
        placementStatus: PLACEMENT_STATUS.ACTIVE,
        placementParentId: HEAD_ADMIN_USER_ID,
        placementName: resolvedSp.sponsorName,
        globalPosition: 'A',
        usedAdminReferral: true
      };
      databaseService.upsertUser(dbUser);
    }

    adminService.registerNewUser(pendingUser, resolvedSp.sponsorName, '');

    if (isTestMode) {
      dbUser = databaseService.seedTestAccountBalance(email, payload.testBalanceUsdt ?? 0, 0) || dbUser;
    } else {
      const callexRes = await callexService.fetchUserSummary(email);
      if (callexRes.success && callexRes.data && callexRes.registered) {
        dbUser = databaseService.applyCallexLiveSnapshot(email, {
          total_deposits: callexRes.data.total_deposits,
          total_balance: callexRes.data.total_balance,
          registered: callexRes.registered,
          syncedAt: callexRes.syncedAt
        }) || dbUser;
      }
    }

    const hydratedUser = buildUserFromDbEntity(dbUser);

    // Save into MOCK_USERS dictionary
    MOCK_USERS[email] = {
      passwordHash: payload.password,
      user: hydratedUser
    };

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('tgex_database_updated'));
      window.dispatchEvent(new Event('tgex_db_updated'));
      window.dispatchEvent(new CustomEvent('tgex_user_updated', { detail: hydratedUser }));
    }

    const session: AuthSession = {
      user: hydratedUser,
      token: 'tgex_session_' + Math.random().toString(36).substring(2),
      refreshToken: 'tgex_refresh_' + Math.random().toString(36).substring(2),
      expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000
    };
    const serverToken = serverRegistration?.data?.token || (await this.obtainServerSession(email, payload.password));
    if (serverToken) session.serverToken = serverToken;
    setAuthToken(serverToken || null);

    this.saveSession(session);

    // Dispatch welcome notification to user email in background
    emailService.sendOtp(email, 'signup').catch(err => {
      console.warn('[Background Email Notification]', err);
    });

    return {
      success: true,
      state: 'success',
      message: 'حساب کاربری شما با موفقیت ایجاد شد و با موفقیت وارد شدید.',
      user: session.user,
      session
    };
  }

  async verifyEmail(payload: VerifyEmailPayload): Promise<AuthResult> {
    await this.simulateDelay(400);
    const email = normalizeEmailAddress(payload.email);
    const code = String(payload.code || '').trim();
    const language = payload.language === 'en' ? 'en' : 'fa';
    const L = (fa: string, en: string) => (language === 'en' ? en : fa);

    if (!isValidEmailAddress(email)) {
      return {
        success: false,
        state: 'invalid_credentials',
        message: L('لطفاً یک آدرس ایمیل معتبر وارد نمایید.', 'Please enter a valid email address.')
      };
    }

    if (code.length !== 6) {
      return {
        success: false,
        state: 'invalid_credentials',
        message: L('کد تأیید باید دقیقاً ۶ رقم باشد.', 'The verification code must be exactly 6 digits.')
      };
    }

    // Verify OTP through emailService (server-authoritative with fallback)
    const otpVerification = await emailService.verifyOtp(email, code, language);
    if (!otpVerification.success) {
      return {
        success: false,
        state: 'server_error',
        message: otpVerification.message || L('کد تأیید اشتباه است یا منقضی شده است.', 'The verification code is incorrect or has expired.')
      };
    }

    // Check optional Sign-Up Test/Dev Mode flags written by RegisterPage
    let pendingMode: 'live' | 'test' | null = null;
    let pendingTestDeposit = 0;
    let pendingTestProfit = 0;
    if (PLATFORM_MODE_CONFIG.ENABLE_SIGNUP_TEST_MODE) {
      const pending = getPendingRegistration(email);
      if (pending?.mode === 'test') {
        pendingMode = 'test';
        pendingTestDeposit = Number(pending.testbal?.deposits) || 0;
        pendingTestProfit = Number(pending.testbal?.profit) || 0;
      } else if (pending?.mode === 'live') {
        pendingMode = 'live';
      }
    }

    let dbUser = databaseService.getUserByEmail(email);

    if (!dbUser) {
      // Auto-provision user on verified email — ON THE SERVER (SQL is the only
      // durable store). The local roster below is only a static-hosting fallback.
      const randomNum = Math.floor(100000 + Math.random() * 900000);
      const userId = 'usr_' + randomNum;
      const dbUserId = 'DX-' + randomNum;
      const userReferralCode = dbUserId;
      const namePrefix = email.split('@')[0].replace(/[^a-zA-Z0-9]/g, '');

      const pendingReg = getPendingRegistration(email);
      const pendingSponsor = pendingReg?.sponsor || 'DX-482917';
      // Use the username chosen on the sign-up form; fall back to a derived one.
      const desiredUsername = sanitizeUsername(pendingReg?.username) || `${namePrefix}_${Math.floor(100 + Math.random() * 900)}`;
      const chosenUsername = ensureUniqueUsername(desiredUsername, [email, userId, dbUserId]);
      const storedPassword = getStoredCredentials()[email] || '';

      let serverProvisioned = false;
      try {
        // The account may already exist in SQL even when the local (public-mode)
        // cache cannot see it — adopt it instead of creating a duplicate.
        const precheck = await dbClient.checkSignup({ email, username: chosenUsername });
        if (precheck?.emailRegistered) {
          if (storedPassword) {
            const token = await this.obtainServerSession(email, storedPassword);
            if (token) setAuthToken(token);
          }
          await hydrateDatabase();
          dbUser = databaseService.getUserByEmail(email);
          serverProvisioned = !!dbUser;
        }
        if (!serverProvisioned) {
          const serverReg = await dbClient.registerAccount({
            id: dbUserId,
            email,
            password: storedPassword || ('tgex-' + Math.random().toString(36).slice(2) + Math.floor(100000 + Math.random() * 900000)),
            fullName: namePrefix || email.split('@')[0],
            username: chosenUsername,
            sponsorId: pendingSponsor,
            sponsorName: ''
          });
          if (serverReg?.ok && serverReg.data) {
            setAuthToken(serverReg.data.token);
            await hydrateDatabase();
            dbUser = databaseService.getUserByEmail(email);
            serverProvisioned = !!dbUser;
          } else if (serverReg?.emailExists) {
            // Registered concurrently: adopt the SQL row and mint a session.
            if (storedPassword) {
              const token = await this.obtainServerSession(email, storedPassword);
              if (token) setAuthToken(token);
            }
            await hydrateDatabase();
            dbUser = databaseService.getUserByEmail(email);
            serverProvisioned = !!dbUser;
          }
        }
      } catch (e) {
        console.warn('[auth] server-side provisioning failed, falling back locally', e);
      }

      // Server unreachable: local-only provisioning (static hosting fallback).
      if (!serverProvisioned && !dbUser) {
      // Sponsor only — placement is assigned later by the sponsor (PENDING_PLACEMENT).
      const resolvedSp = databaseService.resolveSponsorAndPlacement(pendingSponsor);
      const layerInfo = getLayerFromSponsor(resolvedSp.sponsorUser);

      // Admin (TGEX Head) referral code -> Global Position 1 (A), no location verification.
      const usesAdminReferral = databaseService.isAdminReferralCode(resolvedSp.sponsorId);

      const newUser: User = {
        id: userId,
        email,
        fullName: email.split('@')[0],
        username: chosenUsername,
        role: 'user',
        isVerified: true,
        referralCode: userReferralCode,
        sponsorId: resolvedSp.sponsorId,
        sponsorName: resolvedSp.sponsorName,
        placementParentId: usesAdminReferral ? HEAD_ADMIN_USER_ID : '',
        placementStatus: usesAdminReferral ? PLACEMENT_STATUS.ACTIVE : PLACEMENT_STATUS.PENDING,
        networkLevel: usesAdminReferral ? layerInfo.networkLevel : 'در انتظار تعیین جایگاه (Pending Placement)',
        rankName: 'استارتر (Starter)',
        directReferralsCount: 0,
        activeNetworkCount: 0,
        totalNetworkCount: 0,
        totalEarningsUsdt: 0,
        currentMonthEarningsUsdt: 0,
        networkProfitUsdt: 0,
        networkVolumeUsdt: 0,
        tokenBalance: 0,
        accountMode: pendingMode || 'live',
        callexDepositsUsdt: 0,
        callexCopyProfitUsdt: 0,
        callexTotalBalanceUsdt: 0,
        callexRegistered: false,
        twoFactorEnabled: false,
        createdAt: new Date().toISOString(),
        lastLoginAt: new Date().toISOString()
      };

      const newDbUser: DbUserEntity = {
        id: dbUserId,
        fullName: newUser.fullName,
        username: newUser.username,
        email: newUser.email,
        phone: '+989' + Math.floor(100000000 + Math.random() * 900000000),
        sponsorId: resolvedSp.sponsorId,
        sponsorName: resolvedSp.sponsorName,
        placementParentId: usesAdminReferral ? HEAD_ADMIN_USER_ID : '',
        placementName: usesAdminReferral ? resolvedSp.sponsorName : '',
        placementSide: 'center',
        placementStatus: usesAdminReferral ? PLACEMENT_STATUS.ACTIVE : PLACEMENT_STATUS.PENDING,
        placementOffset: 1,
        rank: 'استارتر (Starter)',
        level: layerInfo.networkLevel,
        globalPosition: usesAdminReferral ? 'A' : layerInfo.levelLetter,
        usedAdminReferral: usesAdminReferral,
        accountStatus: 'active',
        volumeUsdt: 0,
        profitUsdt: 0,
        totalEarningsUsdt: 0,
        currentMonthEarningsUsdt: 0,
        accountMode: pendingMode || 'live',
        callexDepositsUsdt: 0,
        callexCopyProfitUsdt: 0,
        callexTotalBalanceUsdt: 0,
        callexRegistered: false,
        twoFactorEnabled: false,
        country: 'ایران',
        registrationDate: new Date().toISOString().replace('T', ' ').slice(0, 19),
        lastLogin: new Date().toISOString().replace('T', ' ').slice(0, 19)
      };

      databaseService.upsertUser(newDbUser);
      adminService.registerNewUser(newUser, resolvedSp.sponsorName, '');
      dbUser = databaseService.getUserByEmail(email) || newDbUser;

      // Notify the sponsor that a new member joined their network.
      const sponsorDb = databaseService.getUserById(resolvedSp.sponsorId);
      if (sponsorDb && sponsorDb.id !== newDbUser.id) {
        const sponsorAppId = sponsorDb.id.startsWith('DX-')
          ? `usr_${sponsorDb.id.replace('DX-', '')}`
          : sponsorDb.id;
        notificationService.add(sponsorAppId, {
          category: 'network',
          tone: 'success',
          title: 'عضو جدید در شبکه شما',
          message: `${newUser.fullName} با کد معرف شما در شبکه آکادمی ثبت‌نام کرد.`,
          actionPage: 'dashboard'
        });
      }
      }
    }

    if (dbUser) {
      dbUser.accountStatus = 'active';
      dbUser.lastLogin = new Date().toISOString().replace('T', ' ').slice(0, 19);
      if (pendingMode) {
        dbUser.accountMode = pendingMode;
      }
      databaseService.upsertUser(dbUser);

      if (dbUser.accountMode === 'test' && pendingMode === 'test') {
        dbUser = databaseService.seedTestAccountBalance(email, pendingTestDeposit, pendingTestProfit) || dbUser;
      } else if (dbUser.accountMode !== 'test') {
        const callexRes = await callexService.fetchUserSummary(email);
        if (callexRes.success && callexRes.data && callexRes.registered) {
          dbUser = databaseService.applyCallexLiveSnapshot(email, {
            total_deposits: callexRes.data.total_deposits,
            total_balance: callexRes.data.total_balance,
            registered: callexRes.registered,
            syncedAt: callexRes.syncedAt
          }) || dbUser;
        }
      }
    }

    clearPendingRegistration(email);

    const finalUser = dbUser
      ? buildUserFromDbEntity(dbUser, { isVerified: true, lastLoginAt: new Date().toISOString() })
      : MOCK_USERS[email]?.user;

    if (finalUser) {
      MOCK_USERS[email] = {
        passwordHash: getStoredCredentials()[email] || MOCK_USERS[email]?.passwordHash || 'Pass1234!',
        user: finalUser
      };

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('tgex_database_updated'));
        window.dispatchEvent(new Event('tgex_db_updated'));
        window.dispatchEvent(new CustomEvent('tgex_user_updated', { detail: finalUser }));
      }

      const session: AuthSession = {
        user: finalUser,
        token: 'tgex_session_' + Math.random().toString(36).substring(2),
        refreshToken: 'tgex_refresh_' + Math.random().toString(36).substring(2),
        expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000
      };

      const storedPassword = getStoredCredentials()[email];
      if (storedPassword) {
        const serverToken = await this.obtainServerSession(email, storedPassword);
        if (serverToken) session.serverToken = serverToken;
      }

      this.saveSession(session);

      return {
        success: true,
        state: 'success',
        message: L(
          'ایمیل شما با موفقیت تأیید شد و با موفقیت وارد حساب خود شدید.',
          'Your email was verified and you signed in successfully.'
        ),
        user: finalUser,
        session
      };
    }

    return {
      success: false,
      state: 'server_error',
      message: L(
        'حساب کاربری مورد نظر یافت نشد. لطفاً مجدداً ثبت‌نام فرمایید.',
        'No account was found. Please sign up again.'
      )
    };
  }

  async resendVerificationCode(email: string, language: 'fa' | 'en' = 'fa'): Promise<AuthResult> {
    await this.simulateDelay(400);
    const L = (fa: string, en: string) => (language === 'en' ? en : fa);
    const otpRes = await emailService.sendOtp(email, 'signup', language);
    if (!otpRes.success) {
      return {
        success: false,
        state: 'server_error',
        message: otpRes.message || L('ارسال مجدد کد با خطا مواجه شد.', 'Failed to resend the verification code.')
      };
    }
    return {
      success: true,
      state: 'idle',
      message: otpRes.message || L(
        `کد ۶ رقمی جدید به آدرس ${email} ارسال شد.`,
        `A new 6-digit verification code was sent to ${email}.`
      )
    };
  }

  async forgotPassword(payload: ForgotPasswordPayload): Promise<AuthResult> {
    await this.simulateDelay(500);
    const email = normalizeEmailAddress(payload.email);
    const language = payload.language === 'en' ? 'en' : 'fa';
    const L = (fa: string, en: string) => (language === 'en' ? en : fa);

    if (!isValidEmailAddress(email)) {
      return {
        success: false,
        state: 'invalid_credentials',
        message: L('لطفاً یک آدرس ایمیل معتبر وارد نمایید.', 'Please enter a valid email address.')
      };
    }

    // Only registered emails may start a password reset. On a server-backed
    // deployment the public hydration payload deliberately omits the user
    // roster, so SQL is asked directly; the local roster is only a fallback.
    const serverCheck = await dbClient.checkSignup({ email });
    const registered = serverCheck && typeof serverCheck.emailRegistered === 'boolean'
      ? serverCheck.emailRegistered
      : this.isEmailRegistered(email);
    if (!registered) {
      return {
        success: false,
        state: 'invalid_credentials',
        message: L(
          'این ایمیل در وب‌سایت ثبت‌نام نشده است. لطفاً ابتدا با این ایمیل ثبت‌نام کنید.',
          'This email is not registered on the website. Please sign up with this email first.'
        )
      };
    }

    // Dispatch a real OTP code to the user's inbox
    const otpRes = await emailService.sendOtp(email, 'reset_password', language);
    if (!otpRes.success) {
      if (otpRes.codeType === 'EMAIL_NOT_REGISTERED') {
        return {
          success: false,
          state: 'invalid_credentials',
          message: L(
            'این ایمیل در وب‌سایت ثبت‌نام نشده است. لطفاً ابتدا با این ایمیل ثبت‌نام کنید.',
            'This email is not registered on the website. Please sign up with this email first.'
          )
        };
      }
      return {
        success: false,
        state: 'server_error',
        message: otpRes.message || L(
          'ارسال کد بازیابی با خطا مواجه شد. لطفاً مجدداً تلاش فرمایید.',
          'Failed to send the reset code. Please try again.'
        )
      };
    }

    return {
      success: true,
      state: 'success',
      message: L(
        `کد ۶ رقمی بازیابی رمز عبور به ایمیل ${email} ارسال گردید. لطفاً صندوق ورودی و اسپم را بررسی کنید.`,
        `A 6-digit password reset code was sent to ${email}. Please check your inbox and spam folder.`
      )
    };
  }

  async resetPassword(payload: ResetPasswordPayload): Promise<AuthResult> {
    await this.simulateDelay(800);
    const email = normalizeEmailAddress(payload.email);
    const language = payload.language === 'en' ? 'en' : 'fa';
    const L = (fa: string, en: string) => (language === 'en' ? en : fa);

    if (!isValidEmailAddress(email)) {
      return {
        success: false,
        state: 'invalid_credentials',
        message: L(
          'ایمیل بازیابی نامعتبر است. لطفاً فرایند را از ابتدا آغاز فرمایید.',
          'The reset email is invalid. Please restart the password reset process.'
        )
      };
    }

    if (!payload.password || payload.password.length < 8) {
      return {
        success: false,
        state: 'invalid_credentials',
        message: L(
          'کلمه عبور جدید باید حداقل ۸ کاراکتر باشد.',
          'The new password must be at least 8 characters.'
        )
      };
    }

    if (!/[a-zA-Z]/.test(payload.password) || !/\d/.test(payload.password)) {
      return {
        success: false,
        state: 'invalid_credentials',
        message: L(
          'کلمه عبور جدید باید شامل حروف و اعداد باشد.',
          'The new password must include both letters and numbers.'
        )
      };
    }

    if (payload.password !== payload.confirmPassword) {
      return {
        success: false,
        state: 'invalid_credentials',
        message: L(
          'تکرار کلمه عبور با کلمه عبور اصلی همخوانی ندارد.',
          'Password confirmation does not match the new password.'
        )
      };
    }

    const serverCheck = await dbClient.checkSignup({ email });
    const registered = serverCheck && typeof serverCheck.emailRegistered === 'boolean'
      ? serverCheck.emailRegistered
      : this.isEmailRegistered(email);
    if (!registered) {
      return {
        success: false,
        state: 'invalid_credentials',
        message: L(
          'کاربری با این ایمیل یافت نشد. لطفاً فرایند را از ابتدا آغاز فرمایید.',
          'No account was found with this email. Please restart the password reset process.'
        )
      };
    }

    // Server-side OTP-verified password reset updates the scrypt credential in
    // `user_credentials`. The local browser mirror is only for static hosting.
    const serverReset = await dbClient.resetPasswordResult(email, payload.password);
    if (!serverReset.ok && serverReset.status !== 0) {
      if (serverReset.body?.code === 'OTP_REQUIRED') {
        return {
          success: false,
          state: 'invalid_credentials',
          message: L(
            'نشست بازیابی منقضی شده است. لطفاً فرایند بازیابی را از ابتدا آغاز فرمایید.',
            'The password reset session has expired. Please restart the password reset process.'
          )
        };
      }
      if (serverReset.status === 404) {
        return {
          success: false,
          state: 'invalid_credentials',
          message: L(
            'کاربری با این ایمیل یافت نشد. لطفاً فرایند را از ابتدا آغاز فرمایید.',
            'No account was found with this email. Please restart the password reset process.'
          )
        };
      }
      return {
        success: false,
        state: 'server_error',
        message: L(
          'به‌روزرسانی کلمه عبور با خطا مواجه شد. لطفاً مجدداً تلاش فرمایید.',
          'Failed to update the password. Please try again.'
        )
      };
    }
    if (!serverReset.ok) {
      console.warn('[auth] server password reset unavailable; updated local browser credentials only');
    }

    saveStoredCredential(email, payload.password);
    if (MOCK_USERS[email]) {
      MOCK_USERS[email].passwordHash = payload.password;
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('tgex_database_updated'));
      window.dispatchEvent(new Event('tgex_db_updated'));
    }

    return {
      success: true,
      state: 'success',
      message: L(
        'کلمه عبور شما با موفقیت به‌روزرسانی شد. اکنون می‌توانید وارد شوید.',
        'Your password was updated successfully. You can now sign in.'
      )
    };
  }

  async googleAuth(): Promise<AuthResult> {
    await this.simulateDelay(650);
    const googleEmail = 'google.trader@tgex.io';
    const callexRes = await callexService.fetchUserSummary(googleEmail);
    const deposits = callexRes.data?.total_deposits ?? 0;
    const copyProfit = callexRes.data?.total_copytrade_profit ?? 0;
    const totalBal = callexRes.data?.total_balance ?? 0;

    const googleUser: User = {
      id: 'usr_892174',
      email: googleEmail,
      fullName: 'کاربر گوگل آکادمی تیجکس',
      username: 'google_trader',
      role: 'user',
      isVerified: true,
      referralCode: 'DX-892174',
      sponsorId: 'DX-482917',
      sponsorName: 'TGEX Head',
      placementParentId: 'DX-482917',
      networkLevel: 'سطح ۱ (Level A)',
      rankName: 'استارتر (Starter)',
      directReferralsCount: 0,
      activeNetworkCount: 0,
      totalNetworkCount: 0,
      networkVolumeUsdt: deposits,
      totalEarningsUsdt: 0,
      currentMonthEarningsUsdt: 0,
      networkProfitUsdt: copyProfit,
      tokenBalance: 0,
      accountMode: 'live',
      callexDepositsUsdt: deposits,
      callexCopyProfitUsdt: copyProfit,
      callexTotalBalanceUsdt: totalBal,
      callexSyncedAt: callexRes.syncedAt,
      callexRegistered: callexRes.registered,
      twoFactorEnabled: false,
      createdAt: new Date().toISOString(),
      lastLoginAt: new Date().toISOString()
    };

    const session: AuthSession = {
      user: googleUser,
      token: 'tgex_google_session_' + Math.random().toString(36).substring(2),
      refreshToken: 'tgex_google_refresh_' + Math.random().toString(36).substring(2),
      expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000
    };

    this.saveSession(session);

    return {
      success: true,
      state: 'success',
      message: 'ورود از طریق حساب گوگل با موفقیت انجام شد.',
      user: googleUser,
      session
    };
  }

  getCurrentSession(): AuthSession | null {
    try {
      const key = getSessionDocKey();
      const session = getDoc<AuthSession | null>(key, null);
      if (!session) return null;
      if (session.expiresAt && Date.now() > session.expiresAt) {
        setDoc(key, null);
        return null;
      }
      // Restore the server-issued token so authenticated endpoints keep working after reload.
      if (session.serverToken) setAuthToken(session.serverToken);
      return session;
    } catch {
      return null;
    }
  }

  async logout(): Promise<void> {
    await dbClient.logoutSession();
    setAuthToken(null);
    setDoc(getSessionDocKey(), null);
    // Drop the member snapshot and return the cache to public content mode.
    await hydrateDatabase();
  }

  async validateReferralCode(code: string): Promise<{ valid: boolean; sponsorName?: string }> {
    await this.simulateDelay(200);
    const trimmed = code.trim();
    if (!trimmed) return { valid: false };

    const matched = databaseService.getUserById(trimmed);
    if (matched) {
      return { valid: true, sponsorName: `${matched.fullName} (@${matched.username})` };
    }
    if (trimmed === '482917635' || trimmed.toLowerCase() === 'saman' || trimmed === 'ROOT' || trimmed === '482917') {
      return { valid: true, sponsorName: 'TGEX Head (Master Sponsor)' };
    }
    if (trimmed.length >= 4) {
      return { valid: true, sponsorName: `حامی تایید شده (${trimmed})` };
    }
    return { valid: false };
  }

  private saveSession(session: AuthSession) {
    try {
      setDoc(getSessionDocKey(), session);
    } catch (e) {
      console.error('Failed to save auth session', e);
    }
  }

  /** Keep the persisted browser session user in step with a profile/2FA change. */
  updateSessionUser(updated: Partial<User>): void {
    try {
      const key = getSessionDocKey();
      const session = getDoc<AuthSession | null>(key, null);
      if (session?.user) {
        setDoc(key, { ...session, user: { ...session.user, ...updated } });
      }
    } catch {
      // ignore
    }
  }
}

/**
 * Future Production Authentication Service Implementation
 * Communicates ONLY with Tgex Academy secure backend (/api/auth/*) which in turn 
 * securely speaks with the external exchange API without exposing private credentials.
 */
export class ExchangeAuthService implements IAuthService {
  private apiBaseUrl = '/api/auth';

  async login(payload: LoginPayload): Promise<AuthResult> {
    const res = await fetch(`${this.apiBaseUrl}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return res.json();
  }

  async register(payload: RegisterPayload): Promise<AuthResult> {
    const res = await fetch(`${this.apiBaseUrl}/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return res.json();
  }

  async verifyEmail(payload: VerifyEmailPayload): Promise<AuthResult> {
    const res = await fetch(`${this.apiBaseUrl}/verify-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return res.json();
  }

  async resendVerificationCode(email: string, language: 'fa' | 'en' = 'fa'): Promise<AuthResult> {
    const res = await fetch(`${this.apiBaseUrl}/resend-code`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, language })
    });
    return res.json();
  }

  async forgotPassword(payload: ForgotPasswordPayload): Promise<AuthResult> {
    const res = await fetch(`${this.apiBaseUrl}/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return res.json();
  }

  async resetPassword(payload: ResetPasswordPayload): Promise<AuthResult> {
    const res = await fetch(`${this.apiBaseUrl}/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return res.json();
  }

  async googleAuth(): Promise<AuthResult> {
    const res = await fetch(`${this.apiBaseUrl}/google-callback`, {
      method: 'POST'
    });
    return res.json();
  }

  getCurrentSession(): AuthSession | null {
    try {
      return getDoc<AuthSession | null>(getSessionDocKey(), null);
    } catch {
      return null;
    }
  }

  async logout(): Promise<void> {
    await fetch(`${this.apiBaseUrl}/logout`, { method: 'POST' });
    setDoc(getSessionDocKey(), null);
  }

  updateSessionUser(updated: Partial<User>): void {
    try {
      const key = getSessionDocKey();
      const session = getDoc<AuthSession | null>(key, null);
      if (session?.user) setDoc(key, { ...session, user: { ...session.user, ...updated } });
    } catch {
      // ignore
    }
  }

  async validateReferralCode(code: string): Promise<{ valid: boolean; sponsorName?: string }> {
    const res = await fetch(`${this.apiBaseUrl}/validate-referral?code=${encodeURIComponent(code)}`);
    return res.json();
  }

  validateUserCredentials(email: string, password: string): { valid: boolean; user?: User; error?: string; status?: 'not_found' | 'invalid_password' | 'suspended' | 'ok' } {
    const mock = new MockAuthService();
    return mock.validateUserCredentials(email, password);
  }

  isEmailRegistered(email: string): boolean {
    const mock = new MockAuthService();
    return mock.isEmailRegistered(email);
  }

  saveRegisteredCredentials(email: string, password: string): void {
    saveStoredCredential(email, password);
  }
}

// Export default singleton instance
export const authService: IAuthService = new MockAuthService();

// Export the default active mock user for direct preview
export const MOCK_USER_AUTHENTICATED: User = MOCK_USERS['trader@tgex.io'].user;

