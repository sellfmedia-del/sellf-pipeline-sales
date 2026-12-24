import test from 'node:test';
import assert from 'node:assert/strict';
import {basicSearch,brandPage,travisSearchPair} from '../api/travis-run.js';
import {simulate,sampleDemand} from '../travis/preview.mjs';
import {profileProof,profileQuery,validProfileProof,resolveProfiles} from '../travis/company-profiles.mjs';
import {uniqueBrands} from '../travis/brands.mjs';
import {jobEvidence} from '../travis/job-evidence.mjs';
import {ledger} from '../travis/budget.mjs';
import {qualify} from '../travis/quality.mjs';

const today=new Date().toISOString().slice(0,10);
const hadley={company:'Hadley Designs',domain:'hadleydesigns.com'};
const happy={company:'Happy Howl',domain:'happyhowl.com'};
const rosie={company:'by/ rosie jane',domain:'byrosiejane.com'};
const linked=(buyer,place)=>({title:buyer.company+' | LinkedIn',
  url:'https://www.linkedin.com/company/'+buyer.domain.split('.')[0]+'/',
  snippet:'Website https://www.'+buyer.domain+'/ Industry Retail Company size 2-10 employees Headquarters '+place+' Type Privately Held'});
const job=(buyer,n=0)=>({title:'Head of Ecommerce at '+buyer.company,
  published_date:today,content:'Apply now for a digital growth role at '+buyer.company,
  url:'https://jobs.example/jobs/'+n,source_type:'direct'});
const choose='Evaluate, select, and manage external marketing agencies and growth partners.';
const against='Not a fit if you hand most of the work to agencies.';
const run=(change)=>simulate('US',(io,db)=>{
  sampleDemand(io);
  io.seedSearch=async()=>[job(hadley),job(happy,1)];
  io.basic=async(q,profiles)=>profiles?[linked(hadley,'Dallas, Tx'),linked(happy,'Philadelphia Type Private Locations Primary Philadelphia, US')]:[];
  io.screen=async()=>[{...hadley,source:0},{...happy,source:1}];
  io.inspect=async(_,host)=>({text:(host===hadley.domain?hadley.company:happy.company)+' Shop now. Free shipping in the US.'});
  io.page=async url=>url.endsWith('/0')?'Hadley Designs '+'Product strategy. '.repeat(320)+choose:'Happy Howl '+against;
  io.judge=async()=>[{index:0,opportunity:85,intent:99,service:'CRM',basis:['B0F0','B0F1'],
    why:'Ajans seçimi ve koordinasyonu',risk:'Henüz dış hizmet teklifi istenmedi',timing:'Yeni pozisyon açıldı'}];
  change(io,db);
},true);

