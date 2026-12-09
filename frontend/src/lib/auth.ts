// frontend/src/lib/auth.ts
import { syncLangFromProfile, t, getLang, type LocaleCode } from './i18n.mts';
import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { resolveApiUrl } from './apiUrl';
import { createNativeAuth, type NativeLoginState } from './nativeAuth';
import {
  getLinkedProviders,
  mapSupabaseAuthError,
  normalizeEmail,
  resolveEmailRedirectUrl,
  type EmailRedirectKind,
} from './authErrors.mts';
import type { SupabaseClientLike, SupabaseSessionLike, SupabaseUserLike } from '../vite-env';

export interface KeySummaryDto {
  hint: string;
  updatedAt: string;
}

export interface MeProfile {
  id: string;
  email: string;
  displayName: string;
  role: string;
  storageProvider: 'supabase' | 'drive' | string;
  driveFolderId: string | null;
  takeUsedBytes: number;
  takeQuotaBytes: number;
  migratedLocalAt: string | null;
  keys: {
    notion: KeySummaryDto | null;
  };
  // M1-2a·M1-3b: 실제 티어(override 반영)·한도·크레딧 잔액. AI 분석 가능 여부는 limits.ai로만 판단한다
  tier: 'free' | 'pro' | 'pro_plus' | string;
  billingTier: string;
  tierOverrideUntil: string | null;
  limits: TierLimitsDto;
  usage: TierUsageDto;
  credits: { monthly: number; purchased: number };
  isCreator: boolean;
  creatorBadge: string | null;
  creatorBio: string;
  shareAutosync: boolean;
  sharePracticeLog: boolean;
  publicName: string | null;
  publicNameNextChangeAt: string | null;
  locale: LocaleCode | null;
}

export interface TierUsageDto {
  songs: number;
  categories: number;
  takeBytes: number;
  takeSongs: number;
  // NT-2a: NT-1 /me 사용량(TierService). 옛 서버 응답에도 깨지지 않게 모두 선택 칸
  noteFolders?: number;
  noteDocs?: number;
  noteFileBytes?: number;
  /** TAB 파일 + 노트 첨부(Supabase) 합산(NT-1 N5) */
  fileBytes?: number;
  /** LB-1 참조 폴더 수(user_pinned_folders) */
  pinnedFolders?: number;
}

export interface TierLimitsDto {
  songs: number | null;
  categories: number | null;
  takeBytes: number;
  takeSongs: number | null;
  takeDurationSec: number | null;
  drive: boolean;
  ai: boolean;
  communityWrite: boolean;
  // NT-2a: NT-1 노트 한도. null = 제한 없음(관리자), 0 = 만들 수 없음(무료 노트북)
  noteFolders?: number | null;
  noteDocs?: number | null;
  noteFiles?: boolean;
  fileBytes?: number | null;
  /** LB-1 참조 폴더 상한(무료 10 · 유료 50 · null = 제한 없음) */
  pinnedFolders?: number | null;
  /** SC-2: 악보 올리기(PLAYER `SCORES` 탭). free = false → 탭을 회색 처리 */
  scores?: boolean;
}

/** AI 영상 분석(노트·코드 진행)을 요청할 수 있는 계정인지 — 서버 /me limits.ai(무료 false, 유료 → 무료 유예 중은 true — M1-3e) */
export function canUseAi(me: MeProfile | null | undefined): boolean {
  return Boolean(me && me.limits && me.limits.ai);
}

export interface ProfilePatchInput {
  displayName?: string;
  storageProvider?: 'supabase' | 'drive';
  driveFolderId?: string | null;
  migratedLocalAt?: string | null;
  shareAutosync?: boolean;
  sharePracticeLog?: boolean;
  locale?: LocaleCode | null;
}

export interface AuthState {
  login?: NativeLoginState;
  configured: boolean;
  restored: boolean;
  session: SupabaseSessionLike | null;
  user: SupabaseUserLike | null;
  me: MeProfile | null;
  passwordResetRequestMode: boolean;
  recoveryMode: boolean;
  linkPasswordMode: boolean;
  linkedProviders: { email: boolean; google: boolean };
}

export interface ApiClientError extends Error {
  status?: number;
  code?: string;
  data?: unknown;
}

