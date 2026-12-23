import {canonical, domainOf, key, plain, trim} from './source-text.mjs';

// Read only public, server-rendered listings. Never turn a country listing into
// origin proof, a technology tag into ad spend, or a refresh into a launch.
const sectors = {
  'beauty and personal care':['skincare','skincare','haircare'],
  'apparel and footwear':['footwear','womens-apparel','footwear'],
  'home and furniture':['furniture','furniture','home-decor'],
  'food and beverages':['food','snacks','beverages'],
  'sports and outdoor':['sports','activewear','outdoor-camping'],
  'baby and pet supplies':['toys','kids-baby','pets'],
  'health and wellness':['supplements','supplements','dental'],
  'consumer electronics':['computing','consumer-tech','personal-care-devices']
};
const pack='https://adpackery.com', radar='https://adradar.digital';
const label = s=>trim(plain(s || '').replace(/<[^>]*>/g,' ').replace(/[®™]/g,''),90);
function host(url) {
  const u=canonical(url);
  return u ? domainOf(new URL(u).hostname) : '';
}
function freshDate(value) {
  if (!/^\d{4}-\d\d-\d\d$/.test(value)) return false;
  const age=Date.now()-Date.parse(value);
  return age>=0 && age<30*86400000;
}

export function stores(html,url) {
  const entries=[];
  const add=(company,domain)=>{
    company=label(company);
    if (key(company).length>=3 && domain && company.length<=38)
      entries.push({company,domain,url,kind:'Shopify'});
  };
  if (host(url)==='tidrs.com') {
    for(const [row] of html.matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi)) {
      const pair=row.match(/class="store_name"[^>]*>[\s\S]*?<b>([^<]+)<\/b>\s*<span class="d">([^<]+)</i);
      if (pair) add(pair[1],host('https://'+pair[2]));
    }
  } else if (host(url)==='sellercenter.io') {
    for(const [,link,name] of html.matchAll(/class="shop-name">\s*<a href="([^"]+)"[^>]*>([^<]+)</gi)) add(name,host(link));
  } else if (host(url)==='storeleads.app') {
    for(const [,name,link] of html.matchAll(/data-title="Name">([^<]+)<\/div>\s*<div[^>]*data-title="Domain">\s*<a[^>]*href="([^"]+)"/gi)) add(name,host(link));
  }
  return entries;
}

export function advertiser(html,url) {
  let company,domain,date,fact,platform;
  if (/^https:\/\/adpackery\.com\/brands\/[a-z0-9-]+$/.test(url)) {
    for(const [,body] of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/gi)) {
      let data;
      try { data=JSON.parse(body); } catch { continue; }
      if(data?.url!==url || data.about?.['@type']!=='Organization') continue;
      company=label(data.about.name);
      domain=host(data.about.url);
      date=data.dateModified;
      fact=trim(data.name,160);
      if (!/(?:Meta|Facebook & Instagram) Ads:\s*[1-9][\d,]* Active\b/i.test(fact)) return null;
      platform='Meta';
      break;
    }
  } else if (/^https:\/\/adradar\.digital\/ads\/[a-z0-9-]+\/$/.test(url)) {
    const description=plain(html.match(/<meta content="([^"]+)" name="description"/i)?.[1] || '');
    const match=description.match(/^(.{3,38}?) ads: ([\d,]+) active on Meta, ([\d,]+) on Google\./i);
    if (!match || !(parseInt(match[2]) || parseInt(match[3]))) return null;
    company=label(match[1]);
    date=html.match(/"dateModified":\s*"([\d-]+)"/)?.[1];
    if (!date || Date.parse(description.match(/Data from ([A-Za-z]+ \d+, \d{4})/i)?.[1]+' UTC')!==Date.parse(date)) return null;
    domain=host('https://'+(html.match(/data-default="([\w.-]+)"/)?.[1] || ''));
    platform=[parseInt(match[2])?'Meta':'',parseInt(match[3])?'Google':''].filter(Boolean).join(' + ');
    fact=match[0];
  }
  if (!company || !domain || !freshDate(date) || !key(fact).includes(key(company))) return null;
  return {company,domain,kind:platform,url,ad:{fact,date,platform,url,domain,company}};
}

// Rotation is stable within a run. Individual profile dates, not the date
// of the index or the crawl, control whether we can use advertising evidence.
export async function publicSources(country,focus,load,turn=0) {
  const [shop,...groups]=sectors[focus] || Object.values(sectors)[0];
  const urls=['https://storeleads.app/reports/shopify/'+(country==='UK'?'GB':country)+'/top-stores',
    country==='TR'?'https://sellercenter.io/research/shopify-top-stores-turkey':
      'https://tidrs.com/shopify-stores/'+shop+'-'+(country==='UK'?'gb':'us')];
  const profiles=[pack+'/ads/'+groups[Math.floor(turn/8)%2],radar+'/ads/dtc-brands/'];
  let failures=0;
  const read=async url=>{
    try { const html=await load(url); if (html) return html; } catch {}
    failures++;
    return '';
  };
  const [a,b,ads,channels]=await Promise.all([...urls,...profiles].map(read));
  const shops=[...stores(b,urls[1]),...stores(a,urls[0])];
  const domains=new Set(shops.map(s=>s.domain));
  const rotate=(list,n)=>{
    const start=(turn*n)%Math.max(1,list.length);
    return list.slice(start).concat(list.slice(0,start)).slice(0,n);
  };
  const paths=[...new Set([...ads.matchAll(/href="(\/brands\/[a-z0-9-]+)"/g)].map(m=>pack+m[1]))];
  const others=[...new Set([...channels.matchAll(/class="hubcard" href="(\/ads\/[a-z0-9-]+\/)"/g)].map(m=>radar+m[1]))];
  const matches=url=>shops.some(s=>key(url.split('/').filter(Boolean).at(-1))===key(s.domain.split('.')[0]));
  const select=(values,n)=>country==='US'?rotate(values,n):values.filter(matches).slice(0,n);
  const targets=[...select(paths,6),...select(others,2)];
  const records=await Promise.all(targets.map(async url=>advertiser(await read(url),url)));
  const active=records.filter(r=>r && (country==='US'||domains.has(r.domain)));
  // Sample the full directory across runs, including stores below the top ranks.
  return {entries:[...active,...rotate(shops,28)],failures,profiles:targets.length};
}
