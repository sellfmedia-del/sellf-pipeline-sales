// Per-run incremental spend. The Apollo subscription is metered separately.
// Integer micro-USD. Round each reservation UP to whole kuruş before dispatch.
// Gemini 3.5 Flash-Lite: 40k/2.2k @ $0.30/$2.50 per M; Sonnet 5:
// 12k/3.6k @ $2/$10 per M. No tool calls, automatic retries or caching.
export const LIMIT = 1000;
export const prices = Object.freeze({
  news: 16000,
  direct: 16000,
  linkedin: 20000,
  gemini: 17500,
  claude: 60000,
  recheck: 13000, // Same Sonnet, at most 2500 input and 800 output tokens.
});
const day = 86400000;
export function bufferedRate(xml, now = Date.now()) {
  const date = xml.match(/Tarih="(\d{2})\.(\d{2})\.(\d{4})"/);
  const usd = xml.match(/<Currency\b[^>]*CurrencyCode="USD"[^>]*>([\s\S]*?)<\/Currency>/)?.[1];
  const rate = Number(usd?.match(/<ForexSelling>([\d.]+)<\/ForexSelling>/)?.[1]);
  if (!date || !Number.isFinite(rate) || rate <= 0) throw Error('Kur doğrulanamadı');
  const age = now - Date.UTC(+date[3], +date[2] - 1, +date[1]);
  if (age < -day || age > 5 * day) throw Error('Kur güncel değil');
  // Allow for tax, settlement spread and intra-day changes.
  return Math.max(70, Math.ceil(rate * 1.35));
}

export async function rateToday() {
  const response = await fetch('https://www.tcmb.gov.tr/kurlar/today.xml', {
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw Error('TCMB kuru alınamadı');
  return bufferedRate(await response.text());
}

export function ledger(rate, reserved = {}) {
  if (!Number.isSafeInteger(rate) || rate < 70) throw Error('Kur geçersiz');
  const cost = (key) => Math.ceil((prices[key] * rate) / 10000);
  const booked = { ...reserved };
  for (const [k, v] of Object.entries(booked))
    if (!Object.hasOwn(prices, k) || !Number.isSafeInteger(v) || v !== cost(k))
      throw Error('Bütçe kaydı geçersiz');
  const total = () => Object.values(booked).reduce((a, b) => a + b, 0);
  if (total() > LIMIT) throw Error('Bütçe aşıldı');
  return {
    reserve(key) {
      if (!Object.hasOwn(prices, key) || Object.hasOwn(booked, key))
        throw Error('Yinelenen veya bilinmeyen işlem');
      if (key === 'recheck' && (!booked.claude || !booked.gemini)) return false;
      const pending = ['gemini', 'claude'].filter((k) => k !== key && !Object.hasOwn(booked, k));
      const required = [key, ...pending].reduce((sum, k) => sum + cost(k), total());
      if (required > LIMIT) return false;
      booked[key] = cost(key);
      return true;
    },
    snapshot: () => ({ rate, reserved: { ...booked }, kurus: total(), limit: LIMIT }),
  };
}

// The UTF-8 ceiling is intentionally conservative for text-only requests.
// Leave headroom for provider formatting. Count APIs independently check the prompt.
export function boundedText(text, maxBytes) {
  if (typeof text !== 'string' || !text.trim() || Buffer.byteLength(text) > maxBytes)
    throw Error('İstek boyutu sınırı aşıldı');
  return text;
}
export function counted(n, max) {
  if (!Number.isSafeInteger(n) || n < 1 || n > max) throw Error('Token sınırı doğrulanamadı');
}
