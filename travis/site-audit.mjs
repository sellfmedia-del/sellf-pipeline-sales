// Public storefront samples only. Keep observations separate from publication dates.
import { canonical, key, plain, trim } from './source-text.mjs';

const category = /\/(?:collections?|categor(?:y|ies)|kategoriler|kategori|shop|shop-by|c|urunler|products)(?:\/[^/?#]+)|\/[^/]+-c-\d+\/?$/i;
const product = /\/(?:products?|urun|p|pdp)\/[^/?#]+|\/[^/]+-p-\d+\/?$/i;
const forbidden = /(?:cart|checkout|basket|sepet|odeme|order|account|login|logout|register|subscribe|delete|remove|add-to|wishlist|payment|redirect|callback|\.json|\.xml|\.pdf|\.zip|%)/i;
const attr = (tag,name) => plain(tag.match(new RegExp('\\s'+name+'\\s*=\\s*(?:"([^"]*)"|\\x27([^\\x27]*)\\x27|([^\\s>]+))','i'))?.slice(1).find(Boolean) || '');
const clean = s => trim(plain(s.replace(/<[^>]*>/g,' ')),100000);
const tagged = (html,tag) => trim(clean(html.match(new RegExp('<'+tag+'\\b[^>]*>([\\s\\S]{1,800}?)</'+tag+'>','i'))?.[1] || ''),110);

function owned(url,domain) {
  try {
    const u = new URL(url);
    return !!canonical(url) && (u.hostname===domain || u.hostname.endsWith('.'+domain)) && !u.search && !u.hash;
  } catch { return false; }
}
function pageLink(href,base,domain) {
  if (!href || href.length>320 || /[?#]/.test(href)) return '';
  try {
    const u = new URL(href,base);
    return owned(u.href,domain) && !forbidden.test(u.pathname) ? u.href : '';
  } catch { return ''; }
}

const offer = /(?:\b(?:first (?:purchase|order)|new customers?|refer a friend|welcome discount)\b|[iİ]lk (?:sipariş|alışveriş)|yeni üye|arkadaşını davet)/iu;
const discount = /(?:\d+\s*%|%\s*\d+|[$£€₺]\s*\d+|\d+\s*(?:TL|TRY|USD|GBP)\b)/iu;
const block = /(?:expired|no longer|ended|not (?:valid|seeking|looking)|excluded|terms apply only|sona erdi|geçersiz|süresi doldu|aramıyoruz)/iu;
const expansion = /\b(?:now shipping to|now delivering to|now available (?:at|in)|new stores? (?:opening|now open) in)\s+[\p{L}][\p{L} .&'-]{2,45}|artık .{3,32}(?:teslimat|gönderim|mağazalarında)|yeni mağazamız.{2,40}açıldı/iu;
const brief = /\b(?:seeking|looking for|inviting proposals from) (?:a |an )?(?:digital|marketing|advertising|creative|performance marketing|seo|media) (?:agency|partner)\b|(?:dijital|reklam|performans|pazarlama) ajansı arıyoruz/iu;
function trigger(text) {
  if (stalePromotion(text)) return '';
  if (brief.test(text)) return 'Ajans arayışı';
  if (expansion.test(text) && !/now available (?:at|in) (?:a |our |all |the |more |select |multiple |new |different |several |various |sizes?|shades?|colou?rs?|stock|store|limited |[a-z]+ sizes?)/i.test(text)) return 'Satış kanalı';
  return offer.test(text) && discount.test(text) ? 'Müşteri kazanımı' : '';
}
const sales = /\b(?:shop now|add to (?:bag|cart|basket)|buy now|order now|shop all)\b|sepete ekle|satın al|hemen al|alışverişe başla/iu;
const scale = /\b(?:[1-9]\d{1,4}|[1-9]\d{0,2}[,.]\d{3})\+?\s+(?:(?:retail|physical|owned|global)\s+)?(?:stores|shops|countries|locations|employees|stockists|retailers|mağaza|ülke|çalışan|satış noktası)/iu;
const checkout = /\b(?:checkout is (?:currently |temporarily )?(?:unavailable|disabled)|we (?:cannot|are unable to) (?:currently )?accept (?:online )?(?:orders|payments))\b|(?:şu anda|geçici olarak) (?:ödeme|sipariş) alamıyoruz/iu;

// Commercial context only. These phrases must not become audit failures or buying signals.
const business = [
  /\b(?:subscribe (?:and|&) save|monthly subscription|subscribe (?:for|to) (?:monthly|regular) deliveries|auto[- ]?ship)\b|abonelik/iu,
  /\b(?:rewards program(?:me)?|loyalty program(?:me)?|refer a friend|earn points)\b|sadakat programı|arkadaşını davet/iu,
  /\b(?:corporate gift(?:ing|s)|wholesale (?:orders|inquiries|partners)|become a (?:retailer|stockist|dealer))\b|kurumsal hediye|toptan satış|bayi başvurusu/iu,
  /\b(?:build (?:a|your) bundle|bundle (?:and|&) save|buy [1-9] get [1-9])\b|paket indirimi/iu
];
const ancillary=/(?:^|[\s_/-])(?:e[- ]?)?gift[-_ ]?(?:cards?|certificates?|vouchers?)\b|hediye[-_ ]?(?:kart|çeki)|(?:^|[-_/ ])(?:archived?|old|discontinued|shipping-protection|warranty)(?:$|[-_/ ])/iu;
const seasons=[
  [/mother[’']?s day|anneler günü/iu,[2,3,4,5]],
  [/father[’']?s day|babalar günü/iu,[5,6]],
  [/valentine[’']?s day|sevgililer günü/iu,[1,2]],
  [/black friday|cyber monday|efsane kasım/iu,[10,11,12]],
  [/halloween/iu,[9,10]],
  [/christmas|year[- ]end|yılbaşı/iu,[11,12,1]]
];

// A retrieval date is never a campaign start date. Exclude inconsistent
// seasonal banners and expired copy, even if the storefront still serves it.
export function stalePromotion(text,now=new Date()) {
  if (!text) return false;
  if (block.test(text) || seasons.some(([re,months])=>re.test(text) && !months.includes(now.getUTCMonth()+1))) return true;
  const end=text.match(/(?:ends?|valid (?:through|until)|expires?|until)\s+(?:on\s+)?(20\d\d-\d\d-\d\d|[a-z]{3,9} \d{1,2},? 20\d\d|\d{1,2} [a-z]{3,9} 20\d\d)/i);
  if (end && Date.parse(end[1]+' UTC')<Date.parse(now.toISOString().slice(0,10))) return true;
  const year=text.match(/(?:sale|campaign|friday|monday|christmas|day)\s+(20\d\d)|(20\d\d)\s+(?:sale|campaign|black friday|christmas|mother[’']?s day)/iu);
  return !!year && Number(year[1] || year[2])!==now.getUTCFullYear();
}

function snippet(text, pattern, padding=45) {
  const m = text.match(pattern);
  if (!m) return '';
  const start=Math.max(0,m.index-padding), end=m.index+m[0].length+padding;
  const left=start>0 ? text.indexOf(' ',start) : 0;
  const right=end<text.length ? text.lastIndexOf(' ',end) : text.length;
  return trim(text.slice(left>=0 && left<m.index?left:m.index,Math.max(right,m.index+m[0].length)),164);
}

// Parse only explicit, positive markers. Missing tags, consent walls and
// partial HTML never establish an absent tracking setup or a broken shop.
export function siteSnapshot(html,base,domain) {
  const url = new URL(base);
  url.hash='';
  url.search='';
  if (!owned(url.href,domain)) return null;
  const markup = html.replace(/<!--[\s\S]*?(?:-->|$)/g,' ');
  const document = markup.replace(/<(script|style|noscript|template|svg)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi,' ');
  const text = clean(document);
  if (!text || /just a moment|access denied|verify you are human|captcha challenge|page not found|sayfa bulunamadı/i.test(text.slice(0,250))) return null;
  // Prioritize a visible sales call to action over decorative catalogue links.
  // Follow only safe, first-party destinations. Never submit forms or add items.
  const promo=[];
  for (const [tag,label] of document.matchAll(/<a\s[^>]{1,1500}>([^<]{2,80})<\/a>/gi)) {
    if(!sales.test(label)) continue;
    const dest=pageLink(attr(tag,'href'),url,domain);
    if (dest && /\/(?:pages|offers|campaigns|landing|kampanya|kampanyalar)\/[\w-]+\/?$/i.test(new URL(dest).pathname)
      && !promo.includes(dest) && dest!==url.href) promo.push(dest);
    if(promo.length===2) break;
  }
  const links = {category:[],product:[]};
  for (const [tag] of document.matchAll(/<a\s[^>]{1,1500}>/gi)) {
    const link = pageLink(attr(tag,'href'),url,domain);
    if (!link || link===url.href) continue;
    const path = new URL(link).pathname;
    if (ancillary.test(path)) continue;
    const group = product.test(path) ? links.product : category.test(path) ? links.category : null;
    if (group && group.length<4 && !group.includes(link)) group.push(link);
    if (links.product.length===4 && links.category.length===4) break;
  }
  const head = document.split(/<\/head>|<body\b/i,1)[0];
  const robots = [...head.matchAll(/<meta\s[^>]{1,1000}>/gi)].some(([tag])=>
    /^(robots|googlebot)$/i.test(attr(tag,'name')) && /(?:^|[,\s])(?:noindex|none)(?:$|[,\s])/i.test(attr(tag,'content')));
  const canon = [...head.matchAll(/<link\s[^>]{1,1000}>/gi)].find(([tag])=>attr(tag,'rel').toLowerCase()==='canonical');
  const declared = canon && pageLink(attr(canon[0],'href'),url,domain);
  const tags = [];
  if (/fbq\s*\(\s*['"]init['"]|connect\.facebook\.net\/[^"']+\/fbevents\.js/i.test(markup)) tags.push('Meta Pixel');
  if (/\bAW-\d{5,}\b/.test(markup)) tags.push('Google Ads');
  if (/googletagmanager\.com\/gtm\.js|\bGTM-[A-Z0-9]{4,}\b/.test(markup)) tags.push('Google Tag Manager');
  if (/gtag\s*\(\s*['"]config['"]\s*,\s*['"]G-[0-9A-Z]+/.test(markup)) tags.push('GA4');
  const promotion = [brief,expansion,offer].map(pattern=>snippet(text,pattern,72)).find(trigger) || '';
  const context=business.map(pattern=>snippet(text,pattern,44)).filter(s=>s && !stalePromotion(s));
  const h1=tagged(document,'h1');
  // Only couple a displayed price to a product if it immediately follows
  // the heading. Shipping thresholds and sitewide banners are not prices.
  const at=h1?text.indexOf(h1):-1;
  const price=at<0?'':text.slice(at+h1.length,at+h1.length+55).match(
    /^\s*(?:(?:regular |sale )?price[: ]+)?(?:[$€£₺]\s?\d[\d,.]*|\d[\d,.]*\s?(?:USD|GBP|TRY|TL)\b)/i)?.[0].trim();
  const language = attr(document.match(/<html\b[^>]*>/i)?.[0] || '','lang').toLowerCase().split('-')[0];
  const locale = url.pathname.match(/^\/(tr|en)(?:-[a-z]{2})?\//i)?.[1]?.toLowerCase();
  return {
    url:url.href, links, promo, tags, title:tagged(document,'title'), h1, price,
    noindex:robots, homeCanonical:!!declared && new URL(declared).pathname==='/' && url.pathname!=='/',
    langConflict:locale && ['tr','en'].includes(language) && locale!==language ? locale+' / '+language : '',
    campaign:promotion, context,
    scale:snippet(text,scale,35), sales:sales.test(text), checkout:snippet(text,checkout,28)
  };
}

export async function auditBrand(target, io) {
  const {domain,store} = target;
  const observedAt = new Date().toISOString();
  const pages = new Map();
  const visited = new Set();
  let unavailable = 0;
  const issues = [];
  function add(kind,proof,strong=false) {
    if (!issues.some(i=>i.kind===kind)) issues.push({kind,proof,strong});
  }
  if (store && owned(store.url,domain)) pages.set(store.url,{...store,kind:'home'});
  async function read(kind,links) {
    const urls = [...new Set(links)].filter(url=>!visited.has(url) && !pages.has(url) &&
      pageLink(url,store.url,domain)===url).slice(0,2);
    urls.forEach(url=>visited.add(url));
    const results = await Promise.allSettled(urls.map(url=>io.inspect(url,domain,true)));
    results.forEach((r,i)=>{
      const page = r.value?.store;
      if (page && owned(page.url,domain) && !pages.has(page.url) && new URL(page.url).pathname!=='/')
        pages.set(page.url,{...page,kind});
      else {
        unavailable++;
        if ([404,410].includes(r.value?.status) && r.value.url===urls[i]) {
          const parent = [...pages.values()].find(p=>(kind==='promo'?p.promo:p.links[kind])?.includes(urls[i]));
          if (parent) add(kind==='promo'?'Kampanya bağlantısı':'Satış bağlantısı',[
            {url:parent.url,fact:'Mağaza sayfasında bağlantı mevcut'},
            {url:urls[i],fact:'Bağlantının HTTP yanıtı '+r.value.status}
          ],true);
        }
      }
    });
  }
  if (pages.size && io.inspect) {
    await Promise.all([read('category',store.links.category),
      store.promo?.length ? read('promo',store.promo) : null]);
    await read('product',[...pages.values()].flatMap(p=>p.links.product));
  }
  const list=[...pages.values()];
  const catalogue=list.filter(p=>p.kind!=='home' && p.kind!=='promo' && p.h1 && !ancillary.test(p.h1) &&
    !stalePromotion(p.h1) && (p.sales || p.links.product.length));
  const proof = (p,fact)=>({url:p.url,fact});
  for (const p of list) {
    if (p.checkout && p.sales) add('Sipariş engeli',[proof(p,p.checkout)],true);
  }
  for (const [flag,kind,fact] of [
    ['noindex','SEO','HTML robots talimatı indekslemeyi kapatıyor'],
    ['homeCanonical','Kanonik adres','Kanonik adres ana sayfayı gösteriyor'],
    ['langConflict','Yerelleştirme','Adres ve HTML dil kodları farklı']
  ]) {
    const hits=catalogue.filter(p=>p[flag]);
    if (hits.length) add(kind,hits.slice(0,2).map(p=>proof(p,fact+' · '+(flag==='langConflict'?p.langConflict:p.h1))),
      hits.length>=2 && flag!=='langConflict');
  }
  for (const p of catalogue) {
    const twin=catalogue.find(q=>q.kind===p.kind && q.url!==p.url && key(q.h1)!==key(p.h1) &&
      key(p.title).length>=3 && key(p.title)===key(q.title));
    if (twin) add('Tekrarlanan SEO başlığı',[p,twin].map(q=>proof(q,'H1 '+q.h1+' · HTML başlığı '+q.title)));
  }
  const drive=list.some(p=>p.sales) && (list.find(p=>brief.test(p.campaign)) || list.find(p=>p.campaign));
  const size=list.find(p=>p.scale);
  const background = owned(target.siteUrl,domain) && snippet(target.site || '',scale,35);
  const tags=[...new Set(list.flatMap(p=>p.tags))];
  issues.sort((a,b)=>Number(b.strong)-Number(a.strong));
  const context=[];
  for (const page of list) {
    for (const fact of page.context || [page.business]) {
      if (fact && !stalePromotion(fact) && !context.some(p=>key(p.fact)===key(fact))) context.push(proof(page,fact));
    }
  }
  const products=[];
  for (const page of catalogue.filter(p=>p.kind==='product')) {
    if (!products.some(p=>key(p.fact)===key(page.h1))) products.push({...proof(page,page.h1),price:page.price});
  }
  const collection=catalogue.find(p=>p.kind==='category');
  return {observedAt, pages:list.length, unavailable, tags, issues,
    context:context.slice(0,2), products:products.slice(0,2), collection:collection && proof(collection,collection.h1),
    campaign:drive ? {...proof(drive,drive.campaign),kind:trigger(drive.campaign)} : null, scale:size ? proof(size,size.scale) : background ? {url:target.siteUrl,fact:background} : undefined};
}

export function liveEvidence(audit,domain) {
  const drive=audit?.campaign;
  if (!drive || !owned(drive.url,domain) || !drive.kind || trigger(drive.fact)!==drive.kind) return false;
  const age=Date.now()-Date.parse(audit.observedAt);
  return age>=0 && age<3600000 && !!audit.issues[0]?.proof.length &&
    audit.issues.every(issue=>issue.proof.every(p=>owned(p.url,domain) && p.fact));
}

export function auditSummary(audit,company) {
  return { company, pages:audit.pages, unavailable:audit.unavailable, tags:audit.tags,
    findings:audit.issues.map(i=>i.kind), campaign:audit.campaign?.kind, observedAt:audit.observedAt };
}

export function campaignProof(audit,quote) {
  return typeof quote==='string' && quote.length>=12 && quote.length<=180 && trigger(quote)===audit.campaign.kind && audit.campaign.fact.includes(quote);
}

export function scaleProof(audit,quote,domain) {
  return audit?.scale && owned(audit.scale.url,domain) && typeof quote==='string' &&
    quote.length>=12 && scale.test(quote) && audit.scale.fact.includes(quote);
}
