import test from 'node:test';
import assert from 'node:assert/strict';
import {simulate,sampleDirectory,sampleService} from '../travis/preview.mjs';
import {siteSnapshot,auditBrand} from '../travis/site-audit.mjs';
import {brandPage} from '../api/travis-run.js';
import {officialRows,evidenceFor} from '../travis/brands.mjs';
import {appendChecks,checkResults,serviceQueries} from '../travis/service-checks.mjs';
import {selectSources} from '../travis/quality.mjs';

const date=new Date().toISOString().slice(0,10);
const buyers=Array.from({length:22},(_,i)=>({company:'RetailCo'+i,domain:'retailco'+i+'.example'}));
function shops(io,count,ads=[],issue=5) {
  const brands=buyers.slice(0,count);
  const listing=sampleDirectory(brands);
  for (const i of ads) {
    const e=listing.entries[i];
    e.kind='Meta';
    e.url='https://adpackery.com/brands/'+e.company.toLowerCase();
    e.ad={...brands[i],platform:'Meta',url:e.url,date,fact:e.company+' Meta Ads: 12 Active Ads'};
  }
  io.directory=async()=>listing;
  io.seedSearch=async()=>[];
  io.detail=async()=>[];
  io.screen=async()=>brands.slice(0,14);
  io.inspect=async(url,host,audit)=>{
    const i=brands.findIndex(b=>b.domain===host);
    if(!audit)return {};
    const text=brands[i].company+' American company with 60 employees. Shop now.';
    const fragment=i!==issue?'':url.endsWith('/')?'<a href="/products/desk">Desk</a>':
      '<meta name="robots" content="noindex"><h1>Desk</h1>Add to cart';
    return {text,store:siteSnapshot(fragment+text,url,host)};
  };
}
test('six initial stores without a complete signal activate four reserves and separate SEO investigation from intent',async()=>{
  let calls=0, contacted=0;
  const {result,view}=await simulate('US',io=>{
    shops(io,10,[0,1]);
    io.detail=async queries=>{
      assert.equal(queries.length,2);
      assert.ok(queries.some(q=>q.includes('RetailCo5') && q.includes('SEO')));
      return [];
    };
    io.contacts=async()=>{contacted++;return []};
    io.judge=async prompt=>{
      calls++;
      const rows=JSON.parse(prompt.split('\n').at(-1));
      assert.equal(rows.length,10);
      assert.ok(rows.every(r=>!r.brief));
      const seo=rows.find(r=>r.company==='RetailCo5');
      assert.match(seo.facts[0],/SEO/);
      return [{index:0,match:true,country:'US',points:[30,25,20,15,10],confidence:'high'},
        {index:seo.index,opportunity:45,intent:10,basis:[0],service:'SEO',why:'Ürün görünürlüğü',timing:'Katalogda listeleniyor',risk:'Bilinçli olabilir'}];
    };
  });
  assert.equal(result.researched,10);
  assert.equal(result.discovery.backups,4);
  assert.equal(result.discovery.selectedAds,2);
  assert.equal(result.matched,0);
  assert.equal(calls,1);
  assert.equal(result.discovery.sent,10);
  assert.equal(result.discovery.named,10);
  assert.equal(result.commercial.find(r=>r.service==='SEO').url,'https://retailco5.example/products/desk');
  assert.equal(result.commercial[0].status,'Yanıt doğrulanamadı');
  assert.equal(result.kurus,907);
  assert.equal(result.watch.length+view.leads.length+contacted+result.matches,0);
});

