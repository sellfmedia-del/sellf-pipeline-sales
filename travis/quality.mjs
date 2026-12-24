import {validProfileProof} from './company-profiles.mjs';
import { hasUSStatement } from './market.mjs';
import { directoryEntry, eventText, excludedSource, excludedBuyer, signals, signalRank } from './signals.mjs';
import { originClaim } from './origin.cjs';

import { canonical, domainOf, key, plain, trim } from './source-text.mjs';
import { liveEvidence, scaleProof, campaignProof } from './site-audit.mjs';
export { canonical, domainOf, key, plain, trim };

const day = 86400000;
export function fresh(raw) {
  const date = Date.parse(raw);
  return Number.isFinite(date) && date >= Date.now() - 30 * day && date <= Date.now();
}
// A publisher name, a sector or an executive title alone is not a buying signal.
const action = /\b(?:launch(?:es|ed|ing)?|relaunch(?:es|ed)?|expand(?:s|ed|ing)?|expansion|appoint(?:s|ed|ment)?|opens?|opened|opening|enters?|partners with|raises|secures funding|rolls out|lands at|new (?:retail|store|outlet|market|channel|distributor|cmo|ceo)|agency (?:review|search|pitch)|seeks (?:an? )?agency|rfp)\b|yeni (?:mağaza|pazar|ürün|kanal|yatırım)|ajans aray|ihale aç|atandı|yatırım (?:aldı|yaptı)|lansman|genişle|açılış|hizmete aç|ihracata baş|iş birliği imzala/iu;
const roundup = /^(?:in review|editors.? (?:picks|top reads)|how to|why |what |the year in|this week in|top \d+|nasıl )/iu;
export function potential(row) {
  if (directoryEntry(row)) return false;
  const title = eventText(plain(row.title));
  const body = eventText(plain(row.content)).replace(/^[^:]{1,45}:\s+/, '');
  return !roundup.test(title) && (signals(row).length > 0 || action.test(title) || action.test(body.slice(0, 320)));
}
export function opportunityCount(rows) {
  return new Set(rows.filter(potential).map(r => key(r.source_type === 'linkedin_post' ? r.content : r.title))).size;
}
export function selectSources(rows, seen, country) {
  const unique = new Map();
  for (const row of rows) {
    const url = canonical(row.url);
    if (!url || !fresh(row.published_date) || seen.has(url) || unique.has(url)) continue;
    const content = trim(plain(row.content || row.snippet), 1800),
      title = trim(plain(row.title), 180);
    if ((content + title).length < 35) continue;
    if (excludedSource({title, content, url}, country)) continue;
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
  for (const row of [...unique.values()].sort((a,b) => signalRank(b) - signalRank(a) || Number(potential(b)) - Number(potential(a)))) {
    const host = new URL(row.url).hostname;
    if (!hosts.has(host)) hosts.set(host, []);
    hosts.get(host).push(row);
  }
  const result = [];
  for (let i = 0; i < 30; i++) for (const group of hosts.values()) if (group[i]) result.push(group[i]);
  return result.slice(0, 150);
}

export const territory = {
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
export function shortlist(picks, rows, known, onSkip = () => {}) {
  const result = [],
    brands = new Set(known);
  for (const p of picks) {
    if (!p || !Number.isInteger(p.index) || !rows[p.index]) continue;
    const company = trim(p.company, 100),
      domain = domainOf(p.domain),
      row = rows[p.index];
    let reason;
    if (key(company).length < 2 || !key(row.title + ' ' + row.content).includes(key(company)))
      reason = 'Haber metninde marka adı doğrulanamadı';
    else if (excludedBuyer(company, domain)) reason = 'Özel sektör alıcı markası değil';
    else if (brands.has(key(company)) || brands.has(domain))
      reason = 'Mevcut veya tekrarlanan marka';
    else if (!/^(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$/.test(domain))
      reason = 'Resmî alan adı eksik veya geçersiz';
    if (reason) {
      onSkip({ company, row }, reason);
      continue;
    }
    brands.add(key(company));
    brands.add(domain);
    result.push({ company, domain, row });
    if (result.length === 10) break;
  }
  return result;
}

// Require verbatim, dated evidence, a matching first-party website and a separate
// geographic check. Never turn a model's inferred spend into a stated fact.
export function qualify(verdict, item, country, reject = () => null) {
  if (!verdict || !item) return reject('Model kararı eksik', true);
  if (verdict.country !== country) return reject('Hedef ülke uyuşmuyor');
  if (verdict.match !== true) return reject('Model eşleşmeyi reddetti · ' + (trim(verdict.risk, 120) || 'Gerekçe yok'));
  if (!['medium', 'high'].includes(verdict.confidence)) return reject('Güven düzeyi yetersiz');
  const rank = classify(verdict.points);
  if (!rank) return reject('Puan biçimi geçersiz');
  if (rank.score < 50) return reject('50 puanlık izleme eşiğinin altında');
  if (verdict.points[0] < 15) return reject('Satın alma sinyali zayıf');
  if (verdict.points[1] < 13) return reject('Hizmet ihtiyacı zayıf');
  if (verdict.points[4] < 5) return reject('Hedef müşteri profiline uyum zayıf');
  const { row, company, domain, site } = item;
  const source = row.title + ' ' + row.content;
  if (excludedBuyer(company, domain, site) || excludedSource(row,country))
    return reject('Özel sektör alıcı markası değil');
  const live = row.source_type==='site_audit';
  const audit = item.audit;
  const ad=item.origin?.ad;
  const paid=row.source_type==='ad_library';
  if (paid) {
    if (!ad || ad.company!==company || ad.domain!==domain || ad.url!==row.url || ad.date!==row.published_date ||
        !/^https:\/\/(?:adpackery\.com\/brands\/[a-z0-9-]+|adradar\.digital\/ads\/[a-z0-9-]+\/)$/i.test(ad.url) ||
        !audit?.issues?.length || !fresh(audit.observedAt) || !fresh(ad.date) || row.title!==ad.fact)
      return reject('Reklam kaydı veya hizmet ihtiyacı doğrulanamadı');
    if (verdict.fact!==ad.fact) return reject('Reklam alıntısı kayıtla eşleşmedi',true);
  }
  if (live) {
    if (!liveEvidence(audit,domain) || row.url!==audit.campaign.url || row.content!==audit.campaign.fact ||
        row.published_date!=null) return reject('Site gözlemi veya ticari kanıt geçersiz');
    if (!campaignProof(audit,verdict.fact)) return reject('Kampanya alıntısı doğrulanamadı',true);
  } else if (!fresh(row.published_date)) return reject('Haber güncel değil');
  if (!key(site).includes(key(company)) || !key(source).includes(key(company)))
    return reject('Marka adı kaynaklarla eşleşmiyor');
  if (!supported(verdict.fact, source)) return reject('Olay alıntısı haberde doğrulanamadı', true);
  const place = verdict.geography;
  const origin=country==='US' && item.originProof;
  const host=origin && canonical(origin.url) && new URL(origin.url).hostname;
  const quotedOrigin=host && place===origin.fact && supported(place,origin.fact) &&
    (origin.provider ? validProfileProof(item,origin) :
      (host===domain || host.endsWith('.'+domain)) && hasUSStatement(origin.fact));
  if (origin?.provider && !quotedOrigin) return reject('Kurumsal merkez alıntısı doğrulanamadı',true);
  if (!quotedOrigin && !supported(place, site) && !supported(place, source)) return reject('Ülke alıntısı doğrulanamadı', true);
  if (country === 'US' ? !quotedOrigin && !originClaim(place) : !territory[country]?.test(place))
    return reject('Pazar veya ABD menşei kanıtlanamadı', true);
  const geographicSource = quotedOrigin ? origin.url : supported(place, site) ? item.siteUrl || 'https://' + domain + '/' : row.url;
  const fields = ['signal', 'need', 'why', 'timing', 'risk', 'role', 'approach', 'capacity'];
  if (!fields.every((k) => trim(verdict[k], 500).length >= 3)) return reject('Analiz alanları eksik', true);
  const measured = scaleProof(audit,verdict.scale,domain);
  if (verdict.points[2] > 0 && !measured && !supported(verdict.scale, site) && !supported(verdict.scale, source))
    return reject('Ölçek alıntısı doğrulanamadı', true);
  const proof = [{ url: row.url, title: row.title, fact: trim(verdict.fact, 350) }];
  if (geographicSource !== row.url)
    proof.push({ url: geographicSource, title: company, fact: trim(place, 350) });
  else if (place !== verdict.fact) proof[0].fact += ' · ' + trim(place, 350);
  const addProof = (p,title) => {
    const current = proof.find(q=>q.url===p.url);
    if (!current) proof.push({url:p.url,title,fact:p.fact});
    else if (!current.fact.includes(p.fact)) current.fact+=' · '+p.fact;
  };
  if (measured) addProof({...audit.scale,fact:verdict.scale},'Ticari ölçek');
  if (audit?.issues?.length) {
    for (const issue of audit.issues.slice(0,2)) {
      for (const p of issue.proof) addProof({url:p.url,fact:issue.kind+' · '+p.fact},'Site denetimi');
    }
  }
  // A visible campaign is not an agency brief. Limit weak or unscaled observations to monitoring.
  const monitorOnly = (live || paid) && rank.required && (!audit.issues[0].strong || !measured ||
    verdict.points[2]===0 || verdict.confidence!=='high');
  if (monitorOnly) rank.required=0;
  const extra = item.related;
  let corroborated=false;
  if (extra && fresh(extra.published_date) && supported(verdict.support, extra.excerpt) &&
      key(verdict.support).includes(key(company)) && signals({title:verdict.support}).some(t => extra.tags.includes(t))) {
    corroborated=true;
    addProof({url:extra.url,fact:trim(verdict.support,350)},extra.title);
  }
  return {
    company,
    domain,
    country,
    ...rank,
    points: verdict.points,
    confidence: verdict.confidence,
    proof,
    corroborated,
    observedAt: audit?.observedAt,
    siteFindings: audit?.issues?.map(i=>i.kind),
    discovery:item.origin && {kind:item.origin.kind,url:item.origin.url,date:ad?.date,size:item.size},
    watchReason: monitorOnly ? 'Site bulgusu, ticari ölçek veya güven düzeyi kart için yetersiz' : undefined,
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

// A syndicated headline, tracking URL or a second copy of the same event
// cannot count as a second trigger. Never submit a guessed brand alias.
export function linkSignals(items, rows) {
  const publisher = url => new URL(url).hostname.replace(/^www[.]/,'');
  for (const item of items) {
    const name = key(item.company);
    if (name.length < 3) continue;
    const original = signals(item.row);
    if (!original.length) continue;
    for (const row of rows) {
      if (publisher(row.url) === publisher(item.row.url) || key(row.title) === key(item.row.title) ||
          key(row.content) === key(item.row.content)) continue;
      const text = trim(row.title+' '+row.content, 2000);
      const at = text.toLowerCase().indexOf(item.company.toLowerCase());
      if (at < 0 || /[\p{L}\p{N}]/u.test(text[at-1] || '') ||
          /[\p{L}\p{N}]/u.test(text[at+item.company.length] || '')) continue;
      const excerpt = text.slice(Math.max(0, at-60), at+225);
      const tags = signals({title:excerpt}).filter(t => !original.includes(t));
      if (!tags.length) continue;
      item.related = {url:row.url, title:row.title, published_date:row.published_date, tags, excerpt};
      break;
    }
  }
  return items.sort((a,b)=>Number(Boolean(b.related))-Number(Boolean(a.related)));
}
