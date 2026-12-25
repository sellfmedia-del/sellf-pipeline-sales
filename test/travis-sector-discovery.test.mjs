import test from 'node:test';
import assert from 'node:assert/strict';
import {demandQueries,freshDemand,demandPool} from '../travis/sourcing.mjs';
import {discovery,evidenceFor} from '../travis/brands.mjs';
import {profileFor} from '../travis/commercial.mjs';
import {brandSection,jobEvidence} from '../travis/job-evidence.mjs';
import {sampleDemand,simulate} from '../travis/preview.mjs';
import {ledger} from '../travis/budget.mjs';
const day=new Date().toISOString().slice(0,10);
const buyer={company:'Monarch Abode',domain:'monarchabode.com'};
const job={title:'DTC, Director of Ecommerce at Monarch International — United States | LinkedIn Jobs',
  published_date:day,url:'https://www.linkedin.com/jobs/view/director-of-ecommerce-123456',source_type:'direct',
  content:'# Director of Ecommerce. '+'Sign in to review the role. '.repeat(12)+
    'Brand Description Monarch Abode is a direct-to-consumer home goods brand. Manage external marketing agencies.'};
const past=rows=>[{usage:{signalTrail:rows.map(({url})=>({url,scanned:true,buyers:[]}))}}];

test('all actual discovery channels rotate by sector and keep provider limits',()=>{
  for(const country of ['US','UK','TR']) {
    const queries=[];
    let prior=[];
    for(let i=0;i<8;i++){
      const {focus,sector}=discovery(country,'',prior,[]);
      const q=demandQueries(country,focus,sector,i);
      const paths=[...q.web,...q.extra,...q.linkedin];
      assert.equal(paths.length,7);
      assert.ok(paths.every(s=>s.length<=200 && !s.includes('undefined')));
      if(country!=='TR') assert.ok(paths.every(s=>s.includes(focus)));
      queries.push(paths);
      prior.unshift({usage:{focus}});
    }
    for(let j=0;j<7;j++) assert.equal(new Set(queries.map(q=>q[j])).size,8);
  }
});
test('same-country history filters screened URLs, keeps unscanned results and different job IDs',()=>{
  const copy={...job,url:'https://uk.linkedin.com/jobs/view/different-slug-123456/?trk=redirect'};
  const other={...job,url:'https://www.linkedin.com/jobs/view/654321'};
  const history=past([job,other]);
  history[0].usage.signalTrail[1].scanned=false;
  const fresh=freshDemand([copy,other],history,[],new Set(),'US');
  assert.equal(fresh.repeated,1);
  assert.deepEqual(fresh.rows.map(r=>r.url),[other.url]);
  assert.equal(freshDemand([copy],[],[],new Set([job.url]),'US').rows.length,0);
  assert.equal(freshDemand([job],history,[job],new Set(),'US').rows.length,1);
  const r={...job,url:'https://jobs.example/apply?id=1&fbclid=abc'};
  assert.deepEqual(freshDemand([r,{...r,url:'https://jobs.example/apply/?id=1'},{...r,url:'https://jobs.example/apply?id=2'}],[],[],new Set(),'US').rows.length,2);
});
test('the three new directory headlines from the repeated batch do not reach Gemini',()=>{
  const rows=['Best Digital Agency Review Sites in 2026','The 10 Best Advertising Agencies in the United States - 2026 Reviews','Best PR Agencies in the United States 2026: 16 Firms Compared'].map((title,i)=>({
    ...job,title,content:'Digital agency review and marketing agency pitch comparison',url:'https://directory.example/'+i}));
  const filtered=freshDemand(rows,[],[],new Set(),'US');
  assert.equal(filtered.rows.length,0);
  assert.equal(filtered.lists,3);
});
test('an explicit brand introduction survives platform notices through both stages, never as a purchase request',async()=>{
  assert.equal(evidenceFor(buyer,[job]).length,1);
  const duty=jobEvidence(job,buyer.company);
  assert.equal(duty.type,'manage');
  const profile=profileFor(buyer,null,job,'US',null,duty);
  assert.match(profile.facts[0].fact,/Monarch Abode/);
  assert.deepEqual(profile.facts.map(f=>f.signal),['agencyRole','roleDuty']);
  let screen,judge;
  const {view,result}=await simulate('US',io=>{
    sampleDemand(io);
    io.seedSearch=async()=>[job];
    io.screen=async p=>{screen=p;return [{...buyer,source:0}]};
    io.inspect=async()=>({text:'Monarch Abode is headquartered in Chino, California. Shop now.'});
    io.page=async()=>'';
    io.judge=async p=>{judge=p;return [{index:0,opportunity:60,intent:15,service:'Büyüme',
      basis:['B0F0','B0F1'],why:'Yönetici ilanı',timing:'İlan açık',risk:'Doğrudan talep yok'}]};
  },true,true);
  assert.match(JSON.parse(screen.split('\n').at(-1))[0].body,/^Monarch Abode is/);
  assert.match(judge,/Monarch Abode is/);
  assert.equal(result.kurus,907);
  assert.equal(result.matches,0);
  assert.equal(result.manual_added,1);
  assert.equal(view.leads[0].company,buyer.company);
  assert.equal(view.leads[0].review_status,'pending');
});
test('generic distant mentions, recruiters, similar jobs and other brands remain excluded',()=>{
  for(const section of ['Other companies','Similar jobs Brand Description','on behalf of our client Brand Description','Competitors Brand Description','Brand Description Other Brand is competing with']){
    const row={...job,content:job.content.replace('Brand Description',section)};
    assert.equal(brandSection(row,buyer.company),'');
    assert.deepEqual(evidenceFor(buyer,[row]),[]);
    assert.equal(jobEvidence(row,buyer.company),undefined);
  }
});
test('a saturated US search reuses the profile slot once and skips both models when empty',async()=>{
  for(const newResult of [true,false]){
    const prior=past([job]);
    prior[0].usage.focus='food and beverages';
    const usage={reserved:{}},budget=ledger(70),calls=[],screens=[];
    const io={seedSearch:async q=>{calls.push(...q);return [job]},linkedin:async()=>[],feeds:()=>[],
      basic:async(q,profile)=>{assert.equal(profile,false);calls.push(q);return newResult && calls.length===4?[{...job,url:'https://jobs.example/jobs/2'}]:[]},
      screen:async p=>{screens.push(p);return []}};
    await demandPool(io,'US',{},prior,[],new Set(),usage,{warnings:[]},async name=>{
      const ok=budget.reserve(name);Object.assign(usage,budget.snapshot());return ok;
    },()=>{},new Set(),async()=>{});
    assert.equal(calls.length,4);
    assert.ok(calls.every(q=>q.includes('sports and outdoor')));
    assert.equal(usage.discovery.profileSlot,false);
    assert.equal(usage.discovery.repeated,1);
    assert.equal(screens.length,newResult?1:0);
    assert.equal(usage.kurus,newResult?487:364);
    if(newResult) assert.equal(JSON.parse(screens[0].split('\n').at(-1)).length,1);
  }
});
