import { boundedText, counted } from './budget.mjs';
import { canonical, domainOf, key, trim } from './quality.mjs';

async function post(url, headers, body, timeout = 45000) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
    redirect: 'error',
    signal: AbortSignal.timeout(timeout),
  });
  if (!res.ok) throw Error('Servis HTTP ' + res.status);
  return res.json();
}
function parse(text, field) {
  const data = JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/gi, ''));
  if (!Array.isArray(data[field])) throw Error('Eksik sonuç');
  return data[field];
}

const geo = { TR: 'Türkiye', UK: 'United Kingdom', US: 'US headquartered American' };
export function plan(country, history = {}, counts = {}, previous = '') {
  const tr = country === 'TR';
  const market = geo[country];
  // Avoid repeating an identical paid query on consecutive runs.
  const sectors = tr ? ['perakende', 'tüketici markası', 'üretici marka'] :
    ['retail', 'consumer goods', 'DTC'];
  const slot = (sectors.indexOf(previous) + 1) % sectors.length;
  const focus = sectors[slot];
  const target = market + ' ' + focus;
  const negative = tr ? '-belediye -bakanlık -kamu' : '-government -police -council -nonprofit';
  const news = tr
    ? 'marka yeni yatırım aldı OR ihracata başladı OR yeni pazara açıldı OR ürün lansmanı'
    : 'brands "funding" OR "new distribution" OR "launches" OR "enters new market"';
  const hiring = tr
    ? 'marka kariyer "e-ticaret" OR "growth" OR "performans pazarlama" OR "SEO" OR "CRM" iş ilanı'
    : 'brand careers hiring "performance marketing" OR "head of growth" OR "ecommerce" OR "SEO" OR "CRM"';
  const posts = tr ? [
    'markamız için dijital ajans arıyoruz',
    'yeni pazarlama direktörü atandı',
    'markamız yeni satış kanalı ihracat'
  ] : [
    'brand looking for a marketing agency',
    'brand appoints new CMO',
    'brand launches new retail channel'
  ];
  const groups = ['agency','leadership','expansion'];
  const linkedin = groups.map((tag,i) => ({ tag, q:target+' '+posts[i] }))
    .sort((a,b) => (counts[a.tag] || 0) - (counts[b.tag] || 0)).map(x=>x.q);
  const prior = sectors.includes(history.best) && previous !== history.best ? history.best : focus;
  return { news: [market, prior, news, negative].join(' '), direct: [target, hiring, negative].join(' '),
    linkedin, focus:prior };
}

