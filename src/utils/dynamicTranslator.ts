import type { LanguageCode } from '../types/erp';
import { translateOffline, translateRemainingLatin } from './offlineTranslator';

export const TRANSLATION_CACHE_KEY = 'priya_erp_tr_cache_v2';
const LEGACY_TRANSLATION_CACHE_KEY = 'priya_erp_tr_cache_v1';
export const MAX_CLIENT_CACHE_ENTRIES = 1500;
export const MAX_CLIENT_BATCH_SIZE = 50;
const PUBLIC_SUB_BATCH_SIZE = 10;
const BATCH_DELAY_MS = 60;
const NETWORK_TIMEOUT_MS = 5000;
const ONLINE_UPGRADE_COOLDOWN_MS = 30_000;

type TargetLang = 'hi' | 'gu';
type Listener = () => void;

const memoryCache = new Map<string, string>();
const offlineFallbackKeys = new Set<string>();
const upgradeAttemptedUntil = new Map<string, number>();
const inFlightKeys = new Set<string>();
const pendingQueues: Record<TargetLang, Set<string>> = {
  hi: new Set<string>(),
  gu: new Set<string>(),
};
const flushTimers: Record<TargetLang, ReturnType<typeof setTimeout> | null> = {
  hi: null,
  gu: null,
};
const listeners = new Set<Listener>();
let storageHydrated = false;
let apiEndpointUnavailable = false;

export function buildCacheKey(lang: TargetLang, text: string): string {
  return `${lang}:${text}`;
}

export function normalizeTranslatableText(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw.trim();
}

/**
 * Returns true when a string does not benefit from translation (empty,
 * pure numbers/phone/currency, email addresses, or ticket/SKU codes).
 */
export function shouldSkipTranslation(raw: string | null | undefined): boolean {
  const text = normalizeTranslatableText(raw);
  if (!text) return true;
  // No alphabetic letters in any script (digits, currency, phone numbers, punctuation)
  if (!/\p{L}/u.test(text)) return true;
  // Email addresses should remain intact
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return true;
  // Ticket / invoice / SKU codes such as CMP-103, INV-2026-1001, RO-MEM-75
  if (/^[A-Z0-9][A-Z0-9_./-]*\d[A-Z0-9_./-]*$/.test(text)) return true;
  return false;
}

export function chunkTextsForBatch(
  texts: string[],
  maxBatchSize: number = MAX_CLIENT_BATCH_SIZE
): string[][] {
  const safeMax = Math.max(1, Math.floor(maxBatchSize));
  const chunks: string[][] = [];
  for (let i = 0; i < texts.length; i += safeMax) {
    chunks.push(texts.slice(i, i + safeMax));
  }
  return chunks;
}

function hydrateCacheOnce(): void {
  if (storageHydrated) return;
  storageHydrated = true;
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const raw =
      window.localStorage.getItem(TRANSLATION_CACHE_KEY) ||
      window.localStorage.getItem(LEGACY_TRANSLATION_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim()) {
        memoryCache.set(k, v);
      }
    }
  } catch {
    // Ignore corrupt or inaccessible storage
  }
}

function persistCache(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    // Enforce LRU-like cap by keeping the newest entries
    while (memoryCache.size > MAX_CLIENT_CACHE_ENTRIES) {
      const oldestKey = memoryCache.keys().next().value;
      if (!oldestKey) break;
      memoryCache.delete(oldestKey);
      offlineFallbackKeys.delete(oldestKey);
    }
    const obj: Record<string, string> = {};
    for (const [k, v] of memoryCache.entries()) {
      // Do not permanently save rough offline fallbacks so online translations
      // can cleanly replace them on next app launch if needed.
      if (!offlineFallbackKeys.has(k)) {
        obj[k] = v;
      }
    }
    window.localStorage.setItem(TRANSLATION_CACHE_KEY, JSON.stringify(obj));
  } catch {
    // Ignore quota or storage errors
  }
}

function notifyListeners(): void {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // Keep other subscribers running
    }
  }
}

