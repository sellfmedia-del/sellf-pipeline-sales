import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { advance, version } from './engine.mjs';
import { createRateReader } from './rates.mjs';
import { siteSnapshot } from './site-audit.mjs';

// Vercel's shared preview build deliberately omits Travis. Serve a self-contained
// fixture only on this API's preview deployment, with no database or provider.
export function sampleDirectory(buyers) {
  return {entries:buyers.map(({company,domain})=>({company,domain,kind:'Shopify',url:'https://stores.example/'+domain}))};
}
export async function simulate(country, modify = (_io, _tables) => {}, signalFirst=false, manualReview=false) {
  const run = {
    id: 'demo',
    user_id: 'demo',
    status: 'running',
    started_at: new Date().toISOString(),
    strategy: { version, signalFirst, manualReview, phase: 0, target_country: country, space_id: 'sample' },
    usage: {},
  };
  const tables = {
    leads: [],
    travis_leads: [],
    travis_interactions: [],
    travis_run_sources: [],
    travis_research: [],
    travis_evidence: [],
    travis_columns: [
      'Yeni Intent',
      'İlk Temas',
      'Toplantı Yapıldı',
      'Teklif Aşamasında',
      'Kazanıldı',
      'Olumsuz',
    ].map((title, sort_order) => ({ title, sort_order, id: String(sort_order), space_id: 'sample' })),
  };
  const db = async (path, options = {}) => {
    const [name, query] = path.split('?');
    if (!options.method) return name === 'travis_runs' ? [] : structuredClone(tables[name]);
    const body = structuredClone(options.body);
    if (name === 'travis_runs') {
      Object.assign(run, body);
      return [structuredClone(run)];
    }
    if (options.method === 'POST') tables[name].push(...[body].flat());
    else
      Object.assign(
        tables[name].find((l) => query === 'id=eq.' + l.id),
        body,
      );
    return [body];
  };
  const geography = { TR: 'Türkiye merkezli', UK: 'UK headquartered', US: 'American company' }[country];
  const brands = ['LumaVale', 'TeraSlate', 'NoraBrook'];
  const rows = brands.map((company, i) => ({
    title: company + ' launch',
    url: 'https://news.example/' + i,
    published_date: new Date().toISOString().slice(0, 10),
    source_type: 'rss',
    content: company + ' is launching a new retail channel with 40 stores.',
  }));
  const io = {
    directory:async()=>sampleDirectory(brands.map(company=>({company,domain:company.toLowerCase()+'.example'}))),
    rate: async () => 70,
    feeds: () => [],
    search: async (q) => rows.filter((_,i)=>q.includes(brands[i])),
    linkedin: async () => [],
    page: async (url) => brands.find((b) => url.toLowerCase().includes(b.toLowerCase())) + ' shop products ' + geography,
    screen: async () =>
      brands.map((company, index) => ({ index, company, domain: company.toLowerCase() + '.example' })),
    judge: async () =>
      brands.map((company, index) => ({
        index,
        country,
        match: true,
        points: [
          [27, 23, 15, 14, 9],
          [22, 20, 13, 12, 9],
          [16, 15, 10, 9, 7],
        ][index],
        confidence: 'high',
        fact: company + ' is launching a new retail channel',
        geography,
        scale: 'with 40 stores',
        signal: 'Yeni perakende kanalı açılıyor.',
        need: 'Mağazalara yönlendirilen satışları ölçmek gerekebilir.',
        why: 'Yerel performans kampanyaları ve CRM',
        timing: 'Açılış öncesi ölçüm planı kurulabilir.',
        risk: 'Mevcut ajansı olabilir.',
        role: 'Marketing Director',
        approach: 'Mağaza bazında artan satışları birlikte ölçmeyi önerin.',
        capacity: '40 mağaza ölçek göstergesi. Bütçe bilinmiyor.',
      })),
    contacts: async (c, usage) => {
      usage.matches += c.required;
      return ['Ada Demo', 'Umut Demo'].slice(0, c.required).map((name, i) => ({
        name,
        email: 'demo' + i + '@' + c.domain,
        role: i ? 'CEO' : 'Marketing Director',
        verification: 'örnek veri',
      }));
    },
  };
  modify(io, tables);
  let result;
  for (let i = 0; i < 4 && run.status === 'running'; i++)
    result = await advance(db, structuredClone(run), io);
  return {
    result,
    view: {
      leads: tables.travis_leads,
      columns: tables.travis_columns,
      research: tables.travis_research,
      evidence: tables.travis_evidence,
      spaces: [{ id: 'sample', name: 'Travis · Örnek' }],
      activeSpace: 'sample',
    },
  };
}