function createAuthModule() {
  const win: Record<string, any> = typeof window !== 'undefined' ? (window as any) : {};
  const cfg = win.ULEVELP_CONFIG || {};
  const supabaseUrl = String(cfg.supabaseUrl || '').trim().replace(/\/+$/, '');
  const supabaseAnonKey = String(cfg.supabaseAnonKey || '').trim();
  const native = Capacitor.isNativePlatform();

  let client: SupabaseClientLike | null = null;
  if (win.supabase && typeof win.supabase.createClient === 'function' && supabaseUrl && supabaseAnonKey) {
    client = win.supabase.createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        storageKey: 'ulp:auth',
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: !native,
      },
    });
  }

  let currentSession: SupabaseSessionLike | null = null;
  let currentMe: MeProfile | null = null;
  let lastFetchedUid: string | null = null;
  let passwordResetRequestMode = false;
  let recoveryMode = false;
  let linkPasswordMode = false;
  let signingOut = false;
  const emailSessionOperations = new Set<Promise<unknown>>();
  let emailSessionLogout: Promise<void> | null = null;
  let authGeneration = 0;
  let restored = !client;
  let profileSeq = 0;
  let profilePatchQueue: Promise<void> = Promise.resolve();
  const listeners = new Set<(state: AuthState) => void>();
  const nativeAuth = native && client ? createNativeAuth({
    client, supabaseUrl,
    changed: () => { queueMicrotask(notify); },
    authenticated: (session) => {
      // Only the current coordinator attempt can publish after serialized cleanup.
      if (emailSessionLogout) return;
      signingOut = false;
      acceptSession(session);
      notify();
      void fetchMe();
    },
  }) : null;

  function isConfigured(): boolean {
    return !!client;
  }

  function isEmbedded(): boolean {
    try {
      return typeof window !== 'undefined' && window.self !== window.top;
    } catch {
      return true;
    }
  }

  function stripHash(url?: string): string {
    const fallback = typeof location !== 'undefined' ? location.href : '';
    return String(url || fallback).split('#')[0];
  }

  function clearKeysCache(): void {
    try {
      localStorage.removeItem('ulp:keys');
    } catch {
      /* 저장 불가 무시 */
    }
  }

  function saveKeysCache(me: MeProfile | null): void {
    if (!me || !me.id) return;
    try {
      const payload = {
        uid: me.id,
        notion: me.keys && me.keys.notion ? me.keys.notion : null,
      };
      localStorage.setItem('ulp:keys', JSON.stringify(payload));
    } catch {
      /* 저장 불가 무시 */
    }
  }

  function computeInitial(user?: SupabaseUserLike | null, me?: MeProfile | null): string {
    const rawName = (
      (me && me.displayName) ||
      (user && user.user_metadata && (user.user_metadata.full_name || user.user_metadata.name)) ||
      (user && user.email ? user.email.split('@')[0] : '') ||
      ''
    ).trim();
    if (!rawName) return 'ME';
    if (/^[가-힣]/.test(rawName)) return rawName.slice(0, 2); // i18n-keep: 한글 이름 2자 추출 정규식(D5-2)
    const parts = rawName.split(/\s+/).filter(Boolean);
    if (parts.length >= 2 && /^[A-Za-z]/.test(parts[0]) && /^[A-Za-z]/.test(parts[1])) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return rawName.slice(0, 2).toUpperCase();
  }

  function getSnapshot(): AuthState {
    const user = currentSession ? currentSession.user : null;
    return {
      login: nativeAuth?.getState(),
      configured: isConfigured(),
      restored,
      session: currentSession,
      user,
      me: currentMe,
      passwordResetRequestMode,
      recoveryMode,
      linkPasswordMode,
      linkedProviders: getLinkedProviders(user),
    };
  }

  function notify(): void {
    const state = getSnapshot();
    listeners.forEach((fn) => {
      try {
        fn(state);
      } catch {
        /* 콜백 오류 격리 */
      }
    });
  }

  function acceptSession(session: SupabaseSessionLike | null): void {
    if ((currentSession?.user?.id ?? null) !== (session?.user?.id ?? null)) {
      authGeneration++;
      profileSeq++;
      profilePatchQueue = Promise.resolve();
      currentMe = null;
      lastFetchedUid = null;
      clearKeysCache();
      syncLangFromProfile(null);
    }
    currentSession = session;
  }

  function obsoleteRequest(): Error {
    const error = new Error('Profile request is no longer current');
    error.name = 'AbortError';
    return error;
  }

  function profileRequest() {
    const uid = currentSession?.user?.id;
    const generation = authGeneration;
    const seq = ++profileSeq;
    return { uid, valid: () => Boolean(uid && generation === authGeneration &&
      seq === profileSeq && uid === currentSession?.user?.id) };
  }

  async function getAccessToken(): Promise<string> {
    if (!client || signingOut || nativeAuth?.blocksSession()) return '';
    const generation = authGeneration;
    try {
      const { data } = await client.auth.getSession();
      if (generation !== authGeneration || signingOut || nativeAuth?.blocksSession()) return '';
      acceptSession(data?.session || null);
      return currentSession?.access_token || '';
    } catch {
      return generation === authGeneration && !signingOut && !nativeAuth?.blocksSession() ? currentSession?.access_token || '' : '';
    }
  }

  async function requestApi<T = any>(path: string, opts?: RequestInit, isCurrent?: () => boolean, expectedStatus?: number): Promise<T> {
    const options = opts || {};
    const generation = authGeneration, uid = currentSession?.user?.id ?? null;
    const valid = () => generation === authGeneration && uid === (currentSession?.user?.id ?? null);
    const token = await getAccessToken();
    if (!valid()) throw obsoleteRequest();
    if (isCurrent && !isCurrent()) throw obsoleteRequest();
    const headers: Record<string, string> = {};
    new Headers(options.headers).forEach((value, key) => { headers[key] = value; });
    if (token) { delete headers.authorization; headers.Authorization = 'Bearer ' + token; }
    if (options.body && typeof options.body === 'string' && !headers['content-type']) {
      headers['Content-Type'] = 'application/json; charset=utf-8';
    }
    if (!Object.keys(headers).some(key => key.toLowerCase() === 'accept-language')) headers['Accept-Language'] = getLang();
    const url = resolveApiUrl(path);
    let res: Response;
    try { res = await fetch(url, Object.assign({}, options, { headers })); }
    catch (error) { if (!valid()) throw obsoleteRequest(); throw error; }
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if (!valid()) throw obsoleteRequest();
    if (!res.ok) {
      const msg = (data && (data.message || data.error)) || t('auth.reqFailedStatus', { status: res.status });
      const err: ApiClientError = new Error(msg);
      err.status = res.status;
      err.code = data && data.code ? data.code : '';
      err.data = data;
      throw err;
    }
    if (expectedStatus !== undefined && res.status !== expectedStatus) throw new Error('Unexpected success status: ' + res.status);
    return data as T;
  }

  async function apiFetch<T = any>(path: string, opts?: RequestInit, expectedStatus?: number): Promise<T> {
    return requestApi<T>(path, opts, undefined, expectedStatus);
  }

  async function fetchMe(): Promise<MeProfile | null> {
    if (!currentSession || !currentSession.access_token) {
      currentMe = null;
      lastFetchedUid = null;
      clearKeysCache();
      syncLangFromProfile(null);
      notify();
      return null;
    }
    const request = profileRequest();
    const uid = request.uid;
    if (currentMe && uid && currentMe.id !== uid) {
      currentMe = null;
      clearKeysCache();
      syncLangFromProfile(null);
    }
    try {
      const me = await requestApi<MeProfile>('/api/v1/me', undefined, request.valid);
      if (!request.valid()) return null;
      if (me?.id !== uid) throw obsoleteRequest();
      syncLangFromProfile(me?.locale ?? null);
      currentMe = me;
      lastFetchedUid = uid || (me ? me.id : null);
      saveKeysCache(me);
      notify();
      return me;
    } catch {
      if (!request.valid()) return null;
      currentMe = null;
      lastFetchedUid = null;
      clearKeysCache();
      syncLangFromProfile(null);
      notify();
      return null;
    }
  }

  async function signIn(redirectTo?: string): Promise<void> {
    if (emailSessionLogout) await emailSessionLogout;
    if (isEmbedded()) {
      if (typeof window !== 'undefined' && typeof window.open === 'function') {
        window.open('settings.html#account', '_blank', 'noopener');
      }
      return;
    }
    if (!client) {
      throw new Error(t('auth.supabaseConfigReq'));
    }
    if (nativeAuth) {
      if (currentSession) return;
      try { await nativeAuth.signIn(); }
      catch (error) {
        const code = error instanceof Error && 'code' in error ? error.code : '';
        const message = code === 'NATIVE_AUTH_CANCELLED' ? t('auth.nativeCancelled')
          : code === 'NATIVE_AUTH_CONFIG' ? t('auth.nativeConfig')
          : code === 'NATIVE_AUTH_OPEN_FAILED' ? t('auth.nativeOpenFailed')
          : code === 'NATIVE_AUTH_CALLBACK_INVALID' ? t('auth.nativeCallbackInvalid')
          : t('auth.nativeExchangeFailed');
        throw Object.assign(new Error(message), { code });
      }
      return;
    }
    const target = stripHash(redirectTo);
    const { error } = await client.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: target },
    });
    if (error) throw error;
  }

  function readAuthModeFromUrl(): void {
    try {
      if (typeof location === 'undefined' || !location.search) return;
      const mode = new URLSearchParams(location.search).get('auth_mode');
      if (mode === 'reset_request' && !native) {
        passwordResetRequestMode = true;
      }
      if (mode === 'recovery') {
        recoveryMode = true;
        linkPasswordMode = false;
      } else if (mode === 'link_password') {
        linkPasswordMode = true;
        recoveryMode = false;
      }
    } catch {
      /* URL 파싱 불가 환경 무시 */
    }
  }

  function clearAuthModeFromUrl(): void {
    try {
      if (typeof location === 'undefined' || !location.href) return;
      const url = new URL(location.href);
      if (!url.searchParams.has('auth_mode')) return;
      url.searchParams.delete('auth_mode');
      if (typeof history !== 'undefined' && typeof history.replaceState === 'function') {
        history.replaceState(null, '', url.pathname + url.search + url.hash);
      }
    } catch {
      /* history API 미지원 환경 무시 */
    }
  }

  function resolveRedirect(kind: EmailRedirectKind): string {
    const locationOrigin = typeof location !== 'undefined' && location.origin ? location.origin : '';
    const apiBaseUrl = String(cfg.apiBaseUrl || '').trim() || undefined;
    return resolveEmailRedirectUrl(kind, {
      isNative: native,
      locationOrigin,
      apiBaseUrl,
    });
  }

  function assertEmailAuthReady(): SupabaseClientLike {
    if (!client) {
      throw Object.assign(new Error(t('auth.supabaseConfigReq')), { code: 'NOT_CONFIGURED' });
    }
    if (nativeAuth?.blocksSession()) {
      throw Object.assign(new Error('Native authentication is in progress'), { code: 'NATIVE_AUTH_BUSY' });
    }
    return client;
  }

  function trackEmailSession<T>(start: () => Promise<T>): Promise<T> {
    const operation = Promise.resolve().then(start).finally(() => {
      emailSessionOperations.delete(operation);
    });
    emailSessionOperations.add(operation);
    return operation;
  }

  async function signUpWithEmail(input: {
    email: string;
    password: string;
    displayName?: string;
  }): Promise<{ status: 'signed_in' | 'verify_sent' | 'already_registered' }> {
    if (emailSessionLogout) await emailSessionLogout;
    const c = assertEmailAuthReady();
    const email = normalizeEmail(input.email);
    const fullName = String(input.displayName || '').trim().slice(0, 100);
    const generation = authGeneration;
    const { data, error } = await trackEmailSession(() => c.auth.signUp({
      email,
      password: input.password,
      options: {
        emailRedirectTo: resolveRedirect('signup'),
        ...(fullName ? { data: { full_name: fullName } } : {}),
      },
    }));
    if (error) {
      const mapped = mapSupabaseAuthError(error);
      if (mapped.code === 'EMAIL_ALREADY_REGISTERED') {
        return { status: 'already_registered' };
      }
      throw error;
    }
    if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return { status: 'already_registered' };
    }
    if (data?.session) {
      if (generation !== authGeneration) return { status: 'signed_in' };
      signingOut = false;
      acceptSession(data.session);
      notify();
      await fetchMe();
      return { status: 'signed_in' };
    }
    return { status: 'verify_sent' };
  }

  async function signInWithEmail(input: { email: string; password: string }): Promise<void> {
    if (emailSessionLogout) await emailSessionLogout;
    const c = assertEmailAuthReady();
    const generation = authGeneration;
    const { data, error } = await trackEmailSession(() => c.auth.signInWithPassword({
      email: normalizeEmail(input.email),
      password: input.password,
    }));
    if (error) throw error;
    if (generation !== authGeneration) return;
    if (data?.session) {
      signingOut = false;
      acceptSession(data.session);
      notify();
      await fetchMe();
    }
  }

  async function requestPasswordReset(email: string): Promise<{ status: 'browser_handoff' | 'email_sent' }> {
    if (emailSessionLogout) await emailSessionLogout;
    const c = assertEmailAuthReady();
    if (native) {
      // Capacitor hands external top-level navigation to the OS. The browser
      // submitting the reset request must also hold the PKCE verifier.
      location.assign(resolveRedirect('reset_request'));
      return { status: 'browser_handoff' };
    }
    const { error } = await c.auth.resetPasswordForEmail(normalizeEmail(email), {
      redirectTo: resolveRedirect('recovery'),
    });
    if (error) throw error;
    return { status: 'email_sent' };
  }

  async function resendSignupEmail(email: string): Promise<void> {
    const c = assertEmailAuthReady();
    const { error } = await c.auth.resend({
      type: 'signup',
      email: normalizeEmail(email),
      options: {
        emailRedirectTo: resolveRedirect('signup'),
      },
    });
    if (error) throw error;
  }

  async function updatePassword(newPassword: string): Promise<void> {
    const c = assertEmailAuthReady();
    const generation = authGeneration;
    const { data, error } = await c.auth.updateUser({ password: newPassword });
    if (error) throw error;
    if (generation !== authGeneration) return;
    recoveryMode = false;
    linkPasswordMode = false;
    clearAuthModeFromUrl();
    if (data?.user && currentSession) {
      currentSession = { ...currentSession, user: data.user };
    }
    await getAccessToken();
    if (generation !== authGeneration) return;
    notify();
  }

  async function beginGoogleLinkPassword(): Promise<void> {
    if (isEmbedded()) {
      if (typeof window !== 'undefined' && typeof window.open === 'function') {
        window.open('settings.html#account', '_blank', 'noopener');
      }
      return;
    }
    const c = assertEmailAuthReady();
    const { error } = await c.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: resolveRedirect('link_password') },
    });
    if (error) throw error;
  }

  async function linkGoogleIdentity(): Promise<void> {
    const c = assertEmailAuthReady();
    if (typeof c.auth.linkIdentity !== 'function') {
      throw Object.assign(new Error('Account linking is not enabled'), { code: 'manual_linking_disabled' });
    }
    const { error } = await c.auth.linkIdentity({
      provider: 'google',
      options: { redirectTo: resolveRedirect('link_google') },
    });
    if (error) throw error;
  }

  function clearAuthMode(): void {
    passwordResetRequestMode = false;
    recoveryMode = false;
    linkPasswordMode = false;
    clearAuthModeFromUrl();
    notify();
  }

  async function signOut(): Promise<void> {
    if (emailSessionLogout) return emailSessionLogout;
    signingOut = true;
    authGeneration++;
    profileSeq++;
    profilePatchQueue = Promise.resolve();
    passwordResetRequestMode = false;
    recoveryMode = false;
    linkPasswordMode = false;
    clearKeysCache();
    try { localStorage.removeItem('ulp:recentSong'); } catch { /* 저장 불가 무시 */ } // lib/recentSongCache.mts: 홈 RECENT 캐시
    syncLangFromProfile(null);
    currentMe = null;
    currentSession = null;
    lastFetchedUid = null;
    const generation = authGeneration;
    if (emailSessionOperations.size) {
      // The SDK persists and publishes a session before its email operation resolves.
      emailSessionLogout = Promise.allSettled(emailSessionOperations)
        .then(() => finishSignOut(generation))
        .finally(() => { emailSessionLogout = null; });
    }
    notify();
    return emailSessionLogout ?? finishSignOut(generation);
  }

  async function finishSignOut(generation: number): Promise<void> {
    if (nativeAuth) {
      await nativeAuth.cancel();
    } else if (client) {
      try {
        await client.auth.signOut({ scope: 'local' });
      } catch {
        /* 네트워크 오류 무시 */
      }
    }
    // The SDK must read the stored session to revoke its refresh token first.
    if (generation === authGeneration) {
      signingOut = false;
      try {
        localStorage.removeItem('ulp:auth');
      } catch {
        /* 저장 불가 무시 */
      }
    }
  }

  async function updateProfile(patch: ProfilePatchInput): Promise<MeProfile> {
    const generation = authGeneration;
    const uid = currentSession?.user?.id;
    const isSessionCurrent = () => Boolean(uid && generation === authGeneration && uid === currentSession?.user?.id);
    const pending = profilePatchQueue.then(async () => {
      // Independent settings writes must all reach the server, in order.
      if (!isSessionCurrent()) throw obsoleteRequest();
      const request = profileRequest();
      try {
        const updated = await requestApi<MeProfile>('/api/v1/me', {
          method: 'PATCH',
          body: JSON.stringify(patch || {}),
        }, request.valid);
        if (!request.valid() || updated?.id !== request.uid) throw obsoleteRequest();
        currentMe = updated;
        lastFetchedUid = updated.id;
        syncLangFromProfile(updated.locale ?? null);
        saveKeysCache(updated);
        notify();
        return updated;
      } catch (error) {
        if (!request.valid()) throw obsoleteRequest();
        throw error;
      }
    });
    // Release the queue after either outcome; the caller still receives the error.
    profilePatchQueue = pending.then(() => undefined, () => undefined);
    return pending;
  }

  async function deleteAccount(confirmText: string): Promise<{ ok: boolean }> {
    const res = await apiFetch<{ ok: boolean }>('/api/v1/me', {
      method: 'DELETE',
      body: JSON.stringify({ confirmText: String(confirmText || '') }),
    });
    await signOut();
    return res;
  }

  function onChange(fn: (state: AuthState) => void): () => void {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    try {
      fn(getSnapshot());
    } catch {
      /* 초기 콜백 오류 무시 */
    }
    return () => {
      listeners.delete(fn);
    };
  }

  async function init(): Promise<void> {
    readAuthModeFromUrl();
    if (!client) {
      notify();
      return;
    }
    client.auth.onAuthStateChange((event, session) => {
      if (emailSessionLogout || nativeAuth?.blocksSession() || (nativeAuth && signingOut)) return;
      const prevUid = currentSession && currentSession.user ? currentSession.user.id : null;
      const nextUid = session && session.user ? session.user.id : null;
      if (session) signingOut = false;
      if (event === 'PASSWORD_RECOVERY') {
        passwordResetRequestMode = false;
        recoveryMode = true;
        linkPasswordMode = false;
      }
      acceptSession(session || null);

      if (event === 'SIGNED_OUT' || !session) {
        currentMe = null;
        lastFetchedUid = null;
        recoveryMode = false;
        linkPasswordMode = false;
        clearKeysCache();
        syncLangFromProfile(null);
        notify();
        return;
      }

      if (prevUid && nextUid && prevUid !== nextUid) {
        currentMe = null;
        lastFetchedUid = null;
        clearKeysCache();
        syncLangFromProfile(null);
      }

      notify();

      const shouldFetch =
        event === 'USER_UPDATED' ||
        (event === 'SIGNED_IN' && (!currentMe || lastFetchedUid !== nextUid)) ||
        Boolean(nextUid && lastFetchedUid !== nextUid);

      if (shouldFetch) {
        void fetchMe();
      }
    });
    try {
      if (nativeAuth) await nativeAuth.ready;
      await getAccessToken();
    } catch {
      return;
    } finally {
      restored = true;
      notify();
    }
    if (currentSession) await fetchMe();
  }

  void init();

  return {
    isConfigured,
    isEmbedded,
    stripHash,
    getClient: () => client,
    getSession: () => currentSession,
    getSessionGeneration: () => authGeneration,
    getUser: () => (currentSession ? currentSession.user : null),
    getMe: () => currentMe,
    getAccessToken,
    apiFetch,
    fetchMe,
    signIn,
    signUpWithEmail,
    signInWithEmail,
    requestPasswordReset,
    resendSignupEmail,
    updatePassword,
    beginGoogleLinkPassword,
    linkGoogleIdentity,
    clearAuthMode,
    signOut,
    updateProfile,
    deleteAccount,
    clearKeysCache,
    computeInitial,
    getSnapshot,
    onChange,
  };
}

export const auth = createAuthModule();

if (typeof window !== 'undefined' && !window.ULAuth) {
  window.ULAuth = auth;
}

export function useAuth(): AuthState {
  const [state, setState] = useState<AuthState>(() => auth.getSnapshot());

  useEffect(() => {
    return auth.onChange((next) => {
      setState(next);
    });
  }, []);

  return state;
}

