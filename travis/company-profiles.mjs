import {canonical, domainOf, key, plain, trim} from './source-text.mjs';

// Only full company profiles, never job locations, search pages or employee profiles.
export function profileUrl(raw) {
  const url=canonical(raw);
  if (!url) return;
  const u=new URL(url);
  if (!(/^(?:www\.)?linkedin\.com$/.test(u.hostname) && /^\/company\/[\w-]+\/?$/i.test(u.pathname)) &&
      !(/^(?:www\.)?inc\.com$/.test(u.hostname) && /^\/profile\/[\w-]+\/?$/i.test(u.pathname))) return;
  return u.origin+u.pathname;
}
const states=/^(?:AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming)$/i;
const us=/^(?:United States(?: of America)?|U\.?S\.?(?:A\.?)?)$/i;
function american(value) {
  const parts=value.split(/\s*,\s*/);
  return us.test(parts.at(-1)) || (parts.length===2 && states.test(parts[1]) && /^[A-Za-z.' -]{2,48}$/.test(parts[0]));
}
function identity(provider,title) {
  return key(provider==='LinkedIn'?title.split(/\s+[|–-]\s+LinkedIn/i)[0]:
    title.split(/\s+(?:is a(?:n)? |[|–-] )/i)[0]);
}
function website(text) {
  const match=text.match(/\bWebsite\s*:?\s*(?:https?:\/\/)?((?:[a-z\d-]+\.)+[a-z]{2,24})(?=\/|\s|$)/i);
  return domainOf(match?.[1]);
}
function field(provider,text) {
  const label=provider==='LinkedIn'?'Headquarters':'Location';
  const re=new RegExp('(?:^|\\s)('+label+'\\s*:?\\s*([^;|]{2,85}?))(?=\\s+(?:Type|Founded|Locations|Specialties|Employees|Company size|Leadership|Website|Industry|Year Founded|Contact|Inc\\. Honors)\\b|[;|]|$)','i');
  if (provider==='LinkedIn' && (/\b(?:branch|regional|former|European|North American|US|UK|Canadian|international) headquarters\b/i.test(text) ||
      (text.match(/\bHeadquarters\b/gi)||[]).length!==1)) return;
  const match=re.exec(text);
  if (!match) return;
  const location=match[2].trim();
  if (american(location)) return match[1].trim();
  // An unqualified city is insufficient unless the same city's primary location explicitly lists US.
  if (provider!=='LinkedIn' || !/^[a-z .'-]{2,40}$/i.test(location)) return;
  const primary=text.match(/\bPrimary\s+([A-Za-z .'-]{2,40}),\s*(?:US|USA|United States)\b/i);
  if (primary && primary.index>match.index && key(primary[1])===key(location))
    return text.slice(match.index,primary.index+primary[0].length).trim();
}
export function profileProof(buyer,row) {
  const url=profileUrl(row.url);
  if (!url || !buyer.domain || !buyer.company) return;
  const provider=new URL(url).hostname.endsWith('linkedin.com')?'LinkedIn':'Inc.';
  const title=trim(plain(row.title),180);
  if (identity(provider,title)!==key(buyer.company)) return;
  const text=trim(plain(row.content || row.snippet),14000).split(/\b(?:Similar pages|People also viewed|Other companies|Featured profiles)\b/i)[0];
  if (website(text)!==buyer.domain || (text.match(/\bWebsite\b/gi)||[]).length!==1) return;
  const fact=field(provider,text);
  if (!fact || fact.length<12 || fact.length>180) return;
  return {url,provider,fact,company:buyer.company,domain:buyer.domain};
}
export function validProfileProof(buyer,proof) {
  if (!proof?.provider || proof.company!==buyer.company || proof.domain!==buyer.domain || !proof.fact) return false;
  if (profileUrl(proof.url)!==proof.url || !proof.url || proof.fact.length>180) return false;
  const provider=new URL(proof.url).hostname.endsWith('linkedin.com')?'LinkedIn':'Inc.';
  return provider===proof.provider && field(provider,proof.fact)===proof.fact;
}

export function profileQuery(targets) {
  const names=[];
  const suffix=') (site:linkedin.com/company OR site:inc.com/profile) Website Headquarters';
  for (const t of targets) {
    const next=[...names,'"'+t.company.replace(/"/g,' ')+'"'];
    if (1+next.join(' OR ').length+suffix.length<=200) names.push(next.at(-1));
  }
  return names.length?'('+names.join(' OR ')+suffix:undefined;
}

// The second basic request in the existing direct reservation is shared by the
// whole US shortlist. Profile results are never merged into dated events.
export async function resolveProfiles(targets,io,usage,state) {
  if (!targets.length) return;
  let rows=[];
  if (usage.discovery.profileSlot && usage.reserved.direct) {
    const query=profileQuery(targets);
    if (query) {
      usage.discovery.profileSlot=false;
      try { rows=await io.basic(query,true); }
      catch { state.warnings.push('Kurumsal profil araması tamamlanamadı.'); }
    }
  }
  const matches=Array.isArray(rows)?rows.filter(r=>profileUrl(r?.url)):[];
  const read=new Map();
  await Promise.all(targets.map(async target=>{
    const urls=new Set(target.profileLinks || []);
    for (const r of matches) {
      const proof=profileProof(target,r);
      if (proof) {target.originProof=proof;return;}
      const url=profileUrl(r.url);
      if (identity(url.includes('linkedin.com/')?'LinkedIn':'Inc.',trim(r.title,180))===key(target.company)) urls.add(url);
    }
    if (!io.readProfile) return;
    for (const url of [...urls].map(profileUrl).filter(Boolean).slice(0,2)) {
      if (!read.has(url)) read.set(url,Promise.resolve().then(()=>io.readProfile(url)).catch(()=>null));
      const page=await read.get(url);
      if (!page || profileUrl(page.url)!==url) continue;
      const proof=profileProof(target,page);
      if (proof) { target.originProof=proof;return; }
    }
  }));
  usage.discovery.profileMatches=targets.filter(t=>t.originProof).length;
}
