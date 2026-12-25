import {jobTitle} from './job-evidence.mjs';
// Signal labels guide discovery only. They never grant points or bypass evidence checks.
const government = /\b(?:police (?:force|department|service)|sheriff|county (?:council|government|department|police)|city of |government (?:agency|department|office)|department of |ministry of |municipality|chamber of commerce|chamber of trade|county government|city hall|public agency|federal agency|public authority|public sector|city council|school district|local authority|council seeks|NHS trust)\b|belediye|bakanlığ|emniyet müdür|ticaret odası|sanayi odası|kamu kurum|valiliği|kaymakamlığ/iu;
const provider = /\b(?:we (?:are|'re) (?:an? )?(?:marketing|advertising|digital|recruitment) agency|agency (?:hiring|is hiring|seeks|launches|appoints)|marketing agencies|agency for hire|service provider|consultancy firm|recruitment agency|staffing firm|non-?profit|charity)\b|ajansımız|ajansı (?:yeni|işe|eleman)|hizmet sağlayıcısı|sivil toplum kuruluşu/iu;
const excludedName = /\b(?:county|government|police|municipal|council|authority|university|foundation|association|chamber|agency|agencies|consultancy|consulting|outsourcing|school district|public sector)\b|ajans[ıi]?(?:$|\s)|danışmanlık|vakfı|derneği|üniversite|belediye|bakanlık|valilik|emniyet/iu;
const excludedSite = /\b(?:we are|we're|is|as) (?:an? |the )?(?:leading |full[- ]service |global |independent |award[- ]winning |digital |creative |marketing |media |advertising |pr |growth |recruitment )*(?:agency|consultancy|service provider|nonprofit|government body)\b|(?:reklam|pazarlama|medya) ajansıyız/iu;
const publicDomain = /(?:^|\.)(?:gov(?:\.[a-z]{2})?|mil|edu(?:\.tr)?|bel\.tr|police\.uk|nhs\.uk|k12\.tr)$/i;
const foreignEntry = /\b(?:foreign|international|british|german|canadian|australian|french|italian|japanese|chinese|korean|indian|turkish|uk[- ]based)\b.{0,65}\b(?:expand\w*|debut\w*|launch\w*|enter\w*|arriv\w*|open\w*)\b.{0,40}\b(?:u\.?s\.?a?|america|united states|manhattan)\b/i;
const toBuyer = /(?:seek(?:s|ing)?|look(?:s|ing)? for|hiring|invites?|reviewing|appointing|in search of|selecting|requests? for proposals?).{0,78}(?:agenc(?:y|ies)|(?:marketing|media|advertising|creative|ecommerce|growth|communications|digital) partner)|(?:agency|media|digital|marketing|advertising|seo|creative) (?:pitch|review|rfp|brief|tender)|(?:rfp|tender).{0,64}(?:advertising|media|marketing|seo)|ajans (?:ar[ıa]|konkur|seç)|ajans[ıi]n?[ıi]? (?:ar[ıa]|seç)|konkur aç|pazarlama ortağı ar/iu;
const discipline = /performance marketing|growth|seo\b|paid (?:search|media|social)|e[ -]?commerce|crm\b|digital marketing|acquisition|e[ -]?ticaret|büyüme|dijital pazarlama|performans pazarlama/iu;
const blockedHiring = /\b(?:limits?|limiting|paus\w*|freez\w*|halt\w*|stops?|suspend\w*|cut\w*|slow\w*|not)\s+(?:all |new )?hiring|hiring (?:freeze|paused|slowdown)|işe alım.{0,30}(?:durdur|kısıt|askıya)|ilan.{0,15}kapan/iu;
const opening = /\b(?:hir(?:e|ing)|careers?|jobs?|vacanc\w*|open role|join (?:us|our)|apply now|recruiting|looking for|seeking)\b|iş ilan|arıyoruz|aranıyor|ekibimize|başvur/iu;
const appointment = /\b(?:new|appoint\w*|names|joins|hires|promotes|welcomes|named)\b|atandı|göreve (?:başla|getir)|transfer etti/iu;
const leader = /(?:cmo\b|chief marketing officer|(?:head|director|vp) of (?:growth|marketing|e[ -]?commerce)|marketing director|pazarlama (?:direktör|müdür|başkan)|e-ticaret direktör)/iu;
const capital = /\b(?:raises?|raised|secured|closes?|secures?)\b.{0,50}(?:funding|million|series [a-e]|investment|seed|[$£€]\d)|yatırım (?:aldı|turu|yaptı)|fon sağladı/iu;
const channel = /\b(?:rolls? out|launch\w*|expan(?:d\w*|sion)|opens?|opening|opened|enters?|export\w*|new (?:market|channel|retail|store|distributor)|lands at|wholesale deal)\b|ihracat|lansman|yeni (?:mağaza|pazar|ürün|kanal)|genişle|açılış|satışa (?:çıktı|başla)|yurt dışına açıl/iu;

// Directories and comparison pages describe several companies. Their headings
// (e.g. "Expansion highlights") are not dated announcements by those companies.
const profileTitle=/\b(?:company profile|firmographics|competitors? (?:and |& )?(?:alternatives|assessment)|direct peers|expansion highlights)\b|rakip analizi|şirket profili/iu;
export function directoryEntry(row) {
  return /\/(?:company-profiles|competitors|company-comparisons)\//i.test(row.url || '') ||
    profileTitle.test(row.title) || /\b(?:direct peers|competitors and assessment|expansion highlights)\b/i.test((row.content||'').slice(0,320));
}

// Strip product nomenclature before BOTH signal labelling and the broader
// potential-event fallback. Keep a genuine retail announcement in the same row.
const accessory=/\b(?:expansion\s*(?:packs?|sets?|kits?|modules?|boards?|decks?|cards?|boxes?|#?\s*\d+)|(?:board game|game|card|deck|dlc) expansion|expansion for (?:the )?(?:game|board game))\b|genişleme (?:paketi|seti)/giu;
export function eventText(text) {
  return (text||'').replace(accessory,' ').replace(/\b(?:store|shop) opening hours|\bopen (?:now|daily|hours|positions?|roles?)\b/giu,' ');
}

export function excludedSource(row, country) {
  if (directoryEntry(row)) return true;
  const snippet = row.title + ' ' + row.content;
  const host = new URL(row.url).hostname;
  if (/(^|\.)upwork\.com$|(^|\.)muckrack\.com$/i.test(host) ||
      /\b(?:government (?:marketing|rfps?)|online university|agency rfp radar|agency field guide|job vacancies|salary (?:guide|20\d\d)|pricing guide|buyer guide|the best branding companies|agencia de marketing)\b/i.test(row.title)) return true;
  if (country==='US' && /\b(?:ai startup|ai fintech|ai chips?|ai agents?|ai tools?|ai search startup|ai safety|safety auditors?|vibe coding|software startup|gold stream)\b/i.test(row.title) &&
      !/\b(?:ecommerce|dtc|consumer brand|retail brand)\b/i.test(row.title)) return true;
  if (/^(?:in review|this week in|how to|why |top [0-9]+ |investor alert|class action|are .+fair deals)|news and archive$/iu.test(row.title)) return true;
  if (/reintroduce myself|i['’]m .{0,60}a fractional (?:cmo|chief marketing officer)|partnership to help (?:international|global) brands|our agency (?:offers|provides)|we help brands/iu.test(snippet)) return true;
  if (country === 'US' && /^(?:foreign brands|international retailers)\b/i.test(row.title)) return true;
  // The object of a buyer's management duty is not the hiring organization.
  const employer=jobTitle(row)?snippet.replace(/\b(?:manage|select|evaluate|oversee|coordinate|work with)(?:\s+(?:external|digital|our|existing|the|multiple)){0,3}\s+marketing agencies\b/giu,' '):snippet;
  return publicDomain.test(host) || government.test(snippet) || provider.test(employer) ||
    (country === 'US' && foreignEntry.test(row.title));
}

export function excludedBuyer(company, domain, site = '') {
  return publicDomain.test(domain) || government.test(company) || excludedName.test(company) ||
    excludedSite.test(site) || /\b(?:official website of (?:the )?(?:city|county)|chamber of commerce|chamber of trade|county government|city hall|public agency|federal agency|public authority|police department)\b/i.test(site);
}

function near(s, left, right, distance) {
  for (const match of s.matchAll(new RegExp(left.source,left.flags+'g'))) {
    const start = Math.max(0, match.index-distance);
    const window = s.slice(start, match.index+match[0].length+distance);
    if (right.test(window)) return true;
  }
  return false;
}

export function signals(row) {
  if (directoryEntry(row)) return [];
  const s = eventText(row.title + ' ' + (row.content || '')).replace(/\s+/g, ' ');
  const tags = [];
  if (/^(?:in review|this week in|how to|why |top [0-9]+ )/iu.test(row.title)) return tags;
  if (toBuyer.test(s)) tags.push('agency');
  if (!blockedHiring.test(s) && (near(s, opening, discipline, 82) || jobTitle(row))) tags.push('jobs');
  if (near(s, appointment, leader, 46)) tags.push('leadership');
  if (capital.test(s)) tags.push('funding');
  if (channel.test(s)) tags.push('expansion');
  return tags;
}

export function coverage(rows) {
  const tally = {agency:0, jobs:0, leadership:0, funding:0, expansion:0};
  const seen = new Set();
  for (const row of rows) {
    const key = (row.source_type === 'linkedin_post' ? row.content : row.title).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ');
    if (seen.has(key)) continue;
    seen.add(key);
    for (const tag of signals(row)) tally[tag]++;
  }
  return tally;
}

export function signalRank(row) {
  const tags = signals(row);
  return tags.reduce((n, tag) => n + ({agency:8, jobs:5, leadership:4, funding:3, expansion:2})[tag], 0);
}
