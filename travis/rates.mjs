// Only official, public bulletins. A quote is never taken from the browser or
// another member's editable run history. The budget is pinned once per run.
const day = 86400000;
const tcmb = 'https://www.tcmb.gov.tr/kurlar/';
const ecb = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml';

function current(date, now) {
  const stamp = Date.parse(date + 'T00:00:00Z');
  return Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0, 10) === date &&
    stamp <= now && now - stamp <= 5 * day;
}

function quote(source, date, price, now) {
  if (!current(date, now)) throw Error('Kur güncel değil');
  // Same conservative 35% margin and minimum as the original TCMB budget.
  const rate = Math.max(70, Math.ceil(price * 1.35));
  if (!Number.isFinite(price) || price <= 0 || !Number.isSafeInteger(rate))
    throw Error('Kur doğrulanamadı');
  return { source, date, rate };
}

function tcmbQuote(xml, now, expected) {
  const date = xml.match(/<Tarih_Date\b[^>]*\bTarih="(\d{2})\.(\d{2})\.(\d{4})"/);
  const records = [...xml.matchAll(/<Currency\b[^>]*\bCurrencyCode="USD"[^>]*>([\s\S]*?)<\/Currency>/g)];
  if (!date || records.length !== 1 || !xml.includes('</Tarih_Date>')) throw Error('Geçersiz TCMB bülteni');
  const iso = [date[3], date[2], date[1]].join('-');
  if (expected && iso !== expected) throw Error('Bülten tarihi uyuşmuyor');
  const prices = [...records[0][1].matchAll(/<ForexSelling>\s*(\d+(?:\.\d+)?)\s*<\/ForexSelling>/g)];
  if (prices.length !== 1) throw Error('USD satış kuru bulunamadı');
  return quote(expected ? 'TCMB arşivi' : 'TCMB', iso, Number(prices[0][1]), now);
}

export function bufferedRate(xml, now = Date.now()) {
  return tcmbQuote(xml, now).rate;
}

function ecbQuote(xml, now) {
  const dates = [...xml.matchAll(/<Cube\s+time=['"](\d{4}-\d\d-\d\d)['"]\s*>/g)];
  if (dates.length !== 1) throw Error('Geçersiz ECB bülteni');
  const block = xml.slice(dates[0].index).match(/^<Cube[^>]*>([\s\S]*?)<\/Cube>/)?.[1];
  if (!block) throw Error('Eksik ECB bülteni');
  const rows = [...block.matchAll(/<Cube\s+currency=['"](USD|TRY)['"]\s+rate=['"](\d+(?:\.\d+)?)['"]\s*\/>/g)];
  if (rows.length !== 2 || rows[0][1] === rows[1][1]) throw Error('Eksik çapraz kur');
  const values = Object.fromEntries(rows.map(([, code, value]) => [code, Number(value)]));
  return quote('ECB', dates[0][1], values.TRY / values.USD, now);
}

function previousWeekday(now) {
  const date = new Date(now);
  do date.setUTCDate(date.getUTCDate() - 1);
  while ([0, 6].includes(date.getUTCDay()));
  return date.toISOString().slice(0, 10);
}

// A slow TCMB request gets a second, independent path. Share in-flight reads
// only, and keep the last validated quote local to this server instance.
export function createRateReader({ request = (...args) => fetch(...args), clock = Date.now, delay = 1800 } = {}) {
  let last, pending;
  async function read() {
    const controller = new AbortController();
    async function xml(url, timeout) {
      const response = await request(url, {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(timeout)]),
        redirect: 'error',
        cache: 'no-store',
      });
      if (!response.ok) throw Error('Bülten alınamadı');
      return response.text();
    }
    const primary = xml(tcmb + 'today.xml', 12000).then(body => tcmbQuote(body, clock()));
    let timer;
    const backup = new Promise(resolve => {
      timer = setTimeout(resolve, delay);
      primary.catch(() => resolve());
    }).then(async () => {
      if (controller.signal.aborted) throw Error('Kur alındı');
      return ecbQuote(await xml(ecb, 9500), clock());
    });
    let value;
    try {
      value = await Promise.any([primary, backup]);
    } catch {
      const now = clock();
      if (last && current(last.date, now) && now >= last.checked && now - last.checked <= day)
        return { ...last.value, cached: true };
      // Cold function instances have no in-memory quote. Try one fixed archive
      // address and require its publication date to match the requested day.
      const expected = previousWeekday(now);
      const [y,m,d] = expected.split('-');
      try {
        value = tcmbQuote(await xml(tcmb + y + m + '/' + d + m + y + '.xml', 8000), clock(), expected);
      } catch {
        throw Object.assign(Error('Güncel USD/TL kuru doğrulanamadı'), { code: 'TRAVIS_RATE_UNAVAILABLE' });
      }
    } finally {
      clearTimeout(timer);
      controller.abort();
    }
    last = { value: Object.freeze(value), date: value.date, checked: clock() };
    return last.value;
  }
  return () => {
    if (!pending) pending = read().finally(() => { pending = null; });
    return pending;
  };
}

export const rateQuote = createRateReader();
