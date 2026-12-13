import type { LanguageCode } from '../types/erp';

export const TRANSLATION_CACHE_KEY = 'priya_erp_tr_cache_v1';
export const MAX_CLIENT_CACHE_ENTRIES = 1500;
export const MAX_CLIENT_BATCH_SIZE = 50;
const BATCH_DELAY_MS = 60;
const FAILURE_COOLDOWN_MS = 15_000;

type TargetLang = 'hi' | 'gu';
type Listener = () => void;

const memoryCache = new Map<string, string>();
const inFlightKeys = new Set<string>();
const failedUntil = new Map<string, number>();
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
    const raw = window.localStorage.getItem(TRANSLATION_CACHE_KEY);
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
    }
    const obj: Record<string, string> = {};
    for (const [k, v] of memoryCache.entries()) {
      obj[k] = v;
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

const retryAttempts = new Map<string, number>();
const retryTimers = new Set<ReturnType<typeof setTimeout>>();
const MAX_CLIENT_RETRIES = 3;

function scheduleRetryBatch(lang: TargetLang, batch: string[]): void {
  const retryable: string[] = [];
  let maxDelay = 1500;
  for (const text of batch) {
    const key = buildCacheKey(lang, text);
    const nextAttempt = (retryAttempts.get(key) || 0) + 1;
    if (nextAttempt <= MAX_CLIENT_RETRIES) {
      retryAttempts.set(key, nextAttempt);
      retryable.push(text);
      maxDelay = Math.max(maxDelay, nextAttempt * 1800);
    } else {
      failedUntil.set(key, Date.now() + FAILURE_COOLDOWN_MS);
    }
  }
  if (retryable.length === 0) return;

  const timer = setTimeout(() => {
    retryTimers.delete(timer);
    for (const text of retryable) {
      const key = buildCacheKey(lang, text);
      if (!memoryCache.has(key) && !inFlightKeys.has(key)) {
        pendingQueues[lang].add(text);
      }
    }
    if (pendingQueues[lang].size > 0 && !flushTimers[lang]) {
      flushTimers[lang] = setTimeout(() => flushPendingQueue(lang), BATCH_DELAY_MS);
    }
  }, maxDelay);
  retryTimers.add(timer);
}

export function clearInMemoryTranslationCache(): void {
  memoryCache.clear();
  inFlightKeys.clear();
  failedUntil.clear();
  retryAttempts.clear();
  for (const t of retryTimers) {
    clearTimeout(t);
  }
  retryTimers.clear();
  pendingQueues.hi.clear();
  pendingQueues.gu.clear();
  storageHydrated = false;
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
  memoryCache.delete(key);
  memoryCache.set(key, cleanTranslated);
  persistCache();
}

async function dispatchBatch(lang: TargetLang, batch: string[]): Promise<void> {
  if (batch.length === 0) return;
  const keys = batch.map((text) => buildCacheKey(lang, text));
  keys.forEach((k) => inFlightKeys.add(k));

  let succeeded = false;
  try {
    const res = await fetch('/api/translate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        targetLang: lang,
        texts: batch,
      }),
    });

    if (!res.ok) {
      return;
    }

    const data = (await res.json()) as { translations?: unknown };
    if (!Array.isArray(data.translations) || data.translations.length !== batch.length) {
      return;
    }

    let updated = false;
    for (let i = 0; i < batch.length; i += 1) {
      const translated = data.translations[i];
      const key = keys[i];
      failedUntil.delete(key);
      retryAttempts.delete(key);
      if (typeof translated === 'string' && translated.trim()) {
        memoryCache.delete(key);
        memoryCache.set(key, translated.trim());
        updated = true;
      }
    }

    succeeded = true;
    if (updated) {
      persistCache();
      notifyListeners();
    }
  } catch {
    succeeded = false;
  } finally {
    keys.forEach((k) => inFlightKeys.delete(k));
    if (!succeeded) {
      scheduleRetryBatch(lang, batch);
    }
  }
}

function flushPendingQueue(lang: TargetLang): void {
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
  if (memoryCache.has(key) || inFlightKeys.has(key)) return;

  const cooldownExpiry = failedUntil.get(key);
  if (cooldownExpiry && Date.now() < cooldownExpiry) return;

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