test('company profiles bind the exact named buyer, official website and headquarters; primary city is cross-checked',()=>{
  const source=linked(hadley,'Dallas, TX');
  const proof=profileProof(hadley,source);
  assert.ok(validProfileProof(hadley,proof));
  assert.ok(!validProfileProof(happy,proof));
  assert.ok(!validProfileProof(hadley,{...proof,url:'https://example.com/company/example'}));
  for(const wrong of [{title:'Other Designs | LinkedIn'},{url:'https://www.linkedin.com.evil.example/company/hadleydesigns'},
    {url:'https://www.linkedin.com/jobs/view/123'},{snippet:source.snippet.replace('hadleydesigns.com','hadleydesigns.com.evil.org')},
    {snippet:source.snippet.replace('Headquarters','Shipping to')},{snippet:'Headquarters Dallas, TX'},
    {snippet:linked(hadley,'London, UK').snippet},{snippet:linked(hadley,'Toronto, Ontario, Canada').snippet},
    {snippet:linked(hadley,'Philadelphia Type Private Locations Primary Austin, US').snippet}])
    assert.equal(profileProof(hadley,{...source,...wrong}),undefined);
  const city=profileProof(happy,linked(happy,'Philadelphia Type Private Locations Primary Philadelphia, US'));
  assert.ok(validProfileProof(happy,city));
  assert.equal(profileProof(happy,linked(happy,'Philadelphia')),undefined);
});
test('punctuation stays in the display name, malformed domains, paths and public institutions stay rejected',()=>{
  const good=uniqueBrands([rosie,{...rosie,company:'By Rosie Jane'}, {...rosie,company:'County Police',domain:'local.gov'},
    {...hadley,company:'bad//name'}, {...hadley,domain:'bad.com/path'}],new Set(),new Set(),()=>{});
  assert.deepEqual(good,[rosie]);
  const proof=profileProof(rosie,{title:'by/rosie jane is a 2026 Inc. 5000 honoree',url:'https://www.inc.com/profile/by-rosie-jane',
    content:'Location Glendale, California Leadership Founder Website https://byrosiejane.com'});
  assert.ok(validProfileProof(rosie,proof));
});
test('a profile can support geography only with the exact company quote and separate explicit request',()=>{
  const originProof=profileProof(hadley,linked(hadley,'Dallas, TX'));
  const title='Hadley Designs seeks a marketing agency';
  const item={...hadley,originProof,site:'Hadley Designs shop now with 40 stores',row:{...job(hadley),title,content:title}};
  const v={match:true,country:'US',confidence:'high',points:[28,20,15,14,9],fact:title,geography:originProof.fact,scale:'with 40 stores',
    signal:title,need:'Consulting',why:'CRM funnel',timing:'This month',risk:'None known',role:'CEO',approach:'Agency review',capacity:'40 stores'};
  const ok=qualify(v,item,'US');
  assert.ok(ok?.proof.some(p=>p.url===originProof.url));
  assert.ok(!qualify({...v,geography:'Headquarters Miami, Florida'},item,'US'));
  assert.ok(!qualify(v,{...item,originProof:{...originProof,domain:'another.example'}},'US'));
});
test('one shared profile request stays within four basic searches; no request for each buyer',async t=>{
  const requests=[];
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    const body=JSON.parse(options.body);requests.push(body);
    return Response.json({results:body.start_date?[]:[{...linked(hadley,'Dallas, TX'),content:linked(hadley,'Dallas, TX').snippet}]});
  });
  const {result}=await run(io=>{
    io.basic=basicSearch;
    const seed=io.seedSearch;
    io.seedSearch=async q=>[...await travisSearchPair(q),...await seed()];
  });
  assert.equal(requests.length,4);
  assert.ok(requests.every(r=>r.search_depth==='basic' && r.query.length<=200));
  assert.equal(requests.filter(r=>!r.start_date).length,1);
  assert.match(requests[3].query,/Hadley Designs.*Happy Howl/);
  assert.equal(result.discovery.profileMatches,1);
  assert.equal(result.kurus,907);
  assert.ok(profileQuery(Array(20).fill(hadley)).length<=200);
});
test('verified job selection duty can reach watch only, rejection of outsourcing never does',async()=>{
  let prompt,stored;
  const {result:r,view}=await run((io,db)=>{
    stored=db.travis_run_sources;
    const judge=io.judge;
    io.judge=async p=>{prompt=p;return judge()};
  });
  assert.equal(r.discovery.market,2);
  assert.equal(r.discovery.sent,1);
  assert.equal(r.discovery.scored,1);
  assert.equal(stored.length,2);
  assert.deepEqual(r.watch.map(w=>w.company),[hadley.company]);
  assert.match(prompt,/manage external marketing agencies/);
  assert.doesNotMatch(prompt,/Happy Howl/);
  assert.deepEqual(r.signalTrail.map(s=>s.job.type),['select','against']);
  assert.equal(r.total_added+r.matches+view.leads.length,0);
  assert.equal(r.commercial[0].originProof.provider,'LinkedIn');
});
test('negative context, closed listings and unrelated recruiting experience are not agency demand',()=>{
  const r=job(hadley);
  const check=s=>jobEvidence(r,hadley.company,'Hadley Designs. '+s)?.type;
  assert.equal(check('Manage external marketing agencies.'),'manage');
  assert.equal(check('Select external marketing agencies.'),'select');
  assert.equal(check('We do not outsource work to agencies.'),'against');
  assert.equal(check('No longer accepting applications. '+choose),'closed');
  assert.equal(check('Experience with managing recruitment agencies.'),undefined);
  assert.equal(jobEvidence(r,hadley.company,'Other Brand '+choose),undefined);
});
test('archive survives an early exit with 44 signals including omitted and rejected candidates',async()=>{
  let stored,atScreen=0;
  const {result}=await run((io,db)=>{
    stored=db.travis_run_sources;
    io.seedSearch=async()=>Array.from({length:44},(_,n)=>({...job(n?happy:hadley,n),url:'https://jobs'+n+'.example/jobs/'+n}));
    io.screen=async()=>{atScreen=stored.length;return [{...hadley,source:0},{company:'Unmatched',domain:'unmatched.com',source:1}]};
    io.basic=async()=>[];
  });
  assert.equal(atScreen,44);
  assert.equal(stored.length,44);
  assert.equal(result.signalTrail.length,44);
  assert.deepEqual(result.signalTrail[0].buyers,['Hadley Designs']);
  assert.equal(result.signalTrail.filter(s=>!s.buyers.length).length,42);
  assert.equal(result.discovery.market,0);
  assert.equal(result.kurus,487);
  assert.equal(result.matches,0);
});
test('official outbound company links stay confined to company profiles; redirects cannot change identities',async()=>{
  const {profileLinks}=brandPage('<a href="https://www.linkedin.com/company/hadleydesigns/">Company</a><a href="https://www.linkedin.com/in/member">Member</a>',new URL('https://hadleydesigns.com/'),hadley.domain);
  assert.equal(profileLinks.length,1);
  for (const other of [true,false]) {
    const t={...hadley,profileLinks};
    await resolveProfiles([t],{readProfile:async url=>({...linked(hadley,'Dallas, TX'),url:other?url+'other/':url})},
      {discovery:{},reserved:{}},{warnings:[]});
    assert.equal(!!t.originProof,!other);
  }
});
test('no direct reservation means no paid fallback, even at higher FX',async()=>{
  let called=0;
  await resolveProfiles([hadley],{basic:async()=>called++},{discovery:{profileSlot:true},reserved:{}},{warnings:[]});
  assert.equal(called,0);
  for(let rate=70;rate<=200;rate++){
    const budget=ledger(rate);
    for(const key of ['news','linkedin','direct','gemini','claude','recheck']) budget.reserve(key);
    assert.ok(budget.snapshot().kurus<=1000);
  }
});