test('verified advertiser outside model picks and a dated reserve enter the existing bounded pipeline',async()=>{
  let searches=0,judges=0;
  const {result,view}=await simulate('US',io=>{
    shops(io,22,[19],-1);
    io.detail=async qs=>{searches+=qs.length;return []};
    const read=io.inspect;
    io.inspect=async(url,host,audit)=>{
      if(host===buyers[9].domain && url.endsWith('/careers'))
        return {date,text:'RetailCo9 is hiring a performance marketing director for the ecommerce team.'};
      return read(url,host,audit);
    };
    const original=io.judge;
    io.judge=async prompt=>{
      judges++;
      const rows=JSON.parse(prompt.split('\n').at(-1));
      assert.ok(rows.some(r=>r.company==='RetailCo9'));
      return [{...(await original())[0],index:rows.find(r=>r.company==='RetailCo9').index,
        opportunity:79,intent:19,basis:[0],service:'Performans',fact:'RetailCo9 is hiring a performance marketing director',scale:'with 60 employees'}];
    };
  });
  assert.equal(result.shortlisted,20);
  assert.ok(result.origins.slice(0,6).some(t=>t.company==='RetailCo19'));
  assert.equal(result.watch[0].company,'RetailCo9');
  assert.equal(view.leads.length+result.matches,0);
  assert.equal(result.coverage.jobs,1);
  assert.equal(searches,2);assert.equal(judges,1);
  assert.equal(result.kurus,907);
});


test('a job needs an exact employer, current posting date and open role on the official domain',async()=>{
  const brand={...buyers[0],links:[]};
  const job={'@type':'JobPosting',hiringOrganization:{name:brand.company},datePosted:date,
    title:'Paid Media Manager',description:'Lead acquisition campaigns and test product landing pages.'};
  async function check(fields,multiple=false) {
    const markup='<meta property="article:published_time" content="'+date+'"><script type="application/ld+json">'+
      JSON.stringify(multiple?[job,job]:{...job,...fields})+'</script>';
    const rows=await officialRows({inspect:async url=>url.endsWith('/careers')?
      {...brandPage(markup,new URL(url),brand.domain),text:'RetailCo0 is hiring in performance marketing'}:{}},brand,'US');
    return evidenceFor(brand,selectSources(rows,new Set(),'US'));
  }
  assert.equal((await check({})).length,1);
  for(const changes of [{hiringOrganization:{name:'RetailCo1'}},{title:'Accountant'},{datePosted:null},
    {datePosted:'2020-01-01'},{validThrough:'2020-01-01'},{description:'This position is closed'}])
    assert.deepEqual(await check(changes),[]);
  assert.deepEqual(await check({},true),[]);
});

test('only visible first-party promotional destinations with definitive HTTP failures create a landing-page issue',async()=>{
  const domain='retailco0.example',base='https://'+domain;
  const store=siteSnapshot('<a href="/pages/holiday">Shop now</a><a href="/pages/help">About</a>'+
    '<a href="https://other.example/offers/test">Shop now</a><a href="/offers/checkout">Shop now</a>'+
    '<a href="/offers/sale?item=7">Shop now</a>',base+'/',domain);
  for(const status of [403,404,410,429,503]){
    const calls=[];
    const audit=await auditBrand({domain,store},{inspect:async url=>{calls.push(url);return {url,status}}});
    assert.deepEqual(calls,[base+'/pages/holiday']);
    assert.equal(audit.issues.length,[404,410].includes(status)?1:0);
    if(audit.issues.length) assert.equal(audit.issues[0].kind,'Kampanya bağlantısı');
  }
});

test('probe-only review cannot trigger repairs, lead creation or contacts with a fabricated response',async()=>{
  for(const answer of [[],[{index:0,check:'<script>fake</script>'}],[{index:0,check:'skip'}]]){
    const {result,view}=await simulate('US',io=>{
      shops(io,1,[],0);
      io.judge=async(_,retry)=>{assert.ok(!retry);return answer};
    });
    assert.equal(result.commercial.length,1);
    assert.equal(result.commercial[0].status,'Yanıt doğrulanamadı');
    assert.equal(result.matches+result.watch.length+view.leads.length,0);
    assert.equal(result.reserved.recheck,undefined);
    assert.ok(!JSON.stringify(result).includes('<script>'));
  }
});

