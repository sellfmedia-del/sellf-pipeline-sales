import test from 'node:test';
import assert from 'node:assert/strict';
import {auditBrand,siteSnapshot,liveEvidence} from '../travis/site-audit.mjs';
import {qualify} from '../travis/quality.mjs';
import {judgePrompt} from '../travis/engine.mjs';
import {simulate,sampleAudit,sampleDirectory} from '../travis/preview.mjs';

const domain='lumavale.example', base='https://'+domain, company='LumaVale';
const site='LumaVale is an American company with 40 stores';
const campaign='Get 15% off your first order';
const checkout='Checkout is temporarily unavailable';
const page=(text,url=base+'/')=>siteSnapshot(text,url,domain);
const home=(body='')=>page('<html><body>'+site+' Shop now '+campaign+'. '+body+'</body></html>');
const itemFor=audit=>({company,domain,site,siteUrl:base+'/',audit,
  row:{source_type:'site_audit',title:company,content:audit.campaign.fact,url:audit.campaign.url,published_date:null}});
const verdict={country:'US',match:true,points:[27,22,15,14,9],confidence:'high',fact:campaign,
  geography:'American company',scale:'with 40 stores',why:'Conversion review',signal:'Checkout issue',
  timing:'During campaign',need:'Recover checkout',risk:'Transient issue',role:'CMO',approach:'Audit funnel',capacity:'40 stores'};

test('only public storefront links are sampled, up to two category and two product pages', async()=>{
  const links=['/collections/summer','/collections/winter','/collections/other','/products/add-to-cart',
    '/products/delete','/products/test?add=1','/products/x#buy','/products/../cart','https://evil.example/products/x',
    'http://'+domain+'/products/unsafe','/products/%61dd','/products/pay/checkout'];
  const store=home(links.map(link=>'<a href="'+link+'">Sale</a>').join('')+
    '<script>fbq("init","abc");gtag("config","AW-123456")</script>');
  const calls=[];
  const audit=await auditBrand({domain,store},{inspect:async (url,host,sample)=>{
    assert.equal(host,domain);assert.equal(sample,true);
    calls.push(url);
    const name=url.split('/').pop();
    const markup=url.includes('/collections/') ?
      '<title>Shop our ranges</title><meta content="noindex,follow" name="robots"><h1>'+name+'</h1><a href="/products/'+name+'">See products</a>':
      '<title>'+name+'</title><h1>'+name+'</h1>Add to cart';
    return {store:page(markup,url)};
  }});
  assert.deepEqual(calls.map(x=>x.slice(base.length)),['/collections/summer','/collections/winter','/products/summer','/products/winter']);
  assert.equal(audit.pages,5);
  assert.deepEqual(audit.tags,['Meta Pixel','Google Ads']);
  assert.deepEqual(audit.issues.map(x=>x.kind),['SEO','Tekrarlanan SEO başlığı']);
  assert.ok(liveEvidence(audit,domain));
  const accepted=qualify(verdict,itemFor(audit),'US');
  assert.equal(accepted.required,2);
  assert.equal(accepted.date,null);
  assert.equal(accepted.corroborated,false);
  assert.equal(accepted.proof.length,3);
  assert.ok(accepted.proof.some(p=>p.fact.includes('indekslemeyi')));
  assert.equal(new Set(accepted.proof.map(p=>p.url)).size,accepted.proof.length);
});

test('language and canonical contradictions are visible, a single weak finding cannot become a card',async()=>{
  const store=home('<a href="/tr/collections/summer">Sale</a>');
  const audit=await auditBrand({domain,store},{inspect:async url=>({store:page(
    '<html lang="en"><head><link href="/" rel="canonical"></head><body><h1>Summer</h1>Shop now</body></html>',url)})});
  assert.deepEqual(audit.issues.map(i=>i.kind),['Kanonik adres','Yerelleştirme']);
  const accepted=qualify(verdict,itemFor(audit),'US');
  assert.equal(accepted.required,0);
  assert.ok(accepted.watchReason);
});

test('missing tags, failed fetches, blocked pages and scripts are not service gaps',async()=>{
  assert.equal(page('Access denied. Shop now. '+checkout),null);
  const store=home('<a href="/products/failed">Shop now</a><a href="/products/blocked">Product</a>'+
    '<script>const status="'+checkout+'"</script><!-- '+checkout+' -->');
  const audit=await auditBrand({domain,store},{inspect:async url=>{
    if (url.endsWith('failed')) throw Error('timeout');
    return {url,status:403};
  }});
  assert.equal(audit.unavailable,2);
  assert.deepEqual(audit.issues,[]);
  assert.deepEqual(audit.tags,[]);
  assert.equal(liveEvidence(audit,domain),false);
  const broken=await auditBrand({domain,store},{inspect:async url=>({url,status:404})});
  assert.equal(broken.issues[0].kind,'Satış bağlantısı');
  assert.match(broken.issues[0].proof[1].fact,/404/);
});

test('no technical finding, expired promotion, tracking marker or general availability alone unlocks review',async()=>{
  for(const text of [campaign,'checkout is temporarily unavailable','Get 15% off your first order. Offer expired. '+checkout,
    'Now available in multiple sizes. '+checkout,'GTM-12345 '+checkout]){
    const audit=await auditBrand({domain,store:page('Shop now. '+text)},{});
    assert.equal(liveEvidence(audit,domain),false,text);
  }
  for(const text of ['We are seeking a digital agency','Now shipping to Germany','İlk siparişinizde %20 indirim','Dijital ajansı arıyoruz']){
    const audit=await auditBrand({domain,store:page('Shop now. '+text+'. '+checkout)},{});
    assert.ok(liveEvidence(audit,domain),text);
  }
});

