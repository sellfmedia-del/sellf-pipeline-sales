import { canonical, domainOf, key, plain, trim, fresh, selectSources, potential } from './quality.mjs';
import { excludedBuyer, excludedSource, signalRank } from './signals.mjs';
import { discovery, uniqueBrands } from './brands.mjs';

const names = {US:'United States',UK:'United Kingdom',TR:'Türkiye'};
const trSectors=['kozmetik kişisel bakım','giyim ayakkabı','mobilya ev dekorasyon','gıda içecek',
  'spor outdoor','bebek evcil hayvan','sağlıklı yaşam','tüketici elektroniği'];
export function sourceQueries(country,focus,sector) {
  const tr=country==='TR', market=names[country]+' '+(tr?trSectors[sector]:focus);
  return {
    web:tr ? [market+' markası e-ticaret performans pazarlama uzmanı iş ilanı OR dijital ajans arıyor',
      market+' fuar katılımcıları üretici markalar yeni satış kanalı mağaza açılışı'] :
      [market+' DTC brand "paid media" OR "performance marketing" hiring ecommerce careers -agency -recruitment',
       market+' independent consumer brands exhibitor directory OR retail launch OR new distribution'],
    linkedin:tr ? [market+' "ajans arıyoruz"',market+' "e-ticaret" iş ilanı',market+' yeni satış kanalı'] :
      [market+' "looking for an agency"',market+' "hiring" performance marketing',market+' retail launch']
  };
}

const normalize=s=>' '+plain(s).normalize('NFKD').toLowerCase().replace(/ı/g,'i').replace(/\p{M}/gu,'')
  .replace(/[^\p{L}\p{N}]+/gu,' ').trim()+' ';
const textOf=r=>r.title+' '+r.content;
const contains=(row,name)=>normalize(textOf(row)).includes(normalize(name));
const directoryNoise=/jobs in |open roles|we are a recruitment|job description template|iş ilanları|ads library tutorial/iu;
const industry=/retail|e-?commerce|online store|consumer|beauty|fashion|exhibitor|direct.to.consumer|DTC|digital marketing|paid media|e-ticaret|katılımcı|perakende|marka/iu;
function sourceRows(rows,country) {
  const result=new Map();
  for(const raw of rows) {
    const url=canonical(raw?.url);
    const row={url, title:trim(plain(raw?.title),165), content:trim(plain(raw?.content || raw?.snippet),380),
      published_date:raw?.published_date||null, source_type:raw?.source_type};
    if(!url || result.has(url) || directoryNoise.test(row.title) || excludedSource(row,country)) continue;
    if(row.published_date && !fresh(row.published_date)) continue;
    if(!potential(row) && !industry.test(textOf(row))) continue;
    result.set(url,row);
  }
  return [...result.values()].sort((a,b)=>signalRank(b)-signalRank(a)).slice(0,36);
}

// Name and domain from a directory stay bound together. On articles without
// a domain, only a literal named buyer can proceed to first-party verification.
export function bindPicks(picks,entries,rows,skip,limit=14) {
  const out=[];
  for(const p of picks.slice(0,20)) {
    const company=trim(p?.company,80), domain=domainOf(p?.domain);
    const listed=entries.find(e=>key(e.company)===key(company) && e.domain===domain);
    if (listed) {
      out.push({company:listed.company,domain,origin:listed});
      continue;
    }
    const row=Number.isInteger(p?.source) && rows[p.source];
    if (!row || !contains(row,company) || entries.some(e=>e.domain===domain || key(e.company)===key(company)) ||
        !key(domain.split('.')[0]).includes(key(company)) && !textOf(row).toLowerCase().includes(domain)) {
      skip({company},'Kaynakta aynı marka ve alan adı doğrulanamadı');
      continue;
    }
    const kind=row.source_type==='linkedin_post'?'LinkedIn':/exhibitor|fuar|katılımcı/iu.test(textOf(row))?'Fuar':'Sektörel kaynak';
    out.push({company,domain,origin:{kind,url:row.url}});
  }
  // Deterministic backfill never invents a brand if extraction returns few results.
  // Dated advertisers may be outside Gemini's selection. Keep their original
  // domain-bound records, then fill remaining space with unreviewed stores.
  for(const entry of entries.filter(e=>e.ad)) {
    if (!out.some(t=>t.domain===entry.domain || key(t.company)===key(entry.company)))
      out.push({company:entry.company,domain:entry.domain,origin:entry});
  }
  if (out.length>limit) out.sort((a,b)=>Number(!!b.origin.ad)-Number(!!a.origin.ad));
  for(const entry of entries) {
    if (out.length>=limit) break;
    if (!out.some(t=>t.domain===entry.domain || key(t.company)===key(entry.company)))
      out.push({company:entry.company,domain:entry.domain,origin:entry});
  }
  return out;
}

