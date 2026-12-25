import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { createTRResearch } from './travis-tr.js';
import { createUKResearch } from './travis-uk.js';
import { createUSResearch } from './travis-us.js';
const countries = { TR:createTRResearch, UK:createUKResearch, US:createUSResearch };
const clean = (value, limit = 700) => String(value || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, limit);
const safeLink = value => { try { const u = new URL(value); if (!['https:', 'http:'].includes(u.protocol) || !u.hostname.endsWith('linkedin.com')) return ''; u.protocol = 'https:'; return u.href; } catch { return ''; } };
async function apollo(path, body, usage, preserveRequestId = false) {
  const response = await fetch(`https://api.apollo.io/api/v1/${path}`, {
    method: 'POST', signal: AbortSignal.timeout(18000),
    headers: { 'x-api-key': process.env.APOLLO_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  usage.apollo_calls = (usage.apollo_calls || 0) + 1;
  if (!response.ok) throw new Error(`Apollo ${response.status}`);
  if (!preserveRequestId) return response.json();
  // Apollo request_id is a signed 64-bit integer. JSON.parse rounds values above 2^53,
  // and polling the rounded ID produces request_id_unknown.
  const raw = await response.text();
  return JSON.parse(raw.replace(/("request_id"\s*:\s*)(-?\d+)/g, '$1"$2"'));
}
const goodTitle = title => /chief|ceo|cfo|cmo|founder|owner|president|general manager|country manager|managing director|vice president|\bvp\b|director|head of|pazarlama|ticaret|finans|müdür|kurucu|başkan|growth|marketing|ecommerce|e-commerce|business development|iş geliştirme/i.test(title || '');
const domainOK = domain => /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$/i.test(domain || '') && !/\.\./.test(domain);
const personLinkedIn = url => {
  const safe = safeLink(url);
  if (!safe) return null;
  const parsed = new URL(safe);
  return /(^|\.)linkedin\.com$/.test(parsed.hostname) && /^\/in\/[^/]+/i.test(parsed.pathname) ? safe : null;
};
export async function decisionMakers(candidate, usage, profileCandidates = [], namedTargets = []) {
  const domain = String(candidate.domain || '').toLowerCase().replace(/^www\./, '');
  if (!domainOK(domain)) return [];
  const uk = candidate.country === 'UK';
  const prioritized = [...namedTargets].sort((a, b) => Number(Boolean(b.appointment_target)) - Number(Boolean(a.appointment_target)));
  const appointee = prioritized.find(p => p.appointment_target);
  const sameAppointee = person => appointee && clean(person.name, 100).toLocaleLowerCase('tr-TR') ===
    clean(appointee.name, 100).toLocaleLowerCase('tr-TR');
  const personLocation = candidate.country === 'UK' ? 'United Kingdom' :
    candidate.country === 'US' ? 'United States' : 'Turkey';
  const filters = { q_organization_domains_list: [domain],
    person_seniorities: ['owner','founder','c_suite','vp','head','director'], per_page: 100 };
  const searches = [
    { q_organization_domains_list: [domain], person_locations: [personLocation],
      person_titles: ['General Manager', 'CEO', 'CMO', 'Marketing Director', 'Growth Director', 'Sales Director'],
      per_page: 100, page: 1 },
    { ...filters, person_locations: [personLocation], page: 1 },
    { ...filters, person_locations: [personLocation], page: 2 }
  ];
  const people = [], seenPeople = new Set();
  for (const query of searches) {
    if (people.length >= 40) break;
    const result = await apollo('mixed_people/api_search', query, usage);
    for (const person of result.people || []) {
      const key = person.person_id || person.id;
      if (!key || seenPeople.has(key) || !goodTitle(person.title)) continue;
      seenPeople.add(key); people.push(person);
    }
  }
  // Small UK brands and newly entering brands often have no people indexed with
  // an exact personal-location filter. Keep the employer-domain check below.
  if (uk && people.length < 2) {
    const result = await apollo('mixed_people/api_search', { ...filters, page: 1 }, usage);
    for (const person of result.people || []) {
      const key = person.person_id || person.id;
      if (!key || seenPeople.has(key) || !goodTitle(person.title)) continue;
      seenPeople.add(key); people.push(person);
    }
  }
  usage.apollo_search_matches = (usage.apollo_search_matches || 0) + people.length;
  people.sort((a, b) => {
    const score = p =>
      (/marketing|growth|strategy|pazarlama|ticari|commercial|business development|general manager/i.test(p.title || '') ? 6 : 0) +
      (/director|chief|ceo|cmo|general manager/i.test(p.title || '') ? 2 : 0) +
      (p.has_email ? 1 : 0);
    return score(b) - score(a);
  });
  const namedDetails = prioritized.slice(0, 4).flatMap(target => {
    const name = clean(target.name, 100);
    const parts = name.split(/\s+/);
    if (parts.length < 2 || !goodTitle(target.role)) return [];
    return [{ first_name: parts[0], last_name: parts.slice(1).join(' '),
      organization_name: candidate.company, domain,
      ...(personLinkedIn(target.source_url) ? { linkedin_url: personLinkedIn(target.source_url) } : {}),
      _source_url: target.source_url, _appointment_target: Boolean(target.appointment_target), _target_name: name }];
  });
  const knownNames = new Set(namedDetails.map(d => `${d.first_name} ${d.last_name}`.toLocaleLowerCase('tr-TR')));
  const shortlist = people.filter(p => !knownNames.has(String(p.name || '').toLocaleLowerCase('tr-TR')))
    .slice(0, Math.max(0, 8 - namedDetails.length));
  /** @type {Array<{domain:string,id?:string,first_name?:string,last_name?:string,linkedin_url?:string,organization_name?:string,_source_url?:string,_searched_domain?:string,_appointment_target?:boolean,_target_name?:string}>} */
  const details = [...namedDetails, ...shortlist.map(p => ({
    id: p.person_id || p.id, domain, ...(uk ? { _searched_domain: domain } : {}),
    ...(safeLink(p.linkedin_url) ? { linkedin_url: safeLink(p.linkedin_url) } : {}),
    ...(p.first_name && p.last_name && !/\*/.test(p.last_name) ?
      { first_name: p.first_name, last_name: p.last_name } : {})
  }))];
  if (!details.length) return [];
  usage.source_named_targets = (usage.source_named_targets || 0) + namedDetails.length;
  let candidates = [], waterfallEmails = new Map();
  try {
    const submitted = details.map(({ _source_url, _searched_domain, _appointment_target, _target_name, ...item }) => item);
    // The TR account's accepted waterfall requests currently return request_id_unknown on polling.
    // Native bulk enrichment returns available verified work emails synchronously. Keep the
    // individual Apollo match and ZeroBounce finder fallbacks below for missing emails.
    const nativeTR = candidate.country === 'TR';
    const initial = await apollo(nativeTR ? 'people/bulk_match' :
      'people/bulk_match?run_waterfall_email=true&poll_only=true',
      { details: submitted, reveal_personal_emails: false }, usage, !nativeTR && uk);
    candidates = (initial.matches || []).map((p, i) => p ? {
      ...p, _source_url: details[i]?._source_url,
      _named_domain: details[i]?._source_url ? domain : null,
      ...(uk ? { _searched_domain: details[i]?.id === p.id ? details[i]?._searched_domain : null } : {})
    } : null).filter(Boolean);
    usage.apollo_enrichment_mode = nativeTR ? 'native_bulk' : 'waterfall_poll';
    if (!nativeTR) usage.apollo_waterfall_statuses = [...(usage.apollo_waterfall_statuses || []),
      String(initial.waterfall?.status || 'missing')].slice(-20);
    if (!nativeTR && ['accepted', 'partial_accepted'].includes(initial.waterfall?.status) && initial.request_id) {
      for (let attempt = 0; attempt < 12; attempt++) {
        const response = await fetch(`https://api.apollo.io/api/v1/webhook_result/${encodeURIComponent(initial.request_id)}`, {
          signal: AbortSignal.timeout(10000), headers: { 'x-api-key': process.env.APOLLO_API_KEY }
        });
        usage.apollo_poll_calls = (usage.apollo_poll_calls || 0) + 1;
        const body = await response.json();
        usage.apollo_poll_results = [...(usage.apollo_poll_results || []),
          `${response.status}:${String(body.error_code || body.webhook_result?.status || body.status || 'unknown').slice(0, 35)}`].slice(-30);
        if (response.ok) {
          const result = body.webhook_result || body;
          for (const p of result.people || []) waterfallEmails.set(p.id, p.emails || []);
          usage.apollo_credits_consumed = (usage.apollo_credits_consumed || 0) + Number(result.credits_consumed || 0);
          if (result.people || result.status === 'success') break;
        }
        else if (body.error_code !== 'result_pending') break;
        await new Promise(resolve => setTimeout(resolve, Math.min(5000, Math.max(1000, Number(body.retry_after_seconds || 2) * 1000))));
      }
    }
  } catch (e) {
    usage.apollo_enrichment_error = clean(e.message, 140);
  }
  if (!candidates.length) {
    const results = await Promise.allSettled(details.slice(0, 6).map(({ _source_url, _searched_domain, _appointment_target, _target_name, ...item }) =>
      apollo('people/match', { ...item, reveal_personal_emails: false, reveal_phone_number: false }, usage)));
    candidates = results.flatMap((r, i) => r.status === 'fulfilled' && r.value.person ? [{
      ...r.value.person, _source_url: details[i]?._source_url,
      _named_domain: details[i]?._source_url ? domain : null,
      ...(uk ? { _searched_domain: details[i]?.id === r.value.person.id ? details[i]?._searched_domain : null } : {})
    }] : []);
  }
  usage.apollo_enriched_people = (usage.apollo_enriched_people || 0) + candidates.length;
  const currentEmployer = p => String(p.organization?.primary_domain || '').toLowerCase().replace(/^www\./, '') === domain ||
    (uk && p._searched_domain === domain) ||
    (p._named_domain === domain && ['high', 'medium'].includes(String(p.match_confidence || '').toLowerCase()));
  const currentPeople = candidates.filter(p => currentEmployer(p) && goodTitle(p.title));
  for (const person of currentPeople) {
    const name = clean(person.name || `${person.first_name || ''} ${person.last_name || ''}`, 100);
    const url = safeLink(person.linkedin_url);
    if (name.includes(' ') && url && /(^|\.)linkedin\.com$/.test(new URL(url).hostname) &&
        !profileCandidates.some(x => x.name === name)) profileCandidates.push({
      name, role: clean(person.title, 120), source_url: url, kind: 'linkedin', verification: 'apollo_profile'
    });
  }
  const seen = new Set(), ready = [];
  for (const p of candidates) {
    const name = clean(p.name || `${p.first_name || ''} ${p.last_name || ''}`, 100);
    const role = clean(p.title, 120);
    if (!name.includes(' ') || !goodTitle(role) || !currentEmployer(p)) continue;
    const emails = waterfallEmails.get(p.id) || [{ email: p.email, email_status_cd: p.email_status }];
    for (const item of emails) {
      const email = String(item.email || '').toLowerCase().trim();
      if (!email.endsWith(`@${domain}`) || email.startsWith('email_not_unlocked@') ||
          !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || seen.has(email) ||
          String(item.email_status_cd || '').toLowerCase() !== 'verified') continue;
      seen.add(email);
      ready.push({ name, role, email, verification: 'apollo_verified',
        source_url: safeLink(p.linkedin_url) || p._source_url || null });
      break;
    }
  }
  usage.apollo_verified_emails = (usage.apollo_verified_emails || 0) + ready.length;
  if (ready.length < 2 || (appointee && !ready.some(sameAppointee))) {
    // Waterfall can be pending, skipped, or inaccessible to a key without webhook read scope.
    // Try Apollo's synchronous native enrichment before falling back to a different provider.
    const initialReady = ready.length;
    const existingEmails = new Set(ready.map(x => x.email));
    const native = await Promise.allSettled(details.slice(0, 5).map(({ _source_url, _searched_domain, _appointment_target, _target_name, ...item }) =>
      apollo('people/match', { ...item, reveal_personal_emails: false, reveal_phone_number: false }, usage)));
    usage.apollo_native_fallback_calls = (usage.apollo_native_fallback_calls || 0) + native.length;
    for (const result of native) {
      if (result.status !== 'fulfilled') continue;
      const person = result.value.person;
      const index = native.indexOf(result);
      const sourceNamed = Boolean(details[index]?._source_url &&
        ['high', 'medium'].includes(String(person?.match_confidence || result.value.match_confidence || '').toLowerCase()));
      const sourceSearched = uk && details[index]?.id && details[index].id === person?.id && details[index]._searched_domain === domain;
      if (!person || !(String(person.organization?.primary_domain || '').toLowerCase().replace(/^www\./, '') === domain || sourceNamed || sourceSearched) ||
          !goodTitle(person.title) || String(person.email_status || '').toLowerCase() !== 'verified') continue;
      const email = String(person.email || '').toLowerCase().trim();
      const name = clean(person.name || `${person.first_name || ''} ${person.last_name || ''}`, 100);
      if (!name.includes(' ') || !email.endsWith('@' + domain) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
          existingEmails.has(email)) continue;
      existingEmails.add(email);
      ready.push({ name, role: clean(person.title, 120), email, verification: 'apollo_verified',
        source_url: safeLink(person.linkedin_url) || details[index]?._source_url || null });
      if (ready.length >= 2 && (!appointee || ready.some(sameAppointee))) break;
    }
    usage.apollo_verified_emails += ready.length - initialReady;
  }
  ready.sort((a, b) => Number(Boolean(sameAppointee(b))) - Number(Boolean(sameAppointee(a))));
  const contacts = ready.slice(0, 2);
  if ((contacts.length < 2 || (appointee && !contacts.some(sameAppointee))) && process.env.ZEROBOUNCE_API_KEY) {
    const finderPeople = [...prioritized.slice(0, 4).map(p => ({
      name: p.name, title: p.role, _source_url: p.source_url
    })), ...currentPeople];
    const searchedNames = new Set();
    for (const person of finderPeople) {
      if (contacts.length >= 2 && (!appointee || contacts.some(sameAppointee))) break;
      const name = clean(person.name || `${person.first_name || ''} ${person.last_name || ''}`, 100);
      const parts = name.split(/\s+/);
      if (parts.length < 2 || searchedNames.has(name.toLocaleLowerCase('tr-TR')) ||
          !goodTitle(person.title) || contacts.some(x => x.name.toLocaleLowerCase('tr-TR') === name.toLocaleLowerCase('tr-TR'))) continue;
      searchedNames.add(name.toLocaleLowerCase('tr-TR'));
      const params = new URLSearchParams({ api_key: process.env.ZEROBOUNCE_API_KEY, domain,
        company_name: clean(candidate.company, 120),
        first_name: parts[0], last_name: parts.slice(1).join(' ') });
      const response = await fetch('https://api.zerobounce.net/v2/guessformat', { method: 'POST',
        signal: AbortSignal.timeout(18000), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: params });
      usage.zerobounce_finder_calls = (usage.zerobounce_finder_calls || 0) + 1;
      if (!response.ok) {
        usage.zerobounce_finder_errors = [...(usage.zerobounce_finder_errors || []), `HTTP ${response.status}`].slice(-12);
        continue;
      }
      const found = await response.json();
      const email = String(found.email || '').toLowerCase().trim();
      const confidence = String(found.email_confidence || found.email_conficence || '').toUpperCase();
      if (!email || confidence !== 'HIGH') usage.zerobounce_finder_outcomes = [
        ...(usage.zerobounce_finder_outcomes || []), clean(found.failure_reason || found.Message ||
          (email ? `confidence:${confidence || 'missing'}` : 'no_email'), 100)
      ].slice(-12);
      if (!email.endsWith('@' + domain) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
          confidence !== 'HIGH' ||
          contacts.some(x => x.email === email)) continue;
      if (contacts.length >= 2 && sameAppointee({ name })) contacts.pop();
      if (contacts.length >= 2) continue;
      contacts.push({ name, role: clean(person.title, 120), email,
        verification: 'zerobounce_finder_high_confidence', source_url: safeLink(person.linkedin_url) || person._source_url || null });
    }
  }
  contacts.sort((a, b) => Number(Boolean(sameAppointee(b))) - Number(Boolean(sameAppointee(a))));
  return contacts;
}

export const config = { maxDuration: 300 };

const SB = process.env.SUPABASE_URL || 'https://gxngmqewskhrbxqmnpps.supabase.co';
const ANON = process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imd4bmdtcWV3c2tocmJ4cW1ucHBzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc5NzI0ODYsImV4cCI6MjA5MzU0ODQ4Nn0.SuFoGMZFzD_Rc-FZkg1OQDZqQE_8v1H51BDYvg4LRW0';
const MODEL = 'claude-sonnet-5';
const clamp = (v, n) => String(v ?? '').slice(0, n);
const normalized = s => String(s || '').toLocaleLowerCase('en-US').replace(/[^a-z0-9ğüşöçı]/g, '');
function parseJson(text) {
  const cleaned = text.trim().replace(/^\x60\x60\x60(?:json)?\s*/i, '').replace(/\x60\x60\x60\s*$/, '');
  try { return JSON.parse(cleaned); }
  catch {
    const start = cleaned.indexOf('{'), end = cleaned.lastIndexOf('}');
    if (start < 0 || end < 0) throw new Error('Claude yapılandırılmış yanıt üretmedi');
    return JSON.parse(cleaned.slice(start, end + 1));
  }
}
function privateIp(ip) {
  if (ip.includes(':')) return ip === '::1' || ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80') || ip.startsWith('::ffff:');
  const p = ip.split('.').map(Number);
  return p[0] === 0 || p[0] === 10 || p[0] === 127 || p[0] >= 224 ||
    (p[0] === 169 && p[1] === 254) || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
    (p[0] === 192 && p[1] === 168) || (p[0] === 100 && p[1] >= 64 && p[1] <= 127);
}
async function publicUrl(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || url.port) throw new Error('URL güvenli değil');
  if (isIP(url.hostname) || url.hostname === 'localhost' || url.hostname.endsWith('.local')) throw new Error('Yerel URL');
  const addresses = await lookup(url.hostname, { all: true });
  if (!addresses.length || addresses.some(a => privateIp(a.address))) throw new Error('Özel IP');
  return url;
}
// Only navigate public HTTPS links on the target domain. Repeat the
// existing DNS checks on each request and redirect.
function sameBrand(url,domain) {
  return url.protocol==='https:' && !url.port && !url.username && !url.password &&
    (url.hostname===domain || url.hostname.endsWith('.'+domain));
}
export function brandPage(html,url,domain) {
  if (!sameBrand(url,domain)) return {};
  const links = new Set(), profileLinks = new Set();
  for (const match of html.matchAll(/<a\b[^>]*?\shref\s*=\s*["']([^"']{1,350})["']/gi)) {
    try {
      const link = new URL(match[1],url);
      if (profileLinks.size<2 && /^https:\/\/(?:www\.)?(?:linkedin\.com\/company|inc\.com\/profile)\/[\w-]+\/?$/i.test(link.origin+link.pathname))
        profileLinks.add(link.origin+link.pathname);
      if (!sameBrand(link,domain) || !/about|our-story|our-company|our-history|who-we-are|hakkimizda|biz-kimiz|career|jobs|kariyer|insan-kaynak|press|news|haber|basin|marketing|growth|seo|crm|commerce|pazarlama|ticaret|paid[-_](media|search|social)|acquisition|retention/i.test(link.pathname)) continue;
      link.hash='';
      link.search='';
      if (link.href!==url.href) links.add(link.href);
      if (links.size>=32) break;
    } catch { /* Ignore malformed anchors. */ }
  }
  const meta = html.match(/<meta\b(?=[^>]*\b(?:property|name)=["'](?:article:published_time|datePublished|pubdate)["'])[^>]*\bcontent=["']([^"']+)/i)?.[1];
  const entries = [...html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)]
    .flatMap(m=>{
      try { return [JSON.parse(m[1])].flat().flatMap(d=>d?.['@graph'] || d); }
      catch { return []; }
    }).filter(d=>['JobPosting','Article','NewsArticle','BlogPosting'].includes(d?.['@type']));
  // A list page's publication timestamp must not rejuvenate an old vacancy.
  const jobs=entries.filter(d=>d['@type']==='JobPosting');
  const job=jobs.length===1 && jobs[0];
  const role=job && (!job.validThrough || Date.parse(job.validThrough)>=Date.now()) ?
    {employer:clean(job.hiringOrganization?.name,100),title:clean(job.title,120),body:clean(job.description,16000)} : null;
  const date = jobs.length ? (role && job.datePosted) : meta || (entries.length===1 ? entries[0].datePublished : '');
  return {jobCount:jobs.length,expired:!!job && !!job.validThrough && Date.parse(job.validThrough)<Date.now(),url:url.href,links:[...links],profileLinks:[...profileLinks],role,date:typeof date==='string' && /^\d{4}-\d\d-\d\d(?:T| |$)/.test(date)?date:null};
}
async function pageText(raw, max = 5600, domain, audit = false, directory = false, identity = false, profile = false, jobPage = false) {
  let url = await publicUrl(raw);
  let response;
  for (let hop = 0; hop < 3; hop++) {
    if (profile && url.href!==raw) return '';
    if (domain && !sameBrand(url,domain)) return '';
    response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(9000),
      headers: { 'User-Agent': 'SellfTravis/1.0 (+research; contact: sellfmedia.com)' } });
    if (response.status < 300 || response.status >= 400) break;
    const target = response.headers.get('location');
    if (!target || hop === 2) return '';
    url = await publicUrl(new URL(target, url).href);
  }
  if (audit && domain && [404,410].includes(response.status)) return {url:url.href,status:response.status};
  if (!response.ok || response.status >= 300) return '';
  const type = response.headers.get('content-type') || '';
  if (!/text\/html|text\/plain|application\/xml|text\/xml|application\/rss\+xml/i.test(type)) return '';
  const reader = response.body?.getReader();
  if (!reader) return '';
  const chunks = [];
  let left = audit && url.pathname==='/' ? 1500000 : 600000;
  try {
    while (left>0) {
      const {done,value} = await reader.read();
      if (done) break;
      chunks.push(value.subarray(0,left));
      left-=value.length;
    }
  } finally { await reader.cancel().catch(()=>{}); }
  const html = Buffer.concat(chunks).toString('utf8');
  if (directory) return html;
  const article = html.match(/<article\b[^>]*>[\s\S]*?<\/article>/i)?.[0] ||
    html.match(/<main\b[^>]*>[\s\S]*?<\/main>/i)?.[0] || html;
  const published = html.match(/<meta\b[^>]*\b(?:property|name)=["'](?:article:published_time|datePublished|pubdate)["'][^>]*\bcontent=["']([^"']+)/i)?.[1] || '';
  const text = `${published ? `Published: ${published} ` : ''}${article.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ').replace(/&(?:nbsp|amp|quot|lt|gt);/g, ' ')
    .replace(/\s+/g, ' ').trim()}`.slice(0, max);
  if (jobPage) {
    const data=brandPage(html,url,url.hostname);
    if (data.jobCount) return {role:data.role,expired:data.expired};
    const title=clean(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1],180);
    return {text:title+' '+text};
  }
  if (profile) return {url:url.href,title:clean(html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1],180),
    content:clean(html.replace(/<(script|style|noscript|template|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' '),14000)};
  if (!domain) return text;
  const title = html.match(/<title\b[^>]*>([^<]{1,220})<\/title>/i)?.[1] || '';
  const store = audit ? (await import('../travis/site-audit.mjs')).siteSnapshot(html,url.href,domain) : undefined;
  // Scan the already downloaded first-party page before the normal article
  // clipping. Only a verified excerpt survives the brand inspection step.
  const identityText=identity ? clean(html.replace(/<(script|style|noscript|template|svg)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi,' ')
    .replace(/<!--[\s\S]*?(?:-->|$)/g,' '),100000) : undefined;
  return {store,identityText,...brandPage(html,url,domain),text:(title+' '+text).trim().slice(0,max)};
}
async function sb(path, jwt, options = {}) {
  const table = path.split('?')[0];
  if ((options.method || 'GET') !== 'GET' &&
      !new Set(['travis_leads','travis_research','travis_evidence','travis_runs','travis_lessons','travis_run_sources']).has(table))
    throw new Error('Travis bu tabloya yazamaz');
  const response = await fetch(SB + '/rest/v1/' + path, {
    method: options.method || 'GET',
    headers: { apikey: ANON, Authorization: 'Bearer ' + jwt,
      'Content-Type': 'application/json', Prefer: options.prefer || 'return=representation' },
    body: options.body == null ? undefined : JSON.stringify(options.body),
    signal: AbortSignal.timeout(15000)
  });
  const text = await response.text();
  if (!response.ok) throw new Error('Supabase ' + response.status + ': ' + clamp(text, 250));
  return text ? JSON.parse(text) : [];
}
export async function claude(system, payload, maxTokens, usage, schema) {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST', signal: AbortSignal.timeout(90000),
    headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: MODEL, max_tokens: maxTokens, thinking: { type: 'disabled' },
      system, messages: [{ role: 'user', content: JSON.stringify(payload) }],
      ...(schema ? { output_config: { format: { type: 'json_schema', schema } } } : {}) })
  });
  const body = await response.json();
  if (!response.ok) throw new Error('Claude ' + response.status + ': ' + clamp(body.error?.message, 250));
  usage.input_tokens += body.usage?.input_tokens || 0;
  usage.output_tokens += body.usage?.output_tokens || 0;
  if (schema && (body.stop_reason === 'max_tokens' || body.stop_reason === 'refusal'))
    throw new Error('Claude yanıtı tamamlanmadı: ' + body.stop_reason);
  return parseJson(body.content.filter(x => x.type === 'text').map(x => x.text).join(''));
}
async function tavily(query, usage, index, days = 21, basic = false) {
  const response = await fetch('https://api.tavily.com/search', {
    method: 'POST', signal: AbortSignal.timeout(20000),
    headers: { Authorization: 'Bearer ' + process.env.TAVILY_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: clamp(query, 200), search_depth: basic?'basic':'advanced', max_results: basic?15:10,
      topic: index < 2 || index % 5 === 0 ? 'general' : 'news',
      ...(days?{start_date:new Date(Date.now()-days*86400000).toISOString().slice(0,10),filter_by_published_date:true}:{}),
      include_published_date: true,
      include_answer: false, include_raw_content: false })
  });
  if (!response.ok) throw new Error('Tavily araması başarısız: ' + await tavilyFailure(response));
  usage.tavily_credits++;
  const body = await response.json();
  return (body.results || []).map(r => ({ url: r.url, title: clamp(r.title, 160),
    snippet: clamp(r.content, basic && days ? 1800 : 750), search_date: r.published_date || null }));
}
export async function tavilyFailure(response) {
  const raw = await response.text().catch(() => '');
  let detail = raw;
  try {
    const body = JSON.parse(raw);
    detail = body.detail || body.message || body.error?.message || body.error || '';
  } catch { /* Some provider failures return plain text. */ }
  const safe = clamp(typeof detail === 'string' ? detail : JSON.stringify(detail), 160)
    .replace(/tvly-[\w-]+/gi, '[redacted]')
    .replace(/(?:api[_ -]?key|authorization)\s*[:=]\s*\S+/gi, '[redacted]');
  return `${response.status}${safe ? ': ' + safe : ''}`;
}
export async function officialDomain(company, usage) {
  usage.domain_lookups = (usage.domain_lookups || 0) + 1;
  // Apollo's company index resolves brands whose home pages do not repeat their legal name.
  try {
    const result = await apollo('mixed_companies/search', { q_organization_name: company, per_page: 10 }, usage);
    const companyName = normalized(company);
    const matches = [...(result.organizations || []), ...(result.accounts || [])].filter(org => {
      const name = normalized(org.name || '');
      return name === companyName || (name.length >= 5 && companyName.length >= 5 &&
        (name.includes(companyName) || companyName.includes(name)));
    });
    const domains = matches.map(match => String(match.primary_domain || match.domain || match.organization?.primary_domain || '')
      .toLowerCase().replace(/^www\./, ''))
      .filter(domainOK).filter(domain => !/\.(?:com|net|org)\.(?!tr$)[a-z]{2}$/i.test(domain));
    domains.sort((a, b) => {
      const score = domain => (domain === `${companyName}.com` ? 20 : 0) +
        (domain.endsWith('.com') ? 5 : 0) + (domain.split('.').length === 2 ? 3 : 0);
      return score(b) - score(a) || a.length - b.length;
    });
    if (domains[0]) return domains[0];
  } catch { /* Tavily remains available when Apollo organization search fails. */ }
  const response = await fetch('https://api.tavily.com/search', {
    method: 'POST', signal: AbortSignal.timeout(15000),
    headers: { Authorization: 'Bearer ' + process.env.TAVILY_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: clamp(company, 100) + ' official company website',
      search_depth: 'basic', topic: 'general', max_results: 5, include_answer: false })
  });
  if (!response.ok) return null;
  usage.tavily_credits++;
  const results = (await response.json()).results || [];
  const brand = normalized(company);
  if (brand.length < 5) return null;
  for (const item of results) {
    try {
      const url = new URL(item.url);
      const domain = url.hostname.toLowerCase().replace(/^www\./, '');
      if (!domainOK(domain) || /linkedin|facebook|instagram|wikipedia|crunchbase|bloomberg|reuters|youtube|news|haber/i.test(domain)) continue;
      if (!normalized(item.title).includes(brand) && !normalized(item.content).includes(brand)) continue;
      const home = await pageText(url.origin, 2600);
      if (normalized(home).includes(brand)) return domain;
    } catch { /* Search results do not establish an official domain by themselves. */ }
  }
  return null;
}

