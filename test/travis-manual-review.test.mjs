import test from 'node:test';
import assert from 'node:assert/strict';
import {brandPage,startStagedRun} from '../api/travis-run.js';
import {simulate,sampleDemand} from '../travis/preview.mjs';
import {jobEvidence,postingText} from '../travis/job-evidence.mjs';
import {excludedSource} from '../travis/signals.mjs';

const buyers=[
  {company:'Hadley Designs',domain:'hadleydesigns.com',title:'Director of Ecommerce',duty:'Comfortable managing agencies, contractors, and external partners against clear performance expectations.'},
  {company:'by/ rosie jane',domain:'byrosiejane.com',title:'Head of Ecommerce',duty:'Hands-on Amazon experience including Seller Central and/or Vendor Central, agency management, and ads'}
];
const job=(b,i)=>({title:b.title+' at '+b.company,published_date:new Date().toISOString().slice(0,10),
  content:'Apply now. The role covers ecommerce, paid media and business growth. '.repeat(10),
  url:'https://jobs.example/jobs/'+i,source_type:'direct'});
const data=b=>brandPage('<script type="application/ld+json">'+JSON.stringify({'@type':'JobPosting',title:b.title,
  hiringOrganization:{name:b.company},description:'<p>Growth strategy.</p>'.repeat(170)+b.duty})+'</script>',
  new URL('https://jobs.example/jobs/1'),'jobs.example');
const run=modify=>simulate('US',(io,db)=>{
  sampleDemand(io);
  io.seedSearch=async()=>buyers.map(job);
  io.screen=async()=>buyers.map(({company,domain},source)=>({company,domain,source}));
  io.inspect=async(_,host)=>({text:buyers.find(b=>b.domain===host).company+' shop products. Shop now. American company.'});
  io.basic=async(_,profiles)=>profiles?buyers.map(b=>({url:'https://www.linkedin.com/company/'+b.domain.split('.')[0],
    title:b.company+' | LinkedIn',snippet:'Website https://www.'+b.domain+' Headquarters Dallas, Tx Type Private'})):[];
  io.jobPage=async url=>data(buyers[+url.at(-1)]);
  io.judge=async()=>buyers.map((_,index)=>({index,opportunity:index?60:62,intent:index?18:20,service:'Büyüme',
    basis:['B'+index+'F0','B'+index+'F1'],why:'Yeni yönetici arayışı',timing:'İlan güncel',risk:'Ajans talebi yok'}));
  modify(io,db);
},true,true);

test('new staged searches enable review while ongoing checkpoints keep their original strategy',async()=>{
  const {run}=await startStagedRun(async(path,jwt,opt)=>opt?.method==='POST'?[opt.body]:[],'jwt','user','board','US');
  assert.equal(run.strategy.manualReview,true);
});
test('the two job examples retain late duties, separate experience from management and never buy contacts',async()=>{
  let calls=0,prompt;
  const {result:r,view}=await run(io=>{
    const judge=io.judge;
    io.judge=async p=>{prompt=p;return judge()};
    io.contacts=async()=>{calls++;return []};
  });
  assert.match(prompt,/Comfortable managing agencies/);
  assert.match(prompt,/agency management, and ads/);
  assert.deepEqual(r.signalTrail.map(s=>s.job.type),['manage','experience']);
  assert.deepEqual(r.commercial.map(c=>[c.opportunity,c.intent]),[[62,20],[60,18]]);
  assert.equal(r.manual_added,2);
  assert.equal(r.total_added,2);
  assert.equal(r.watch.length+calls+r.matches,0);
  assert.equal(r.kurus,907);
  assert.equal(view.evidence.length,2);
  for(const lead of view.leads){
    assert.equal(lead.col_id,'0');
    assert.equal(lead.review_status,'pending');
    assert.equal(lead.contact_status,'incomplete');
    assert.deepEqual(lead.contacts,[]);
    const info=view.research.find(r=>r.lead_id===lead.id);
    assert.equal(JSON.parse(info.verification).version,'travis-manual-v1');
  }
});
test('unavailable site and unknown market are reviewable without Claude or Apollo',async()=>{
  const {result,view}=await run(io=>{
    io.inspect=async(_,host)=>({text:host===buyers[0].domain?'':'by/ rosie jane Shop now.'});
    io.basic=async()=>[];
  });
  assert.equal(result.manual_added,2);
  assert.equal(result.matches,0);
  assert.equal(result.kurus,487);
  assert.equal(result.reserved.claude,undefined);
  assert.match(view.research[0].timing_reason,/erişilemedi/);
  assert.match(view.research[1].timing_reason,/merkez bilgisi/);
});
test('closed listings and explicit rejection of agencies stay excluded, no scoring needed',async()=>{
  const {result,view}=await run(io=>{
    io.jobPage=async url=>url.endsWith('0')?{expired:true}:{text:'by/ rosie jane. We do not outsource work to agencies.'};
  });
  assert.equal(view.leads.length+result.manual_added,0);
  assert.equal(result.kurus,487);
});
test('agency, duplicate and large employers do not enter the manual queue',async()=>{
  const {view}=await run(io=>{
    io.inspect=async(_,host)=>({text:host===buyers[0].domain?'Hadley Designs Shop now. We are a marketing agency.':'by/ rosie jane Shop now. 480 employees.'});
  });
  assert.equal(view.leads.length,0);
  const duplicate=await run((io,db)=>{db.leads.push({company:'Hadley Designs'});io.judge=async()=>[];});
  assert.deepEqual(duplicate.view.leads.map(l=>l.company),['by/ rosie jane']);
});
test('missing decision makers and weak signals create one review per company without extra Apollo requests',async()=>{
  let calls=0;
  const {result,view}=await simulate('US',io=>{sampleDemand(io);io.contacts=async()=>{calls++;return []}},true,true);
  assert.equal(calls,1);
  assert.equal(result.manual_added,3);
  assert.equal(new Set(view.leads.map(l=>l.domain)).size,3);
  assert.ok(result.kurus<=1000);
});
test('mismatched descriptions and recruiting experience are not agency evidence',()=>{
  const [a,b]=buyers;
  assert.equal(postingText(job(a,0),a.company,data(b)),'');
  assert.equal(jobEvidence(job(a,0),a.company,a.company+' Experience in recruiting agencies.'),undefined);
});
test('irrelevant sources stay out of the model input',()=>{
  const row=job(buyers[0],0);
  for(const title of ['Agency RFP Radar: Government Marketing & Design RFPs','Head of Growth Salary 2026','AI fintech Rogo raises $50M','Agency pricing guide']){
    assert.ok(excludedSource({...row,title},'US'));
  }
  assert.ok(!excludedSource(row,'US'));
});
test('a missing website cannot turn a closed job into an active candidate',async()=>{
  const {result,view}=await run(io=>{
    io.inspect=async()=>({text:''});
    io.jobPage=async()=>({expired:true});
  });
  assert.equal(result.manual_added+view.leads.length,0);
});