// Exercise the site-only path in Vercel preview with local HTML, no paid provider.
export function sampleAudit(io) {
  const {page,search,judge,directory} = io;
  io.directory=async()=>{
    const data=await directory();
    const brand=data.entries[1];
    brand.kind='Meta (örnek)';
    brand.url='https://ads.example/sample';
    brand.ad={company:brand.company,domain:brand.domain,url:brand.url,platform:'Meta',
      date:new Date().toISOString().slice(0,10),fact:'TeraSlate Meta Ads: 12 Active Ads'};
    return data;
  };
  io.seedSearch=async()=>[];
  io.detail=async queries=>(await Promise.all(queries.map(q=>io.search(q)))).flat();
  io.inspect = async (url,domain,audit)=>{
    const text=await page(url)+(domain==='lumavale.example'?' with 60 employees':'');
    if (!audit || !url.endsWith('/')) return {text};
    const html='<html><head><title>'+text+'</title></head><body>Shop now '+
      (domain==='lumavale.example'?'Seeking a digital agency. Visit our network with 40 stores. '+
        'Checkout is temporarily unavailable.':'')+'</body></html>';
    return {text,store:siteSnapshot(html,url,domain)};
  };
  io.search=async q=>(await search(q)).filter(r=>!r.title.includes('LumaVale')).map(r=>
    r.title.includes('TeraSlate')?{...r,title:'TeraSlate seeks a marketing agency',content:'TeraSlate seeks a marketing agency for a rollout with 40 stores.'}:
      {...r,title:'NoraBrook is hiring a Head of Ecommerce',content:'NoraBrook is hiring a Head of Ecommerce to lead digital marketing.'});
  io.judge=async prompt=>{
    const data=JSON.parse(prompt.split('\n').at(-1));
    const samples=await judge();
    return data.map(({index,company,campaign,facts})=>{
      const sample=samples.find(s=>s.fact.startsWith(company+' '));
      if (company==='NoraBrook') return {index,basis:[0],opportunity:78,intent:18,service:'Büyüme',
        why:'E-ticaret için yeni lider aranıyor.',timing:'İlan güncel, ekibin yapısı değişebilir.',risk:'Dış hizmet arayışı doğrulanmadı.'};
      if (!campaign) return {...sample,index,opportunity:86,intent:85,basis:[0],service:'Performans',
        fact:'TeraSlate seeks a marketing agency',signal:'Yeni satış kanalı için ajans arıyor.'};
      return {...sample,index,opportunity:92,intent:91,basis:[facts.findIndex(f=>f.includes('Ajans arayışı'))],service:'Dönüşüm',
        scale:'with 60 employees',capacity:'60 çalışan. Bütçe bilinmiyor.',fact:'Seeking a digital agency',
        signal:'Marka dijital ajans arıyor, ödeme adımında kesinti bildiriyor.',
        need:'Mağazaya gelen ziyaretçilerin sipariş akışı kontrol edilmeli.',
        why:'Dönüşüm optimizasyonu ve ödeme akışı kontrolü',
        timing:'Mağazada kesinti uyarısı hâlâ görünüyor.',
        risk:'Kesinti geçici olabilir. Bütçe bilinmiyor.',
        approach:'Site trafiğinin ödeme adımına ulaşmasını birlikte ölçelim.'};
    });
  };
}

// Use the same research and review path in preview, including the reserve
// queue and a deliberately unqualified observation. All websites are local data.
export function sampleService(io) {
  sampleAudit(io);
  const {directory,inspect,judge}=io;
  const extra=['WillowStone','IndigoField','Sunpeak','CedarCove'].map(company=>({
    company,domain:company.toLowerCase()+'.example'
  }));
  io.directory=async()=>{
    const data=await directory();
    data.entries.push(...sampleDirectory(extra).entries);
    return data;
  };
  io.inspect=async(url,domain,audit)=>{
    const candidate=extra.find(b=>b.domain===domain);
    if (!candidate) return inspect(url,domain,audit);
    if (!audit) return {};
    const text=candidate.company+' storefront. Shop now.'+
      (candidate.company==='WillowStone'?' Subscribe and save 15% on every delivery.':'');
    const markup=domain!=='cedarcove.example'?'':url.endsWith('/')?
      '<a href="/products/desk">Desk</a>':'<meta name="robots" content="noindex"><h1>Desk</h1>';
    return {text,store:siteSnapshot(markup+text,url,domain)};
  };
  io.judge=async prompt=>{
    const rows=JSON.parse(prompt.split('\n').at(-1));
    const verdicts=await judge(prompt);
    return rows.map((r,i)=>{
      if (!extra.some(t=>t.company===r.company)) return verdicts[i];
      if (r.company==='CedarCove') return {index:r.index,opportunity:35,intent:0,basis:[0],service:'SEO',
        why:'Ürün aramalarda görünmeyebilir.',timing:'Ürün hâlâ katalogda listeleniyor.',risk:'İndeksleme bilinçli kapatılmış olabilir.'};
      if (r.company==='WillowStone') return {index:r.index,opportunity:46,intent:8,basis:[0],service:'CRM',
        why:'Tekrar sipariş akışı test edilebilir.',timing:'Abonelik teklifi mağazada görünür durumda.',risk:'Aboneliğe geçiş oranı bilinmiyor.'};
      return {index:r.index,basis:[],opportunity:10,intent:0,service:'Belirsiz',why:'Yalnızca mağaza doğrulandı.',
        timing:'Güncel bir değişim bulunamadı.',risk:'Dış hizmet ihtiyacı belirsiz.'};
    });
  };
}