test('more reviewed shops never expand provider inputs or crowd out existing verdict slots',()=>{
  for(const country of ['US','UK','TR']){
    const list=buyers.map((t,i)=>({...t,company:'İ'.repeat(35)+i}));
    const q=serviceQueries(country,list,new Map());
    assert.equal(q.length,2);
    assert.ok(q.every(x=>x.length<=200&&!x.startsWith('()')));
    assert.ok(q[1].includes(list[0].company));
  }
  const probes=buyers.map(t=>({...t,service:'SEO',fact:'İ'.repeat(160),choices:['indexing']}));
  const payload=Array.from({length:5},(_,index)=>({index}));
  for(const size of [50,10300,10800]){
    const packed=appendChecks({prompt:'x'.repeat(size)+'\n'+JSON.stringify(payload),selected:payload},probes,5);
    assert.ok(Buffer.byteLength(packed.prompt)<=11000);
    assert.deepEqual(packed.selected.slice(0,5),payload);
    assert.ok(packed.selected.length<=6);
    assert.equal(checkResults(probes,5,packed.selected,[{index:6,check:'indexing'}])[1].reviewed,false);
  }
});

test('all preview markets score every brand, isolate two weak signals and retain a genuine watch',async()=>{
  for (const market of ['TR','UK','US']) {
    const {result,view}=await simulate(market,sampleService);
    assert.equal(result.discovery.backups,1);
    const ideas=result.commercial.filter(c=>['WillowStone','CedarCove'].includes(c.company));
    assert.equal(result.discovery.scored,7);
    assert.equal(result.discovery.sent,7);
    assert.deepEqual(ideas.map(c=>c.service).sort(),['CRM','SEO']);
    assert.equal(result.kurus,907);
    assert.equal(result.total_added,2);
    assert.equal(result.watch.length,1);
    assert.ok(!view.leads.some(c=>ideas.some(p=>p.company===c.company)));
  }
});
test('acquisition campaign plus current ad can trigger CRM investigation, never an inferred need',async()=>{
  const {result,view}=await simulate('US',io=>{
    shops(io,1,[0],-1);
    const read=io.inspect;
    io.inspect=async(url,host,audit)=>{
      const p=await read(url,host,audit);
      if(audit) p.store=siteSnapshot(p.text+' Save 15% on your first purchase.',url,host);
      return p;
    };
    io.judge=async()=>[{index:0,service:'CRM',opportunity:67,intent:15,basis:[1],why:'İlk sipariş teklifi',timing:'Kampanya görünür durumda',risk:'Tekrar sipariş oranı belirsiz'}];
  });
  assert.equal(result.discovery.sent,1);
  assert.equal(result.commercial[0].service,'CRM');
  assert.match(result.commercial[0].proofs[0].fact,/15%/);
  assert.equal(result.total_added+result.matches+view.leads.length+result.watch.length,0);
});

test('20 stores can share one capped review and optional repair across exchange-rate changes',async()=>{
  for(const rate of [70,71,80,92,110,127,128]){
    let calls=0,searches=0;
    const {result}=await simulate('US',io=>{
      shops(io,20,[0,1,2,3,4,5],-1);
      io.rate=async()=>rate;
      io.detail=async qs=>{searches+=qs.length;return []};
      const read=io.inspect;
      io.inspect=async(url,host,audit)=>{
        if(url.endsWith('/newsroom'))return {date,text:buyers.find(b=>b.domain===host).company+' opens a new store in New York this month.'};
        return read(url,host,audit);
      };
      io.judge=async (prompt,retry)=>{
        calls++;
        assert.ok(Buffer.byteLength(prompt)<=(retry?2450:11000));
        const rows=JSON.parse(prompt.split('\n').at(-1));
        assert.equal(rows.length,retry?1:20);
        assert.equal(rows.filter(r=>r.brief).length,0);
        assert.ok(!retry);
        return [];
      };
    });
    assert.equal(result.researched,20);
    assert.equal(result.matched,6);
    assert.ok(result.kurus<=1000);
    assert.equal(result.kurus,Object.values(result.reserved).reduce((s,v)=>s+v,0));
    assert.equal(searches,result.reserved.direct?2:0);
    assert.equal(calls,result.reserved.recheck?2:1);
    assert.equal(result.matches,0);
  }
});