export function subscribeTranslationUpdates(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function clearInMemoryTranslationCache(): void {
  memoryCache.clear();
  offlineFallbackKeys.clear();
  upgradeAttemptedUntil.clear();
  inFlightKeys.clear();
  pendingQueues.hi.clear();
  pendingQueues.gu.clear();
  for (const lang of ['hi', 'gu'] as const) {
    const timer = flushTimers[lang];
    if (timer) {
      clearTimeout(timer);
      flushTimers[lang] = null;
    }
  }
  storageHydrated = false;
  apiEndpointUnavailable = false;
  notifyListeners();
}

export function getCachedTranslation(lang: LanguageCode, rawText: string | null | undefined): string | null {
  const text = normalizeTranslatableText(rawText);
  if (!text) return '';
  if (lang === 'en' || shouldSkipTranslation(text)) return text;
  hydrateCacheOnce();
  const cached = memoryCache.get(buildCacheKey(lang, text));
  return cached ?? null;
}

export function setCachedTranslation(lang: TargetLang, original: string, translated: string): void {
  hydrateCacheOnce();
  const cleanOriginal = normalizeTranslatableText(original);
  const cleanTranslated = normalizeTranslatableText(translated);
  if (!cleanOriginal || !cleanTranslated) return;
  const key = buildCacheKey(lang, cleanOriginal);
  offlineFallbackKeys.delete(key);
  memoryCache.delete(key);
  memoryCache.set(key, cleanTranslated);
  persistCache();
}

function isStaticOrNativeRuntime(): boolean {
  if (apiEndpointUnavailable) return true;
  if (typeof window === 'undefined') return false;
  try {
    const win = window as unknown as {
      Capacitor?: { isNativePlatform?: () => boolean };
    };
    if (win.Capacitor?.isNativePlatform?.() === true) {
      return true;
    }
    const protocol = window.location?.protocol || '';
    if (protocol === 'file:' || protocol === 'capacitor:' || protocol === 'app:') {
      return true;
    }
    const hostname = window.location?.hostname || '';
    if (hostname.endsWith('.github.io')) {
      return true;
    }
  } catch {
    // Ignore access errors
  }
  return false;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number = NETWORK_TIMEOUT_MS
): Promise<Response> {
  if (typeof AbortController === 'undefined') {
    return fetch(url, init);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function translateViaApiEndpoint(lang: TargetLang, batch: string[]): Promise<string[] | null> {
  if (isStaticOrNativeRuntime()) return null;

  try {
    const res = await fetchWithTimeout('/api/translate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        targetLang: lang,
        texts: batch,
      }),
    });

    if (res.status === 404 || res.status === 405 || res.status === 501) {
      apiEndpointUnavailable = true;
      return null;
    }

    if (!res.ok) {
      return null;
    }

    const data = (await res.json()) as { translations?: unknown };
    if (!Array.isArray(data.translations) || data.translations.length !== batch.length) {
      return null;
    }

    return data.translations.map((item, idx) =>
      typeof item === 'string' && item.trim() ? item.trim() : batch[idx]
    );
  } catch {
    return null;
  }
}

function parsePublicTranslatePayload(payload: unknown): string | null {
  if (!Array.isArray(payload) || !Array.isArray(payload[0])) return null;
  const segments = payload[0] as unknown[];
  const combined = segments
    .map((seg) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
    .join('')
    .trim();
  return combined || null;
}

async function translateSingleViaPublicEndpoint(lang: TargetLang, text: string): Promise<string | null> {
  const url =
    `https://translate.googleapis.com/translate_a/single` +
    `?client=gtx&sl=auto&tl=${lang}&dt=t&q=${encodeURIComponent(text)}`;
  try {
    const res = await fetchWithTimeout(url, { method: 'GET' });
    if (!res.ok) return null;
    const payload = (await res.json()) as unknown;
    const rawTranslated = parsePublicTranslatePayload(payload);
    if (!rawTranslated) return null;
    return translateRemainingLatin(lang, rawTranslated);
  } catch {
    return null;
  }
}

async function translateBatchViaPublicEndpoint(lang: TargetLang, batch: string[]): Promise<(string | null)[]> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return batch.map(() => null);
  }

  const results: (string | null)[] = new Array(batch.length).fill(null);
  const subBatches = chunkTextsForBatch(batch, PUBLIC_SUB_BATCH_SIZE);
  const SEPARATOR = '\n[[7492]]\n';

  let offset = 0;
  for (const sub of subBatches) {
    let subResolved = false;

    // Fast path: attempt joined batch when texts don't contain the delimiter
    if (sub.length > 1 && sub.every((t) => !t.includes('[[7492]]'))) {
      const joined = sub.join(SEPARATOR);
      const url =
        `https://translate.googleapis.com/translate_a/single` +
        `?client=gtx&sl=auto&tl=${lang}&dt=t&q=${encodeURIComponent(joined)}`;
      try {
        const res = await fetchWithTimeout(url, { method: 'GET' });
        if (res.ok) {
          const payload = (await res.json()) as unknown;
          const combined = parsePublicTranslatePayload(payload);
          if (combined) {
            const parts = combined.split(/\s*\[\[\s*7492\s*\]\]\s*/);
            if (parts.length === sub.length && parts.every((p) => p.trim().length > 0)) {
              for (let j = 0; j < sub.length; j += 1) {
                results[offset + j] = translateRemainingLatin(lang, parts[j].trim());
              }
              subResolved = true;
            }
          }
        }
      } catch {
        // Fall through to per-item or offline fallback
      }
    }

    if (!subResolved) {
      // Translate items in small parallel slices (max 4 at once)
      const sliceSize = 4;
      for (let i = 0; i < sub.length; i += sliceSize) {
        const group = sub.slice(i, i + sliceSize);
        const groupResults = await Promise.all(
          group.map((item) => translateSingleViaPublicEndpoint(lang, item))
        );
        for (let g = 0; g < groupResults.length; g += 1) {
          results[offset + i + g] = groupResults[g];
        }
      }
    }

    offset += sub.length;
  }

  return results;
}