// Synthetic sources only. Exercise a request, a senior vacancy and an
// unsupported announcement through the same gates as a new production run.
export function sampleDemand(io) {
  sampleAudit(io);
  const {judge,inspect,page}=io;
  io.inspect=async(url,domain,audit)=>{
    if (domain!=='willowstone.example' || !audit) return inspect(url,domain,audit);
    const text=(await page(url)).replace('undefined','WillowStone')+' Shop now.';
    return {text,store:siteSnapshot(text,url,domain)};
  };
  const titles=['TeraSlate seeks a marketing agency','NoraBrook is hiring a Head of Ecommerce',
    'WillowStone launches a new collection'];
  io.seedSearch=async()=>titles.map((title,i)=>({title,url:'https://news.example/demand/'+i,
    source_type:'tavily',published_date:new Date().toISOString().slice(0,10),
    content:title+' for a rollout with 40 stores.'}));
  io.detail=async()=>[];
  io.screen=async prompt=>JSON.parse(prompt.split('\n').at(-1)).map(({title,source})=>{
    const company=title.split(' ')[0];
    return {company,domain:company.toLowerCase()+'.example',source};
  });
  io.judge=async prompt=>(await judge(prompt)).map(v=>({...v,basis:v.basis.map(j=>'B'+v.index+'F'+j)}));
}

export async function preview(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Önizlemede gerçek araştırma kapalı.' });
  if (['TR', 'UK', 'US'].includes(req.query?.sample))
    return res.status(200).json(await simulate(req.query.sample,io=>{
      sampleDemand(io);
      // Show a US fallback using synthetic XML only. No network, database or provider calls.
      if (req.query.sample==='US') {
        // The example company, profile response and posting are synthetic.
        const {inspect,page,judge}=io;
        io.basic=async(_query,profiles)=>profiles?[{
          title:'NoraBrook | LinkedIn',url:'https://www.linkedin.com/company/travis-norabrook-demo/',
          snippet:'Website https://norabrook.example Headquarters Dallas, Texas Type Privately Held'
        }]:[];
        io.inspect=async(url,domain,...args)=>domain==='norabrook.example'?
          {text:'NoraBrook shop products. Shop now.'}:inspect(url,domain,...args);
        io.page=async url=>url.endsWith('/demand/1')?
          'NoraBrook. Evaluate, select and manage external marketing agencies.':page(url);
        io.judge=async prompt=>(await judge(prompt)).map(v=>v.service==='Büyüme'?
          {...v,basis:v.basis.concat('B'+v.index+'F1'),why:'İlanda ajans seçim sorumluluğu var.'}:v);
        const date=new Date().toISOString().slice(0,10);
        io.rate=createRateReader({request:async url=>url.includes('ecb.europa.eu') ?
          new Response('<Cube time="'+date+'"><Cube currency="USD" rate="1.10"/><Cube currency="TRY" rate="55"/></Cube>') :
          new Response('',{status:503})});
      }
    },true,true));
  const [html, css, js] = await Promise.all([
    readFile(join(process.cwd(), 'travis.html'), 'utf8'),
    readFile(join(process.cwd(), 'travis.css'), 'utf8'),
    readFile(join(process.cwd(), 'travis.js'), 'utf8'),
  ]);
  const marker = js.indexOf('const view =');
  if (marker < 0) return res.status(500).end();
  const script = 'const demo=true;const client=null;\n' + js.slice(marker);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'",
  );
  return res.status(200).send(
    html
      .replace(/<script src="https:.*?<\/script>/, '')
      .replace('<link rel="stylesheet" href="/travis.css">', () => '<style>' + css + '</style>')
      .replace('<script src="/travis.js"></script>', () => '<script>' + script + '</script>'),
  );
}
