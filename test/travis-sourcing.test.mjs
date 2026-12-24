import test from 'node:test';
import assert from 'node:assert/strict';
import { advertiser, publicSources, stores } from '../travis/directories.mjs';
import { bindPicks, employeeBand } from '../travis/sourcing.mjs';
import { simulate, sampleAudit, sampleDirectory } from '../travis/preview.mjs';
import { travisSearchPair } from '../api/travis-run.js';
import { siteSnapshot } from '../travis/site-audit.mjs';
import { verifyBrand } from '../travis/brands.mjs';

const date=new Date().toISOString().slice(0,10);
const company='LumaVale', domain='lumavale.example', url='https://adpackery.com/brands/lumavale';
const title=company+' Meta Ads: 18 Active Ads';
const profile=(day=date,name=title)=>'<script type="application/ld+json">'+JSON.stringify({
  url,name,dateModified:day,about:{'@type':'Organization',name:company,url:'https://'+domain}
})+'</script>';
const entry=advertiser(profile(),url);

test('a blog teaser cannot hide the named store’s sales action and first-party product links',async()=>{
  const url='https://'+domain+'/';
  const check=async(name,button,link)=>{
    const store=siteSnapshot('<button>'+button+'</button><a href="'+link+'">View</a>',url,domain);
    const io={inspect:async u=>u===url?{store,text:name+' skincare | Tips for winter'}:{}};
    return verifyBrand({company,domain},io,'US',/American company/);
  };
  const path='/products/cleanser';
  assert.equal((await check(company,'Shop now',path)).domain,domain);
  assert.ok((await check('Another brand','Shop now',path)).reason);
  assert.ok((await check(company,'Read more',path)).reason);
  assert.ok((await check(company,'Shop now','https://another.example'+path)).reason);
});

test('directory ads need a recent dated profile, a positive count and a bound brand domain',async()=>{
  assert.equal(entry.domain,domain);
  assert.equal(entry.ad.fact,title);
  assert.equal(advertiser(profile('2020-01-01'),url),null);
  assert.equal(advertiser(profile('2100-01-01'),url),null);
  assert.equal(advertiser(profile(date,company+' Meta Ads: 0 Active Ads'),url),null);
  assert.equal(advertiser(profile(),url+'other'),null);
  assert.equal(advertiser(profile(),url.replace('adpackery.com','untrusted.example')),null);
  const readable=new Date().toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric',timeZone:'UTC'});
  const radar='<meta content="LumaVale ads: 5 active on Meta, 23 on Google. Data from '+readable+'." name="description">'+
    '<script>{"dateModified":"'+date+'"}</script><input data-default="lumavale.example">';
  assert.equal(advertiser(radar,'https://adradar.digital/ads/lumavale/').kind,'Meta + Google');
  assert.equal(advertiser(radar.replace(date,'2020-01-01'),'https://adradar.digital/ads/lumavale/'),null);
});

test('market directories work without ad access and do not infer local origin or buying intent',async()=>{
  const store='<tr><td class="store_name"><span>1</span><b>LumaVale</b><span class="d">lumavale.example</span></td></tr>';
  const tr='<div class="shop-name"><a href="https://www.lumavale.example" target="_blank">LumaVale</a></div>';
  assert.equal(stores(tr,'https://sellercenter.io/abc')[0].domain,domain);
  for(const country of ['US','UK','TR']){
    const calls=[];
    const out=await publicSources(country,'apparel and footwear',async link=>{
      calls.push(link);
      if(link.includes('tidrs.com'))return store;
      if(link.includes('sellercenter'))return tr;
      throw Error('not available');
    });
    assert.equal(out.entries.length,1);
    assert.equal(out.entries[0].ad,undefined);
    assert.equal(out.failures,3);
    assert.ok(calls.some(c=>c.includes(country==='UK'?'/GB/':'/'+country+'/')));
  }
  const seen=[];
  const pool=await publicSources('US','apparel and footwear',async link=>{
    seen.push(link);
    if (link===url) return profile();
    if (link.includes('/ads/womens-apparel'))return '<a href="/brands/lumavale">A</a><a href="https://untrusted.example">X</a>'.repeat(30);
    return '';
  });
  assert.equal(pool.entries.length,1);
  assert.equal(seen.length,5);
  assert.ok(!seen.some(s=>s.includes('untrusted')));
});

test('unlisted names, domain substitutions, snippets and out-of-bounds sources fail closed',()=>{
  const rows=[{title:'Aster Lane is hiring a CRM director',content:'New role in our retail business',url:'https://news.example/a'}];
  const skip=[];
  const picks=bindPicks([{company:'Imaginary',domain:'fake.example',source:0},
    {company:'Aster',domain:'aster.example',source:8},
    {company,domain:'another.example'},{company:'Aster Lane',domain:'asterlane.example',source:0}],
    [entry],rows,p=>skip.push(p.company));
  assert.deepEqual(skip,['Imaginary','Aster',company]);
  assert.deepEqual(picks.map(p=>p.company),['Aster Lane',company]);
  assert.equal(picks[0].origin.url,rows[0].url);
});

