const languagePair = {sourceLanguage: "en", targetLanguage: "vi"} as const;
const cacheKey = "vietnews.translation.en-vi.v1";
const maxEntries = 200;
const encoder = new TextEncoder();
const byteLength = (value: string) => encoder.encode(value).length;

interface NativeTranslator {
  translate(text: string, options: {signal: AbortSignal}): Promise<string>;
  destroy(): void;
}
interface NativeFactory {
  availability(pair: typeof languagePair): Promise<string>;
  create(options: typeof languagePair & {signal: AbortSignal; monitor?: (events: EventTarget) => void}): Promise<NativeTranslator>;
}

function nativeFactory() {
  return (window as Window & {Translator?: NativeFactory}).Translator;
}

export async function canInstallLanguagePack() {
  const state = await nativeFactory()?.availability(languagePair);
  return state === "downloadable" || state === "downloading";
}

export async function installLanguagePack(signal: AbortSignal, onProgress: (percent: number) => void) {
  const factory = nativeFactory();
  if (!factory) throw new Error("Native translation unavailable");
  const session = await factory.create({...languagePair, signal, monitor(events) {
    events.addEventListener("downloadprogress", event => onProgress(Math.round((event as ProgressEvent).loaded * 100)));
  }});
  session.destroy();
}

let cache: Map<string, string> | undefined;
let retryAfter = 0;

function segments() {
  if (!cache) {
    cache = new Map();
    try {
      const entries: unknown = JSON.parse(sessionStorage.getItem(cacheKey) || "[]");
      if (Array.isArray(entries)) {
        for (const pair of entries.slice(-maxEntries)) {
          if (Array.isArray(pair) && pair.length === 2 && pair.every(v => typeof v === "string" && v.trim())) {
            cache.set(pair[0], pair[1]);
          }
        }
      }
    } catch { /* In-memory translations also work when storage is unavailable. */ }
  }
  return cache;
}

export function cachedTranslation(title: string, brief: string) {
  const texts = segments();
  const translatedTitle = texts.get(title);
  const translatedBrief = brief ? texts.get(brief) : "";
  return translatedTitle && translatedBrief !== undefined ? {title: translatedTitle, brief: translatedBrief} : null;
}

function remember(source: string, target: string) {
  const texts = segments();
  texts.set(source, target);
  if (texts.size > maxEntries) texts.delete(texts.keys().next().value!);
  try { sessionStorage.setItem(cacheKey, JSON.stringify(Array.from(texts))); } catch { /* Use memory. */ }
}

// MyMemory accepts at most 500 UTF-8 bytes per request. Prefer whole words.
export function translationChunks(text: string) {
  const chunks: string[] = [];
  let remaining = text.trim();
  while (byteLength(remaining) > 500) {
    let bytes = 0, end = 0, lastSpace = 0;
    for (const char of remaining) {
      bytes += byteLength(char);
      if (bytes > 500) break;
      end += char.length;
      if (/\s/u.test(char)) lastSpace = end;
    }
    const cut = lastSpace || end;
    chunks.push(remaining.slice(0, cut).trim());
    remaining = remaining.slice(cut).trimStart();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

export class TranslationQuotaError extends Error {}

async function translateOnline(text: string, signal: AbortSignal) {
  if (Date.now() < retryAfter) throw new TranslationQuotaError();
  const parts: string[] = [];
  for (const chunk of translationChunks(text)) {
    const query = new URLSearchParams({q: chunk, langpair: "en|vi", mt: "1"});
    const res = await fetch("https://api.mymemory.translated.net/get?" + query, {
      signal, credentials: "omit", referrerPolicy: "no-referrer",
    });
    if (!res.ok && res.status !== 429) throw new Error("Translation service unavailable");
    const data = res.ok ? await res.json() : null;
    if (res.status === 429 || data?.quotaFinished || Number(data?.responseStatus) === 429) {
      const seconds = Number(res.headers.get("Retry-After"));
      retryAfter = Date.now() + (seconds > 0 ? seconds : 60) * 1000;
      throw new TranslationQuotaError();
    }
    const result = data?.responseData?.translatedText;
    if (Number(data?.responseStatus) !== 200 || typeof result !== "string" || !result.trim()) {
      throw new Error("Invalid translation response");
    }
    const decoder = document.createElement("textarea");
    parts.push(result.replace(/&(?:#[0-9]+|#x[0-9a-f]+|[a-z]+);/gi, entity => {
      decoder.innerHTML = entity;
      return decoder.value;
    }).trim());
  }
  return parts.join(" ");
}

export async function translateCard(title: string, brief: string, signal: AbortSignal) {
  const texts = segments();
  const missing: string[] = [];
  for (const text of new Set([title, brief])) {
    if (!text) continue;
    const saved = texts.get(text);
    if (saved) {
      texts.delete(text);
      texts.set(text, saved);
    } else missing.push(text);
  }
  if (missing.length) {
    const factory = nativeFactory();
    let native: NativeTranslator | undefined;
    try {
      if (factory && await factory.availability(languagePair) === "available") {
        native = await factory.create({...languagePair, signal});
        for (const text of missing) {
          const result = (await native.translate(text, {signal})).trim();
          if (!result) break;
          remember(text, result);
        }
      }
    } catch { /* An unavailable language pack can use the online provider. */ }
    finally { native?.destroy(); }
    for (const text of missing) {
      if (signal.aborted) throw new DOMException("Translation cancelled", "AbortError");
      if (!segments().has(text)) remember(text, await translateOnline(text, signal));
    }
  }
  const translated = cachedTranslation(title, brief);
  if (!translated) throw new Error("Incomplete translation");
  return translated;
}

export function translatedArticleUrl(sourceUrl: string) {
  return "https://translate.google.com/translate?" + new URLSearchParams({sl: "en", tl: "vi", hl: "vi", u: sourceUrl});
}