export function employeeBand(text) {
  const hit=trim(text,6000).match(/(?:^|[^\d.,])(\d{1,3}(?:[,.]\d{3})?|\d{4,6})(?:\s*[-–]\s*(\d{1,6}))?(\+)?\s+(?:full.time\s+)?(?:employees|team members|çalışan|personel|kişilik ekip)/iu);
  if(!hit) return '';
  const low=Number(hit[1].replace(/[,.]/g,'')), high=Number(hit[2]||low);
  if (low>250) return 'large';
  if (high<20 && !hit[3]) return 'small';
  return !hit[3] && low>=20 && high<=250 && high>=low?'target':'';
}

export async function sourcePool(io,country,history,prior,retry,known,usage,state,reserve,skip) {
  const {focus,sector,prompt}=discovery(country,history.best,prior,retry);
  usage.focus=focus;
  const recent=new Set(prior.flatMap(r=>r.usage?.brand_domains || []));
  const queries=sourceQueries(country,focus,sector);
  const tasks=[['Dizinler',()=>io.directory(country,focus,prior[0]?.usage?.rotation || 0)]];
  usage.rotation=((prior[0]?.usage?.rotation || 0)+1)%997;
  // The two basic requests share the former two-credit news reservation.
  if (io.seedSearch && await reserve('news')) tasks.push(['Keşif',()=>io.seedSearch(queries.web)]);
  if (io.seedSearch && await reserve('linkedin')) tasks.push(['LinkedIn',()=>io.linkedin(queries.linkedin)]);
  if (io.seedSearch) tasks.push(['RSS',async()=>{
    const feeds=await Promise.allSettled(io.feeds(country));
    if(feeds.some(f=>f.status==='rejected')) state.warnings.push('Bazı RSS kaynakları alınamadı.');
    return feeds.flatMap(f=>f.status==='fulfilled'?f.value:[]);
  }]);
  const settled=await Promise.allSettled(tasks.map(async ([,fn])=>fn()));
  const collected=[...retry];
  let directory={entries:[]};
  settled.forEach((r,i)=>{
    if (r.status==='rejected') state.warnings.push(tasks[i][0]+' kaynağı alınamadı.');
    else if (i===0) directory=r.value;
    else if (Array.isArray(r.value)) collected.push(...r.value);
  });
  if (directory.failures) state.warnings.push(directory.failures+' dizin veya reklam sayfası alınamadı.');
  const entries=[], used=new Set([...known,...recent]);
  for (const e of directory.entries) {
    if (used.has(e.domain)||used.has(key(e.company))||!canonical(e.url)||excludedBuyer(e.company,e.domain)) continue;
    entries.push(e);
    used.add(e.domain); used.add(key(e.company));
  }
  const rows=sourceRows(collected,country);
  usage.discovery={directories:entries.length, ads:entries.filter(e=>e.ad).length, sources:rows.length, profiles:directory.profiles||0};
  if (!entries.length&&!rows.length) {
    state.warnings.push('Doğrulanabilir marka kaynağı bulunamadı. Model çağrısı yapılmadı.');
    return {pool:[],events:[]};
  }
  const input={listings:entries.map(e=>[e.company,e.domain,e.kind]),sources:rows.map((r,source)=>({
    source,title:r.title,body:trim(r.content,270),date:r.published_date
  }))};
  while (Buffer.byteLength(prompt+JSON.stringify(input))>38000 && input.sources.length) input.sources.pop();
  if (!(await reserve('gemini'))) throw Error('Marka araştırma bütçesi yetersiz');
  const picks=await io.screen(prompt+JSON.stringify(input));
  const limit=io.seedSearch?20:14;
  const bound=bindPicks(picks,entries,rows.slice(0,input.sources.length),skip,limit);
  const pool=uniqueBrands(bound,known,recent,skip,limit);
  return {pool,events:selectSources(collected,new Set(),country)};
}