async function dispatchBatch(lang: TargetLang, batch: string[]): Promise<void> {
  if (batch.length === 0) return;
  const keys = batch.map((text) => buildCacheKey(lang, text));
  keys.forEach((k) => inFlightKeys.add(k));

  try {
    // Stage 1: Express /api/translate (Gemini server endpoint in AI Studio / Node server)
    const apiTranslations = await translateViaApiEndpoint(lang, batch);
    if (apiTranslations) {
      let updated = false;
      for (let i = 0; i < batch.length; i += 1) {
        const key = keys[i];
        const translated = apiTranslations[i];
        if (translated && translated.trim()) {
          offlineFallbackKeys.delete(key);
          upgradeAttemptedUntil.delete(key);
          memoryCache.delete(key);
          memoryCache.set(key, translated.trim());
          updated = true;
        }
      }
      if (updated) {
        persistCache();
        notifyListeners();
      }
      return;
    }

    // Stage 2: Public HTTPS translation fallback + Hinglish/Gujlish post-processing
    // (used automatically inside standalone Android APK, Windows desktop app, and GitHub Pages)
    const publicTranslations = await translateBatchViaPublicEndpoint(lang, batch);

    let updated = false;
    let shouldPersist = false;
    for (let i = 0; i < batch.length; i += 1) {
      const key = keys[i];
      const original = batch[i];
      const publicHit = publicTranslations[i];

      if (publicHit && publicHit.trim() && publicHit.trim() !== original) {
        offlineFallbackKeys.delete(key);
        upgradeAttemptedUntil.delete(key);
        memoryCache.delete(key);
        memoryCache.set(key, publicHit.trim());
        updated = true;
        shouldPersist = true;
      } else {
        // Stage 3: Pure offline dictionary + phonetic Gujarati/Hindi transliterator
        const offlineHit = translateOffline(lang, original);
        if (offlineHit && offlineHit.trim()) {
          offlineFallbackKeys.add(key);
          upgradeAttemptedUntil.set(key, Date.now() + ONLINE_UPGRADE_COOLDOWN_MS);
          memoryCache.delete(key);
          memoryCache.set(key, offlineHit.trim());
          updated = true;
        }
      }
    }

    if (shouldPersist) {
      persistCache();
    }
    if (updated) {
      notifyListeners();
    }
  } finally {
    keys.forEach((k) => inFlightKeys.delete(k));
  }
}

export function flushPendingQueue(lang: TargetLang): void {
  flushTimers[lang] = null;
  const queue = pendingQueues[lang];
  if (queue.size === 0) return;
  const allTexts = Array.from(queue);
  queue.clear();

  const chunks = chunkTextsForBatch(allTexts, MAX_CLIENT_BATCH_SIZE);
  for (const chunk of chunks) {
    void dispatchBatch(lang, chunk);
  }
}

export function requestDynamicTranslation(lang: LanguageCode, rawText: string | null | undefined): void {
  if (lang !== 'hi' && lang !== 'gu') return;
  const text = normalizeTranslatableText(rawText);
  if (!text || shouldSkipTranslation(text)) return;

  hydrateCacheOnce();
  const key = buildCacheKey(lang, text);
  if (inFlightKeys.has(key)) return;

  if (memoryCache.has(key)) {
    // Allow periodic background upgrade of offline-only translations when online
    if (!offlineFallbackKeys.has(key)) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const cooldown = upgradeAttemptedUntil.get(key) ?? 0;
    if (Date.now() < cooldown) return;
  }

  pendingQueues[lang].add(text);
  if (!flushTimers[lang]) {
    flushTimers[lang] = setTimeout(() => {
      flushPendingQueue(lang);
    }, BATCH_DELAY_MS);
  }
}

export function prefetchDynamicTranslations(
  lang: LanguageCode,
  rawTexts: readonly (string | null | undefined)[]
): void {
  if (lang !== 'hi' && lang !== 'gu') return;
  for (const raw of rawTexts) {
    requestDynamicTranslation(lang, raw);
  }
}
