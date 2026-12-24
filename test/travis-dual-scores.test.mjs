import test from 'node:test';
import assert from 'node:assert/strict';
import {simulate,sampleService,sampleDirectory} from '../travis/preview.mjs';
import {siteSnapshot} from '../travis/site-audit.mjs';
import {profileFor,commercialResults,purchaseProof} from '../travis/commercial.mjs';
import {judgePrompt} from '../travis/engine.mjs';

const date=new Date().toISOString().slice(0,10);
const names=['OGLmove','Actively BLACK','Sweetflexx','Irazia','Discount Tackle','Black Diamond','Eberlestock',
  'Target Sports USA','Gymreapers','Takomo Golf','Selkirk Sport','BRUCE BOLT','Absolutely Ridiculous',
  'Jackery','RUDIS','Venum','Sports Basement','CCS'];
const score={index:0,basis:[0],opportunity:79,intent:19,service:'Büyüme',why:'E-ticaret lideri aranıyor.',
  timing:'Yeni yayımlanan ilan',risk:'İç ekip işe alımı olabilir.'};

// Reproduce the shape of the US report. All domains, origin statements,
// scores and provider responses are fixtures, not findings about these brands.
test('18 US stores get two scores in one call, one senior opening can be watched without creating any contacts',async()=>{
  const brands=names.map((company,i)=>({company,domain:'sports'+i+'.example'}));
  let calls=0,lookups=0,searches=0;
  const {result,view}=await simulate('US',io=>{
    const listing=sampleDirectory(brands);
    for (const e of listing.entries.slice(0,4)) {
      e.kind='Meta';
      e.url='https://adpackery.com/brands/'+e.company.toLowerCase().replace(/ /g,'');
      e.ad={...e,platform:'Meta',date,fact:e.company+' Meta Ads: 1,900 Active Ads'};
    }
    io.directory=async()=>listing;
    io.seedSearch=async()=>[];
    io.screen=async()=>brands.slice(0,14);
    io.detail=async qs=>{
      searches+=qs.length;
      assert.ok(qs.every(q=>q.length<=200));
      return [
        {title:'Head of Ecommerce & Digital Marketing at RUDIS',content:'RUDIS is hiring a Head of Ecommerce & Digital Marketing',
          url:'https://jobs.example/job1',published_date:date,source_type:'direct'},
        {title:'Best inexpensive golf drivers by Takomo Golf',content:'Takomo Golf launches a product giveaway',
          url:'https://sports9.example/blog',published_date:date,source_type:'direct'}
      ];
    };
    io.inspect=async(url,domain,audit)=>{
      if (!audit) return {};
      const {company}=brands.find(b=>b.domain===domain);
      const text=company+' American company. Shop now.'+(company==='Black Diamond'?' Save 15% on your first order.':'');
      return {text,store:siteSnapshot(text,url,domain)};
    };
    io.judge=async(prompt,retry)=>{
      calls++;assert.ok(!retry && Buffer.byteLength(prompt)<=11000);
      assert.doesNotMatch(prompt,/missing evidence|reviewOnly|No score or intent/);
      assert.match(prompt,/opportunity.*intent/);
      const rows=JSON.parse(prompt.split('\n').at(-1));
      assert.deepEqual(rows.map(r=>r.company).sort(),[...names].sort());
      return rows.map(r=>r.company==='RUDIS'?{...score,index:r.index}:
        {...score,index:r.index,opportunity:99,intent:99,why:'Yüksek puan kanıt yerine geçmez.'});
    };
    io.contacts=async()=>{lookups++;return []};
  });
  assert.equal(calls,1);assert.equal(searches,2);
  assert.equal(result.discovery.named,18);
  assert.equal(result.discovery.scored,18);
  assert.equal(result.commercial.length,18);
  assert.deepEqual(result.watch.map(w=>[w.company,w.score,w.intent]),[['RUDIS',79,19]]);
  assert.equal(lookups+result.matches+result.total_added+view.leads.length,0);
  assert.equal(result.kurus,907);
  assert.ok(!result.reserved.recheck);
});

const target={company:'WillowStore',domain:'willow.example',site:'WillowStore American company. Shop now.',siteUrl:'https://willow.example/'};
const job={title:'WillowStore is hiring a Head of Ecommerce',content:'Join our digital marketing team',
  url:'https://jobs.example/senior',published_date:date};
function decision(profile,v) {
  const {selected}=judgePrompt([],'US',false,[profile]);
  return commercialResults([profile],selected,[v])[0];
}
test('watch thresholds reject stale, closed, public, wrong-country and malformed observations',()=>{
  const get=(brand,event,change)=>decision(profileFor(brand,null,event,'US'),{...score,...change});
  assert.equal(get(target,job,{opportunity:70,intent:0}).status,'İzleme');
  for (const change of [{opportunity:69},{intent:105},{intent:'100'},{opportunity:80.5},{basis:[]},
    {basis:[0,0]},{basis:[4]},{service:'Belirsiz'},{why:'missing evidence'},{risk:'<script>alert()'}])
    assert.notEqual(get(target,job,change).status,'İzleme');
  for (const event of [{...job,published_date:'2020-01-01'},{...job,content:'The position is closed'},
    {...job,title:'AnotherStore is hiring a Head of Ecommerce'}])
    assert.notEqual(get(target,event).status,'İzleme');
  assert.notEqual(get({...target,site:'WillowStore shop ships to the US'},job).status,'İzleme');
  assert.notEqual(get({...target,domain:'willow.gov'},job).status,'İzleme');
});