test('live findings never borrow a publication date, unsupported quote, foreign geography or simulated capacity',async()=>{
  const audit=await auditBrand({domain,store:home(checkout)},{});
  const item=itemFor(audit);
  for(const changes of [{fact:'Get 40% off your first order'},{fact:'Get 15% off your first'},
    {scale:'network of 900 stores'},{geography:'UK headquartered'},{points:[10,23,19,14,10]},
    {points:[29,12,20,15,10]},{points:[29,25,20,15,4]}]){
    assert.equal(qualify({...verdict,...changes},item,'US'),null);
  }
  assert.equal(qualify(verdict,{...item,row:{...item.row,published_date:'2026-01-01'}},'US'),null);
  assert.equal(qualify(verdict,itemFor({...audit,observedAt:'2020-01-01'}),'US'),null);
  assert.equal(qualify(verdict,itemFor({...audit,campaign:{...audit.campaign,url:'https://unrelated.example/'}}),'US'),null);
  assert.equal(qualify({...verdict,confidence:'medium'},item,'US').required,0);
  assert.equal(qualify({...verdict,points:[28,23,0,14,9],scale:''},item,'US').required,0);
  assert.equal(qualify(verdict,itemFor({...audit,scale:null}),'US').required,0);
});

test('all six site opportunities fit the same review call, even with Turkish content',async()=>{
  const audit=await auditBrand({domain,store:home(checkout)},{});
  const items=Array.from({length:6},(_,i)=>({...itemFor(audit),site:'İstanbul mağazaları '.repeat(160),company:company+i}));
  for(const retry of [false,true]){
    const sample=retry?items.slice(0,1):items;
    const {selected,prompt}=judgePrompt(sample,'TR',retry);
    assert.equal(selected.length,sample.length);
    assert.ok(Buffer.byteLength(prompt)<=(retry?2450:11000));
    assert.ok(selected.every(s=>s.campaign.includes(campaign)&&!s.date&&s.checks.issues.length));
  }
});

test('site-only candidate survives missing news, with pending approval and separate first-party proof in three markets',async()=>{
  for(const market of ['TR','UK','US']){
    const {result,view}=await simulate(market,sampleAudit);
    assert.equal(result.siteOnly,1);
    assert.equal(result.matched,3);
    assert.equal(result.watch.length,1);
    assert.equal(result.kurus,907);
    const lead=view.leads.find(l=>l.company===company);
    assert.equal(lead.review_status,'pending');
    assert.equal(lead.contacts.length,2);
    const info=JSON.parse(view.research.find(r=>r.lead_id===lead.id).verification);
    assert.equal(info.date,null);
    assert.ok(info.observedAt);
    assert.deepEqual(info.siteFindings,['Sipariş engeli']);
    const sources=view.evidence.filter(r=>r.lead_id===lead.id);
    assert.equal(sources.length,1);
    assert.match(sources[0].fact,/Checkout is temporarily unavailable/);
  }
});

test('a checkout problem alone spends no Claude or Apollo budget and never yields a lead',async()=>{
  const {result}=await simulate('US',io=>{
    io.directory=async()=>sampleDirectory([{company,domain}]);
    io.screen=async()=>[{company,domain}];
    io.search=async()=>[];
    io.inspect=async (url,host,sample)=>({text:site+' shop',store:sample?page('Shop now. '+checkout,url):null});
  });
  assert.equal(result.matched,0);
  assert.equal(result.reserved.claude,undefined);
  assert.equal(result.matches,0);
  assert.equal(result.total_added,0);
  assert.deepEqual(result.audits[0].findings,['Sipariş engeli']);
  assert.match(result.decisions[0].reason,/ticari sinyal/);
});

test('a strong late candidate is researched and no other selected brand loses paid search coverage',async()=>{
  const buyers=Array.from({length:16},(_,i)=>({company:'Brand'+i,domain:'brand'+i+'.example'}));
  const searched=[], checked=new Set();
  const {result}=await simulate('US',io=>{
    io.directory=async()=>sampleDirectory(buyers);
    io.screen=async()=>buyers;
    io.inspect=async (url,host,audit)=>{
      const buyer=buyers.find(b=>b.domain===host);
      checked.add(host);
      const text=buyer.company+' American company shop now '+(buyer===buyers[13]?campaign+' '+checkout:'');
      return {text,store:audit?siteSnapshot(text,url,host):undefined};
    };
    io.search=async q=>{searched.push(q);return [];};
    io.judge=async()=>[{country:'US',index:0,match:false,risk:'No external demand'}];
  });
  assert.equal(checked.size,14);
  assert.equal(result.verified,14);
  assert.equal(result.researched,6);
  assert.equal(result.siteOnly,1);
  assert.equal(searched.length,2);
  assert.ok(result.audits.some(a=>a.company==='Brand13'));
  assert.ok(result.audits.every(a=>searched.some(q=>q.includes('"'+a.company+'"'))));
  assert.equal(result.kurus,907);
});