// Keep paid calls behind the server-side run checkpoint.
export async function startStagedRun(query, jwt, userId, spaceId, countryCode, now = Date.now()) {
  const { version } = await import('../travis/engine.mjs');
  const running = await query(`travis_runs?select=*&user_id=eq.${userId}&status=eq.running&limit=1`, jwt);
  let run = running[0];
  if (run && now - new Date(run.started_at).getTime() > 60 * 60 * 1000) {
    await query(`travis_runs?id=eq.${run.id}&status=eq.running`, jwt, { method: 'PATCH', body: {
      status: 'failed', error_text: 'Araştırma bir saat içinde tamamlanmadı', completed_at: new Date(now).toISOString()
    } });
    run = null;
  }
  if (run && (run.strategy?.target_country !== countryCode || run.strategy?.space_id !== spaceId))
    return { conflict: true };
  if (!run) {
    const created = await query('travis_runs', jwt, { method: 'POST', body: { user_id: userId,
      status: 'running', strategy: { target_country: countryCode, space_id: spaceId, phase: 0, version, signalFirst: true, manualReview: true } } });
    run = created[0];
  }
  return { run };
}

// One reservation, two single-credit basic searches. Never retry on failure.
export async function travisSearchPair(queries,discovery=false) {
  if (!Array.isArray(queries) || queries.length!==2 || queries.some(q=>typeof q!=='string'||!q.trim()))
    throw Error('İki arama gerekli');
  const answers=await Promise.allSettled(queries.map(async(q,i)=>{
    const rows=await tavily(q,{tavily_credits:0},!discovery && i===0?2:0,discovery && i===1?0:30,true);
    return rows.map(r=>({...r,published_date:r.search_date,source_type:i===0?'tavily':'direct'}));
  }));
  if (answers.every(r=>r.status==='rejected')) throw Error('Arama yapılamadı');
  return answers.flatMap(r=>r.status==='fulfilled'?r.value:[]);
}
// Two single-credit calls share the existing direct reservation, even when
// the second is deferred until we know which US buyers need HQ evidence.
export async function basicSearch(query,profile=false) {
  const rows=await tavily(query,{tavily_credits:0},0,profile?0:30,true);
  return rows.map(r=>({...r,published_date:r.search_date,source_type:'direct'}));
}
const adapters = {
  basic:basicSearch,
  readProfile:async url=>{
    const {profileUrl}=await import('../travis/company-profiles.mjs');
    if (!url || profileUrl(url)!==url) return null;
    return pageText(url,14000,new URL(url).hostname,false,false,false,true);
  },
  directory:async(country,focus,turn)=>{
    const {publicSources}=await import('../travis/directories.mjs');
    return publicSources(country,focus,url=>pageText(url,0,new URL(url).hostname,false,true),turn);
  },
  seedSearch:queries=>travisSearchPair(queries),
  detail:queries=>travisSearchPair(queries),
  page: pageText,
  jobPage:url=>pageText(url,20000,undefined,false,false,false,false,true),
  inspect: (url,domain,audit,identity)=>pageText(url,4200,domain,audit,false,identity),
  feeds: country => countries[country]({}).feeds(),
  search: async (query, kind) => (await tavily(query, {tavily_credits:0}, kind==='news'?2:0, 30))
    .map(r=>({...r,published_date:r.search_date,source_type:kind==='news'?'tavily':'direct'}))
};