test('only complementary evidence may turn a real ad into a commercial watch',()=>{
  const url='https://adpackery.com/brands/willowstore';
  const brand={...target,origin:{kind:'Meta',url,ad:{...target,url,date,fact:'WillowStore Meta Ads: 990 Active Ads'}}};
  for(const [fact,expected] of [['Subscribe and save 15%','İzleme'],['Free shipping over $30','Yetersiz kanıt']]) {
    const p=profileFor(brand,{observedAt:date,issues:[],context:[{url:brand.siteUrl,fact}]},null,'US');
    assert.equal(decision(p,{...score,intent:99,basis:[0,1]}).status,expected);
    assert.notEqual(decision(p,{...score,intent:99}).status,'İzleme');
  }
});

test('purchase evidence must identify this buyer and an active, literal request',()=>{
  const fact='WillowStore seeks a marketing agency';
  const valid=(title,quote=fact)=>purchaseProof({...target,row:{title,content:'',published_date:date}},{fact:quote});
  assert.ok(valid(fact));
  for(const text of ['MegaWillowStore seeks a marketing agency','WillowStore is not seeking a marketing agency',
    fact+' (closed)',job.title,'WillowStore appointed a marketing agency','AnotherStore seeks a marketing agency'])
    assert.ok(!valid(text,text));
  assert.ok(!valid(job.title));
});

test('commercial scores cannot override quality, contact checks or a rejected intent',async()=>{
  for (const variant of ['intent','points','proof','rejected','contacts','approved']) {
    let lookups=0;
    const {result,view}=await simulate('US',io=>{
      sampleService(io);
      const judge=io.judge,contacts=io.contacts;
      io.judge=async prompt=>(await judge(prompt)).map(v=>{
        if(!v.points) return v;
        if(variant==='intent')return {...v,intent:69};
        if(variant==='points')return {...v,points:[7,10,10,2,2]};
        if(variant==='proof')return {...v,fact:'A completely invented source assertion'};
        if(variant==='rejected')return {...v,match:false};
        return v;
      });
      io.contacts=async(...args)=>{lookups++;return variant==='contacts'?[]:contacts(...args)};
    });
    assert.equal(lookups,['approved','contacts'].includes(variant)?2:0,variant);
    assert.equal(view.leads.length,variant==='approved'?2:0,variant);
    assert.equal(result.watch.length,variant==='approved'?1:3,variant);
    assert.equal(new Set(result.watch.map(w=>w.company)).size,result.watch.length);
    assert.ok(result.kurus<=1000);
    if(variant==='proof')assert.equal(result.kurus,998);
    if(variant==='points')assert.ok(result.commercial.some(c=>c.points?.join(',')==='7,10,10,2,2'));
    if(variant==='approved'){
      assert.ok(view.leads.every(l=>l.review_status==='pending'));
      assert.ok(view.research.every(r=>JSON.parse(r.verification).intent>=70));
    }
  }
});

test('two verified developments can support a watch without implying procurement',()=>{
  const primary={...job,title:'WillowStore opens new retail stores',content:'The new stores open this week.'};
  const related={url:'https://news.example/capital',published_date:date,tags:['funding'],
    excerpt:'WillowStore raises $12 million to grow its distribution.'};
  const p=profileFor(target,null,primary,'US',related);
  const r=decision(p,{...score,basis:[0,1]});
  assert.equal(r.status,'İzleme');
  assert.equal(r.evaluate,false);
  assert.equal(r.proofs.length,2);
});

test('dense multibyte briefs keep all score slots, a quoted source is mandatory for cards',()=>{
  const profiles=Array.from({length:20},(_,i)=>({company:'İ'.repeat(55)+i,domain:'shop'+i+'.example',
    facts:[{url:'https://shop'+i+'.example/jobs',kind:'Gelişme',signal:'brief',fact:'İ'.repeat(165)}]}));
  const items=profiles.slice(0,6).map(p=>({...p,site:'界'.repeat(3000),row:{published_date:date,url:p.facts[0].url,
    title:p.company,content:'界'.repeat(3000)},related:{published_date:date,excerpt:'界'.repeat(170)}}));
  const {prompt,selected}=judgePrompt(items,'TR',false,profiles);
  assert.ok(Buffer.byteLength(prompt)<=11000);
  assert.equal(selected.length,20);
  assert.ok(selected.some(r=>r.brief));
  assert.ok(selected.slice(6).every(r=>!r.brief));
  assert.ok(selected.every(r=>Array.isArray(r.facts)));
});