test('20 to 250 is a preference only when supported, unknown size stays unknown',()=>{
  for (const [s,value] of [['20 employees','target'],['250 çalışan','target'],['1,000 employees','large'],
    ['51–200 employees','target'],['201-500 employees',''],['18 employees','small'],['100+ employees',''],
    ['50 stores',''],['Our best products','']])assert.equal(employeeBand(s),value,s);
});

test('four basic web requests consume the original two reservations without retries',async t=>{
  const calls=[];
  t.mock.method(globalThis,'fetch',async(_,options)=>{
    const q=JSON.parse(options.body);calls.push(q);
    return Response.json({results:[]});
  });
  await travisSearchPair(['jobs','exhibitors'],true);
  await travisSearchPair(['launch','marketing']);
  await assert.rejects(travisSearchPair(['x','y','z']));
  assert.equal(calls.length,4);
  assert.ok(calls.every(q=>q.search_depth==='basic' && q.max_results<=20));
  assert.equal(calls[1].start_date,undefined);
  assert.ok(calls[2].start_date);
});

test('new discovery with no usable source never dispatches model review or contacts',async()=>{
  const calls=[];
  const {result}=await simulate('US',io=>{
    io.directory=async()=>({entries:[],failures:2});
    io.seedSearch=async()=>[];
    for(const k of ['screen','judge','contacts','detail'])io[k]=async()=>{calls.push(k);return [];};
  });
  assert.deepEqual(calls,[]);
  assert.equal(result.matches,0);
  assert.equal(result.total_added,0);
  assert.equal(result.kurus,252);
  assert.equal(result.warnings.length,2);
});

test('ads and issues can reach monitoring but never prove an outside services request',async()=>{
  for(const variant of ['only','issue','wrongDomain','wrongQuote','foreign','large','lowNeed']){
    let judged=0;
    const {result,view}=await simulate('US',io=>{
      const judge=io.judge;
      io.seedSearch=async()=>[];io.detail=async()=>[];
      io.directory=async()=>({entries:[variant==='wrongDomain'?{...entry,ad:{...entry.ad,domain:'other.example'}}:entry]});
      io.screen=async()=>[{company,domain}];
      io.inspect=async link=>{
        const text='LumaVale '+(variant==='foreign'?'Canadian company':'American company')+
          ' shop now with '+(variant==='large'?'600':'60')+' employees. '+(variant==='only'?'':'Checkout is temporarily unavailable.');
        return link==='https://'+domain+'/'?{text,store:siteSnapshot(text,link,domain)}:{};
      };
      io.judge=async prompt=>{
        judged++;
        assert.equal(prompt.includes(title),variant!=='wrongDomain');
        const answer=(await judge())[0];
        return [{...answer,opportunity:variant==='lowNeed'?34:85,intent:89,service:'Dönüşüm',
          basis:variant==='only'||variant==='wrongDomain'?[0]:variant==='wrongQuote'?[0,6]:[0,1],fact:variant==='wrongQuote'?'Invented campaign name':title,scale:'with 60 employees',
          geography:variant==='foreign'?'Canadian company':'American company',
          points:variant==='lowNeed'?[29,12,20,15,10]:answer.points}];
      };
    });
    assert.ok(result.kurus<=1000);
    if (variant==='issue'){
      assert.equal(result.watch[0].company,company);
      assert.equal(view.leads.length+result.matches,0);
      assert.ok(result.commercial[0].proofs.some(e=>e.fact.includes(title)&&e.url===url));
      assert.equal(result.discovery.adReviews,1);
      assert.equal(result.origins[0].size,'target');
    }else{
      assert.equal(result.matches,0,variant);assert.equal(result.total_added,0,variant);
      assert.equal(judged,variant==='large'?0:1,variant);
      assert.equal(result.watch.length,0,variant);
    }
  }
});

test('discovery reuses fresh evidence while preserving the source link and grade gates',async()=>{
  const {result,view}=await simulate('UK',io=>{
    sampleAudit(io);
    io.directory=async()=>sampleDirectory([]);
    const news={title:'TeraSlate seeks a marketing agency',content:'TeraSlate seeks a marketing agency for a rollout with 40 stores.',
      published_date:date,url:'https://retail.example/event',source_type:'tavily'};
    io.seedSearch=async()=>[news,{...news,url:news.url+'?utm_source=duplicate'}];
    io.detail=async()=>[];
    io.screen=async prompt=>{
      assert.ok(prompt.includes(news.title));
      return [{company:'TeraSlate',domain:'teraslate.example',source:0}];
    };
  });
  assert.equal(result.source_count,1);
  assert.equal(result.matched,1);
  assert.equal(view.leads[0].company,'TeraSlate');
  assert.equal(result.origins[0].url,'https://retail.example/event');
  assert.equal(result.kurus,907);
});
