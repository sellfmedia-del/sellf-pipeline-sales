import test from 'node:test';
import assert from 'node:assert/strict';
import { startStagedRun, travisSearchPair, brandPage } from '../api/travis-run.js';
import { simulate, sampleDemand } from '../travis/preview.mjs';
import { demandQueries } from '../travis/sourcing.mjs';
import { profileFor, reviewable, commercialResults } from '../travis/commercial.mjs';
import { judgePrompt } from '../travis/engine.mjs';

const day=new Date().toISOString().slice(0,10);
const row=(title,change={})=>({title,url:'https://press.example/item',content:title+' for a new retail channel',
  published_date:day,source_type:'tavily',...change});
const run=modify=>simulate('US',(io,db)=>{sampleDemand(io);modify(io,db);},true);

test('new runs persist signal-first mode, previous checkpoints retain their strategy',async()=>{
  const query=async(path,jwt,options)=>options?.method==='POST'?[options.body]:[];
  const {run}=await startStagedRun(query,'jwt','user','board','US');
  assert.equal(run.strategy.signalFirst,true);
  const old={started_at:new Date().toISOString(),strategy:{target_country:'US',space_id:'board',phase:1}};
  const resumed=await startStagedRun(async()=>[old],'jwt','user','board','US');
  assert.deepEqual(resumed.run,old);
});

test('all four web queries are date filtered and basic, no search replay in research',async t=>{
  const calls=[];
  t.mock.method(globalThis,'fetch',async (_,opt)=>{calls.push(JSON.parse(opt.body));return Response.json({results:[]});});
  for (const country of ['TR','US','UK']) {
    const q=demandQueries(country,'beauty and personal care',0);
    assert.ok([...q.web,...q.extra,...q.linkedin].every(s=>s.length<=200));
    await travisSearchPair(q.web); await travisSearchPair(q.extra);
  }
  assert.equal(calls.length,12);
  assert.ok(calls.every(q=>q.search_depth==='basic' && q.start_date && q.filter_by_published_date));
  assert.equal(calls.filter(q=>q.topic==='news').length,6);
});

test('13 directory entries, undated ads, expired hiring, public bodies and noise cannot trigger a model',async()=>{
  const called=[];
  const {result}=await run(io=>{
    io.seedSearch=async()=>[row('TeraSlate seeks a marketing agency',{published_date:null}),
      row('A County Police Department seeks a marketing agency'),row('NoraBrook hiring Head of Ecommerce',{published_date:'2020-01-01'}),
      row('TeraSlate is hiring a Head of Ecommerce. Applications closed.'),row('Ecommerce jobs in Florida')];
    for (const name of ['screen','judge','contacts','inspect','directory']) io[name]=async()=>{
      called.push(name);return name==='directory'?{entries:Array(13).fill({})}:[];
    };
  });
  assert.deepEqual(called,[]);
  assert.equal(result.discovery.triggers,0);
  assert.equal(result.kurus,364);
  assert.equal(result.total_added+result.matches+result.watch.length,0);
});

test('shipping in the US, a mismatched domain and a cross-brand index do not open review',async()=>{
  let judges=0;
  const {result}=await run(io=>{
    io.inspect=async()=>({text:'TeraSlate Shop now. Free shipping in the USA.'});
    io.screen=async()=>[{company:'TeraSlate',domain:'teraslate.example',source:0},
      {company:'NoraBrook',domain:'nora-else.example',source:1},
      {company:'WillowStone',domain:'willowstone.example',source:0}];
    io.judge=async()=>{judges++;return []};
  });
  assert.equal(result.verified,1);
  assert.equal(result.discovery.market,0);
  assert.equal(judges+result.matches,0);
  assert.equal(result.kurus,487);
  assert.ok(result.decisions.some(x=>x.stage==='Pazar'));
  assert.equal(result.decisions.filter(x=>x.stage==='Hedef kitle').length,2);
});

test('a generic launch alone stops before Claude even with a verified US site',async()=>{
  const {result}=await run(io=>{io.seedSearch=async()=>[row('WillowStone launches a new collection')]});
  assert.equal(result.discovery.market,1);
  assert.equal(result.discovery.eligible,0);
  assert.equal(result.discovery.sent,0);
  assert.equal(result.kurus,487);
  assert.ok(!result.reserved.claude);
});

test('newly linked company history on the official site can prove US origin',async()=>{
  const home=new URL('https://teraslate.example/');
  const {links}=brandPage('<a href="/who-we-are">About</a>',home,home.hostname);
  assert.deepEqual(links,['https://teraslate.example/who-we-are']);
  const {result}=await run(io=>{
    io.seedSearch=async()=>[row('TeraSlate seeks a marketing agency')];
    io.inspect=async url=>url===home.href?{text:'TeraSlate Shop now.',links}:
      url===links[0]?{text:'TeraSlate was founded in Miami, Florida.'}:{};
  });
  assert.equal(result.commercial[0].originProof.url,links[0]);
});

for (const market of ['TR','UK','US']) test(market+' demand precedes review, vacancies stay watch-only and no paid step repeats',async()=>{
  const calls=[];
  const {result,view}=await simulate(market,io=>{
    sampleDemand(io);
    for(const name of ['seedSearch','detail','linkedin','screen','judge','contacts']){
      const fn=io[name];io[name]=async(...args)=>{calls.push(name);return fn(...args)};
    }
  },true);
  assert.deepEqual(calls,['seedSearch','linkedin','detail','screen','judge','contacts']);
  assert.equal(result.discovery.market,3);
  assert.equal(result.discovery.sent,2);
  assert.equal(result.discovery.scored,2);
  assert.deepEqual(result.watch.map(x=>x.company),['NoraBrook']);
  assert.deepEqual(view.leads.map(x=>x.company),['TeraSlate']);
  assert.equal(result.kurus,907);
  assert.ok(result.commercial.every(c=>c.proofs[0].kind==='Gelişme'));
});

test('a rejected agency match, a missing fact ID or a foreign source cannot authorize contacts',async()=>{
  for(const patch of [{match:false},{basis:[]},{basis:['B1F0']},{basis:['B0F0','B1F1']},{intent:69},{opportunity:69},{risk:'Yok'}]){
    const {result}=await run(io=>{
      const judge=io.judge;
      io.judge=async prompt=>(await judge(prompt)).map(v=>v.index?v:{...v,...patch});
    });
    assert.equal(result.matches+result.total_added,0);
    if(patch.basis || patch.risk) assert.equal(result.discovery.scored,1);
    if(patch.risk) assert.match(result.commercial[0].reason,/Risk/);
  }
});

test('one expansion needs independent corroboration and both original source IDs to be watched',()=>{
  const buyer={company:'NovaBrand',domain:'novabrand.example',site:'NovaBrand American company',siteUrl:'https://novabrand.example/'};
  const event=row('NovaBrand launches a new retail channel');
  const related={excerpt:'NovaBrand raises $10 million in funding.',tags:['funding'],url:'https://capital.example/1',published_date:day};
  const p=reviewable(profileFor(buyer,null,event,'US',related));
  const {selected}=judgePrompt([],'US',false,[p]);
  const decide=basis=>commercialResults([p],selected,[{index:0,opportunity:80,intent:10,basis,service:'CRM',
    why:'Yeni kanal açılışı',risk:'Ajans talebi yok',timing:'Bu ay duyuruldu'}])[0];
  assert.equal(decide(['B0F0']).status,'Yetersiz kanıt');
  assert.equal(decide(['B0F0','B0F1']).status,'İzleme');
  assert.ok(!decide(['B0F0','B0F1']).evaluate);
});