export async function linkedin(queries) {
  const rows = await post(
    'https://api.apify.com/v2/acts/harvestapi~linkedin-post-search/run-sync-get-dataset-items?maxTotalChargeUsd=0.02&timeout=55',
    { Authorization: 'Bearer ' + process.env.APIFY_API_TOKEN },
    {
      maxPosts: 5,
      postedLimit: 'month',
      sortBy: 'date',
      scrapeComments: false,
      scrapeReactions: false,
      searchQueries: queries,
    },
    65000,
  );
  return rows
    .filter((p) => /^(?:https:\/\/)(?:[\w-]+\.)?linkedin\.com\//i.test(p.linkedinUrl))
    .slice(0, 10)
    .map((p) => ({
      url: p.linkedinUrl,
      title: trim(p.author?.name),
      content: trim(p.content, 1500),
      published_date: p.postedAt?.date,
      source_type: 'linkedin_post',
    }));
}

export async function screen(prompt) {
  const base = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:';
  const headers = { 'x-goog-api-key': process.env.GEMINI_API_KEY };
  const contents = [{ parts: [{ text: boundedText(prompt, 38500) }] }];
  counted((await post(base + 'countTokens', headers, { contents }, 12000)).totalTokens, 39000);
  const r = await post(base + 'generateContent', headers, {
    contents,
    generationConfig: {
      maxOutputTokens: 2200,
      responseMimeType: 'application/json',
      thinkingConfig: { thinkingLevel: 'minimal' },
    },
  });
  const answer = r.candidates?.[0];
  if (answer?.finishReason !== 'STOP') throw Error('Ön eleme tamamlanmadı');
  return parse(
    answer.content.parts
      .filter((p) => !p.thought)
      .map((p) => p.text)
      .join(''),
    'picks',
  );
}

export async function judge(prompt, retry = false) {
  const base = 'https://api.anthropic.com/v1/messages';
  const headers = { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' };
  const request = {
    model: 'claude-sonnet-5',
    messages: [{ role: 'user', content: boundedText(prompt, retry ? 2450 : 11000) }],
  };
  counted((await post(base + '/count_tokens', headers, request, 12000)).input_tokens, retry ? 2500 : 11500);
  const r = await post(
    base,
    headers,
    { ...request, max_tokens: retry ? 800 : 3600, thinking: { type: 'disabled' } },
    90000,
  );
  if (r.stop_reason !== 'end_turn') throw Error('Değerlendirme tamamlanmadı');
  return parse(
    r.content
      .filter((p) => p.type === 'text')
      .map((p) => p.text)
      .join(''),
    'verdicts',
  );
}

const senior =
  /\b(ceo|cmo|cfo|chief|owner|founder|director|vp|vice president|head of|general manager|managing partner|president)\b|kurucu|genel müdür|direktör/i;
const apollo = (path, body) =>
  post('https://api.apollo.io/api/v1/' + path, { 'x-api-key': process.env.APOLLO_API_KEY }, body, 12000);
export function contact(p, domain, country = '') {
  const name = trim(p?.name || [p?.first_name, p?.last_name].filter(Boolean).join(' '), 100);
  const email = trim(p?.email, 180).toLowerCase(),
    role = trim(p?.title, 140);
  const company = domainOf(p?.organization?.primary_domain || p?.account?.domain);
  if (
    !name.includes(' ') ||
    !senior.test(role) ||
    /assistant to|former|ex-director/i.test(role) ||
    !/^[^\s@]+@[^\s@]+$/.test(email) ||
    !email.endsWith('@' + domain) ||
    /^(info|hello|support|contact|sales|office|iletisim|marketing|admin|hr|team)@/i.test(email) ||
    (company && company !== domain) ||
    p?.email_status !== 'verified'
  )
    return null;
  if (
    /\b(human resources|people|talent|recruitment|legal|athlete|information security)\b|insan kaynakları/i.test(
      role,
    )
  )
    return null;
  if (country === 'US') {
    const names = name
      .split(/\s+/)
      .map(key)
      .filter((n) => n.length > 1);
    const tokens = email.split('@')[0].split(/[._-]/).filter(Boolean);
    if (!tokens.every((t) => t.length < 4 || names.some((n) => n.startsWith(t) || t.startsWith(n))))
      return null;
  }
  const url = canonical(p.linkedin_url);
  return {
    name,
    email,
    role,
    verification: 'apollo_verified',
    source_url: /^https:\/\/(?:[\w-]+\.)?linkedin\.com\/in\//i.test(url) ? url : null,
  };
}

// One standard business-email match at a time. Never initiate waterfall,
// personal email, mobile, credit purchase or a paid secondary fallback.
export async function contacts(candidate, usage, savedOnly = false) {
  const { domain, required, manual, existing = [] } = candidate;
  usage.matches ??= 0;
  const found = [];
  if (!domain || !required) return found;
  const limit = manual ? 2 : 8;
  const relevant = p => !manual || /marketing|growth|commerce|digital|acquisition|brand|crm|performance|pazarlama|dijital|e-ticaret|marka|(?:^|\b)(?:ceo|cmo|founder|owner|general manager|president|managing director|chief executive officer)\b|kurucu|genel müdür/i.test(p.title);
  const known = p => existing.concat(found).some(c => c.email && (
    (p.id && c.apollo_id === p.id) ||
    (p.email && c.email.toLowerCase() === p.email.toLowerCase()) ||
    (p.linkedin_url && c.source_url === p.linkedin_url) ||
    (p.name && key(c.name) === key(p.name))));
  function add(p) {
    if (!p || !relevant(p)) return;
    const c = contact(p, domain, candidate.country);
    const id = p.person_id || p.id;
    if (c && !known({...c,id})) found.push(id ? {...c,apollo_id:id} : c);
  }
  try {
    const saved = await apollo('contacts/search', { q_keywords: domain, page: 1, per_page: 25 });
    for (const p of saved.contacts || []) add(p);
  } catch {
    usage.savedUnavailable = true;
    if (manual) usage.partial = true;
  }
  if (savedOnly || found.length >= required || usage.matches >= limit) return found.slice(0, required);
  try {
    const { people = [] } = await apollo('mixed_people/api_search', {
      q_organization_domains_list: [domain],
      person_seniorities: ['owner', 'founder', 'c_suite', 'vp', 'head', 'director'],
      page: 1,
      per_page: 30,
    });
    const priority = (p) =>
      Number(key(p.title) === key(candidate.role)) * 3 +
      Number(/marketing|growth|commerce|pazarlama|cmo/i.test(p.title)) * 2 +
      Number(key(p.first_name) && key(candidate.signal).includes(key(p.first_name)));
    const ordered = people
      .filter((p) => p.id && p.has_email !== false && senior.test(p.title) && relevant(p) && !known(p) &&
        (!manual || (!/former|assistant to|ex-director|talent|recruitment|human resources/i.test(p.title) &&
          (!p.organization?.primary_domain || domainOf(p.organization.primary_domain) === domain))))
      .sort((a, b) => priority(b) - priority(a));
    const seen = new Set();
    let attempts = 0;
    for (const p of ordered) {
      if (found.length >= required || usage.matches >= limit || attempts >= required + 1) break;
      if (known(p) || seen.has(p.id)) continue;
      seen.add(p.id);
      attempts++;
      usage.matches++;
      const { person } = await apollo('people/match', {
        id: p.id,
        reveal_personal_emails: false,
        reveal_phone_number: false,
        run_waterfall_email: false,
        run_waterfall_phone: false,
      });
      if (person?.id === p.id) add(person);
    }
  } catch (err) {
    if (!manual || !found.length) throw err;
    usage.partial = true;
  }
  return found.slice(0, required);
}