export default async function handler(req,res) {
  res.setHeader('Cache-Control','private, no-store');
  // Vercel emits CommonJS for .js endpoints. Keep native ESM import boundaries.
  if (process.env.VERCEL_ENV==='preview') {
    const { preview } = await import('../travis/preview.mjs');
    return preview(req,res);
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST gerekli' });
  const countryCode = req.body?.country;
  if (typeof countryCode!=='string' || !Object.hasOwn(countries, countryCode)) return res.status(400).json({ error: 'Arama ülkesi seçilmeli: TR, UK veya US' });
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(req.body?.space_id || '')) return res.status(400).json({error:'Geçersiz alan'});
  const jwt = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1];
  if (!jwt) return res.status(401).json({ error: 'Oturum gerekli' });
  const userResponse = await fetch(SB + '/auth/v1/user', { headers: { apikey: ANON, Authorization: 'Bearer ' + jwt } });
  if (!userResponse.ok) return res.status(401).json({ error: 'Oturum geçersiz' });
  const user = await userResponse.json();
  const member = await sb('travis_members?select=role&user_id=eq.' + user.id + '&limit=1', jwt);
  if (!member.length) return res.status(403).json({ error: 'Travis erişimi yok' });
  const space = await sb('travis_spaces?select=id&id=eq.' + encodeURIComponent(req.body?.space_id || '') + '&limit=1', jwt);
  if (!space.length) return res.status(400).json({ error: 'Space bulunamadı' });
  const [{ advance, report, version }, { rateQuote }, providers] = await Promise.all([
    import('../travis/engine.mjs'), import('../travis/budget.mjs'), import('../travis/providers.mjs')
  ]);
  const { screen, judge, linkedin, contacts } = providers;
  const io = { ...adapters, rate: rateQuote, screen, judge, linkedin, contacts };
  const db=(path,options={})=>sb(path,jwt,options);
  const { action,run_id,lead_id }=req.body;
  const validId=id=>typeof id==='string' && /^[0-9a-f-]{36}$/i.test(id);
  try {
    if (action==='find_decision_makers' || action==='enrich_lead') {
      if (!validId(lead_id)) return res.status(400).json({error:'Geçersiz kart.'});
      const manual = action==='find_decision_makers';
      if (manual && req.body.confirm_credit_use !== true)
        return res.status(400).json({error:'Apollo paket kredisi için onay gerekli.'});
      if (!process.env.APOLLO_API_KEY) return res.status(503).json({error:'Apollo bağlantısı tanımlı değil.'});
      const { enrichApproved } = await import('../travis/card-contacts.mjs');
      try {
        return res.status(200).json(await enrichApproved(db,contacts,{
          id:lead_id,country:countryCode,space:space[0].id,role:member[0].role,confirmed:manual
        }));
      } catch (e) {
        if ([403,409,422].includes(e.status)) return res.status(e.status).json({error:e.message});
        return res.status(502).json({error:'Apollo kontrolü tamamlanamadı. Kartı ve paket kullanımını kontrol edin.'});
      }
    }
    if (action==='start') {
      if (!['ANTHROPIC_API_KEY','GEMINI_API_KEY','APOLLO_API_KEY','TAVILY_API_KEY','APIFY_API_TOKEN'].every(k=>process.env[k]))
        return res.status(503).json({error:'Travis servis ayarları eksik. Tarama başlatılmadı.'});
      const {run,conflict}=await startStagedRun(sb,jwt,user.id,space[0].id,countryCode);
      if (conflict || run.strategy.version!==version || run.strategy.lock)
        return res.status(409).json({error:'Devam eden araştırma var. Yeni bir işlem başlatılmadı.'});
      return res.status(200).json({run_id:run.id,...report(run.strategy,run.usage||{})});
    }
    if (action!=='step' || !validId(run_id)) return res.status(400).json({error:'Geçersiz araştırma isteği'});
    const [run]=await db('travis_runs?select=*&id=eq.'+run_id+'&user_id=eq.'+user.id+'&status=eq.running&limit=1');
    if (!run || run.strategy?.target_country!==countryCode || run.strategy.space_id!==space[0].id)
      return res.status(404).json({error:'Çalışan araştırma bulunamadı'});
    if (req.body.phase!==run.strategy.phase) return res.status(409).json({error:'Araştırma adımı değişti. Yeniden açın.'});
    return res.status(200).json({run_id,...await advance(db,run,io)});
  } catch (error) {
    const code=[409,502].includes(error.status)?error.status:500;
    return res.status(code).json({error:code===500?'Travis kaydı işlenemedi.':error.message});
  }
}
