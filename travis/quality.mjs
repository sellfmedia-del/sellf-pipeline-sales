import { originClaim } from '../api/travis-us.js';

export const trim = (s, n = 300) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, n) : '');
export const key = (s) =>
  trim(s)
    .normalize('NFKD')
    .toLowerCase()
    .replace(/ı/g, 'i')
    .replace(/[^\p{L}\p{N}]/gu, '');
export const domainOf = (s) =>
  trim(s)
    .toLowerCase()
    .replace(/^www\./, '');
export function canonical(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return '';
    u.hash = '';
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|gclid|fbclid)/i.test(k)) u.searchParams.delete(k);
    return u.href;
  } catch {
    return '';
  }
}

const day = 86400000;
export function fresh(raw) {
  const date = Date.parse(raw);
  return Number.isFinite(date) && date >= Date.now() - 30 * day && date <= Date.now();
}
const commercial =
  /ajans|ihracat|tedarik|atandı|atanması|yatırım|lansman|genişle|yeni pazar|pazarlama|satış kanal|açılış|bayi|e-?ticaret|dönüşüm|growth|launch|appoint|expand|expansion|partner|agency|acquisition|invest|funding|distribut|wholesale|new market|e-?commerce|retail|pitch|rfp|ceo|cmo|crm/i;
export const potential = (row) => commercial.test(row.title + ' ' + row.content);
export function selectSources(rows, seen) {
  const unique = new Map();
  for (const row of rows) {
    const url = canonical(row.url);
    if (!url || !fresh(row.published_date) || seen.has(url) || unique.has(url)) continue;
    const content = trim(row.content || row.snippet, 1800),
      title = trim(row.title, 180);
    if ((content + title).length < 35) continue;
    unique.set(url, {
      url,
      title,
      content,
      source_type: row.source_type,
      published_date: new Date(row.published_date).toISOString().slice(0, 10),
    });
  }
  // Round-robin across publishers, giving commercial headlines priority.
  const hosts = new Map();
  for (const row of [...unique.values()].sort((a, b) => Number(potential(b)) - Number(potential(a)))) {
    const host = new URL(row.url).hostname;
    if (!hosts.has(host)) hosts.set(host, []);
    hosts.get(host).push(row);
  }
  const result = [];
  for (let i = 0; i < 30; i++) for (const group of hosts.values()) if (group[i]) result.push(group[i]);
  return result.slice(0, 150);
}

const territory = {
  TR: /Türkiye|Turkey|Turkish|Türk|İstanbul|Ankara|İzmir|Istanbul/i,
  UK: /\b(UK|United Kingdom|Britain|British|England|Scotland|Wales|London|Manchester|Birmingham|Edinburgh|Cardiff|Belfast)\b/i,
};
export const weights = [30, 25, 20, 15, 10];
export function classify(points) {
  if (
    !Array.isArray(points) ||
    points.length !== weights.length ||
    !weights.every((max, i) => Number.isInteger(points[i]) && points[i] >= 0 && points[i] <= max)
  )
    return null;
  const score = points.reduce((sum, n) => sum + n, 0);
  return { score, required: score >= 85 ? 2 : score >= 70 ? 1 : 0 };
}
function supported(quote, body) {
  return (
    typeof quote === 'string' &&
    quote.trim().length >= 12 &&
    quote.length <= 350 &&
    trim(body, 8000).toLowerCase().includes(trim(quote, 350).toLowerCase())
  );
}
export function shortlist(picks, rows, known) {
  const result = [],
    brands = new Set(known);
  for (const p of picks) {
    if (!p || !Number.isInteger(p.index) || !rows[p.index]) continue;
    const company = trim(p.company, 100),
      domain = domainOf(p.domain),
      row = rows[p.index];
    if (
      key(company).length < 2 ||
      !key(row.title + ' ' + row.content).includes(key(company)) ||
      !/^(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$/.test(domain) ||
      brands.has(key(company)) ||
      brands.has(domain)
    )
      continue;
    brands.add(key(company));
    brands.add(domain);
    result.push({ company, domain, row });
    if (result.length === 6) break;
  }
  return result;
}

// Require verbatim, dated evidence, a matching first-party website and a separate
// geographic check. Never turn a model's inferred spend into a stated fact.
export function qualify(verdict, item, country) {
  const rank = classify(verdict?.points);
  if (
    !item ||
    !rank ||
    rank.score < 50 ||
    verdict.country !== country ||
    !['medium', 'high'].includes(verdict.confidence) ||
    verdict.match !== true
  )
    return null;
  const { row, company, domain, site } = item;
  const source = row.title + ' ' + row.content;
  if (
    !fresh(row.published_date) ||
    !key(site).includes(key(company)) ||
    !key(source).includes(key(company)) ||
    !supported(verdict.fact, source)
  )
    return null;
  const place = verdict.geography;
  if (!supported(place, site) && !supported(place, source)) return null;
  if (country === 'US' ? !originClaim(place) : !territory[country]?.test(place)) return null;
  const geographicSource = supported(place, site) ? item.siteUrl || 'https://' + domain + '/' : row.url;
  const fields = ['signal', 'need', 'why', 'timing', 'risk', 'role', 'approach', 'capacity'];
  if (!fields.every((k) => trim(verdict[k], 500).length >= 3)) return null;
  if (verdict.points[2] > 0 && !supported(verdict.scale, site) && !supported(verdict.scale, source))
    return null;
  if (verdict.points[0] < 15 || verdict.points[1] < 13 || verdict.points[4] < 5) return null;
  const proof = [{ url: row.url, title: row.title, fact: trim(verdict.fact, 350) }];
  if (geographicSource !== row.url)
    proof.push({ url: geographicSource, title: company, fact: trim(place, 350) });
  else if (place !== verdict.fact) proof[0].fact += ' · ' + trim(place, 350);
  return {
    company,
    domain,
    country,
    ...rank,
    points: verdict.points,
    confidence: verdict.confidence,
    proof,
    source: row.source_type,
    date: row.published_date,
    signal: trim(verdict.signal, 500),
    need: trim(verdict.need, 500),
    why: trim(verdict.why, 500),
    timing: trim(verdict.timing, 500),
    risk: trim(verdict.risk, 500),
    role: trim(verdict.role, 500),
    approach: trim(verdict.approach, 500),
    capacity: trim(verdict.capacity, 500),
  };
}

export function outcomes(leads, interactions, columns, country) {
  const stages = new Map(columns.map((c) => [c.id, c.title]));
  const activity = new Map(interactions.map((i) => [i.lead_id, trim(i.type, 36)]));
  const stats = {},
    rejected = [];
  for (const lead of leads.filter((l) => l.country === country)) {
    const outcome = lead.review_status === 'rejected' ? 'Ret' : stages.get(lead.col_id);
    if (outcome) stats[outcome] = (stats[outcome] || 0) + 1;
    if (activity.has(lead.id)) {
      const label = 'Etkileşim ' + activity.get(lead.id);
      stats[label] = (stats[label] || 0) + 1;
    }
    if (outcome === 'Ret' && lead.review_reason && rejected.length < 8)
      rejected.push(trim(lead.review_reason, 120).replace(/\S+@\S+|\+?[\d ()-]{8,}/g, '…'));
  }
  return { stats, rejected };
}
