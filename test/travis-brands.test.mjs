import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate, sampleDirectory } from '../travis/preview.mjs';
import { discovery, queries, evidenceFor, uniqueBrands } from '../travis/brands.mjs';
import { brandPage } from '../api/travis-run.js';

const now = new Date().toISOString();
const acorn = {company:'Acorn Lane',domain:'acornlane.example'};
const row = (title,i=0) => ({title,url:'https://press.example/'+i,content:'An update from the company.',
  source_type:'rss',published_date:now});

test('brand sourcing precedes all feeds and searches, including when no RSS is available',async()=>{
  const events=[];
  const {result}=await simulate('US',(io,tables)=>{
    tables.leads.push({company:'Secret Prospect'});
    const screen=io.screen, search=io.search;
    io.screen=async prompt=>{events.push('discover'); assert.doesNotMatch(prompt,/Secret Prospect/);return screen();};
    io.feeds=()=>{events.push('rss');return [Promise.reject(Error('offline'))];};
    io.search=async (q,kind)=>{events.push(kind);return search(q);};
    io.linkedin=async q=>{events.push('linkedin');assert.match(q.join(' '),/NoraBrook/);return [];};
  });
  assert.deepEqual(events,['discover','rss','news','direct','linkedin']);
  assert.deepEqual([result.researched,result.matched,result.total_added,result.watch.length],[3,3,2,1]);
  assert.equal(result.warnings.length,1);
});

test('government, agencies, repeated CRM names, recent targets and non-brand hosts never enter search',async()=>{
  const pool=[acorn,{...acorn,company:'Other'}, {company:'City Police',domain:'police.gov'},
    {company:'County Store',domain:'county.example'},{company:'North Agency',domain:'north.example'},
    {company:'Last',domain:'last.example'},{company:'Earlier',domain:'earlier.example'},
    {company:'Social',domain:'www.linkedin.com'},{company:'Fault',domain:'site.example/a'}];
  assert.deepEqual(uniqueBrands(pool,new Set(['last']),new Set(['earlier.example']),()=>{}),[acorn]);
  let calls=0;
  const {result}=await simulate('UK',(io,tables)=>{
    tables.leads.push({company:'Acorn Lane'});
    io.directory=async()=>sampleDirectory([{company:'Petal',domain:'petal.example'},{company:'Foam',domain:'foam.example'}]);
    io.screen=async()=>[acorn,{company:'Petal',domain:'petal.example'},{company:'Foam',domain:'foam.example'}];
    io.page=async url=>url.includes('petal')?'Petal UK an independent personal blog':'Foam UK shop. We are a digital agency';
    for(const name of ['feeds','linkedin','search','judge','contacts'])io[name]=()=>{calls++;return [];};
  });
  assert.equal(calls,0);
  assert.deepEqual(result.reserved,{gemini:123});
  assert.equal(result.decisions.length,3);
});

test('brand-specific queries cover six buyers within existing request limits across markets',()=>{
  const targets=Array.from({length:6},(_,i)=>({company:'x'.repeat(37)+i}));
  for (const country of ['US','TR','UK']) {
    const q=queries(country,targets);
    assert.ok([q.news,q.direct,...q.linkedin].every(s=>s.length<=200));
    assert.equal(q.linkedin.length,3);
    for(const t of targets){
      assert.ok((q.news+q.direct).includes(t.company));
      assert.ok(q.linkedin.join(' ').includes(t.company));
    }
    const prior=[{usage:{focus:'apparel and footwear',brand_domains:['seen.example']}}];
    const d=discovery(country,'',prior,[row('Director, Retail eCommerce Job Details | Vail Resorts')]);
    assert.match(d.prompt,/seen.example/);
    assert.match(d.prompt,/Vail Resorts/);
    assert.notEqual(d.focus,prior[0].usage.focus);
  }
});

test('no Claude or Apollo on unrelated, undated, stale, index-only or duplicate mentions',async()=>{
  const {result}=await simulate('US',io=>{
    io.directory=async()=>sampleDirectory([acorn]);
    io.screen=async()=>[acorn];
    io.page=async()=>'Acorn Lane American company shop. We are hiring a CRM manager.';
    io.feeds=()=>[Promise.resolve([row('Acorn Laneway opens a new online store'),
      row('Acorn Lane Marketing Jobs in United States (9,000+ Open Roles)',1),
      {...row('Acorn Lane hires a chief marketing officer',2),published_date:'2020-01-01'},
      {...row('Acorn Lane seeks a digital agency',3),published_date:null}])];
  });
  assert.equal(result.matched,0);
  assert.equal(result.matches,0);
  assert.equal(result.reserved.claude,undefined);
  assert.match(result.decisions[0].reason,/30 gün/);
  const r=row('Acorn Lane seeks a digital agency in London');
  assert.equal(evidenceFor(acorn,[r,{...r,url:r.url+'dup'}]).length,1);
  assert.equal(evidenceFor({company:'Gap'},[row('Singapore launches new retail channel')]).length,0);
});

test('dated official hiring detail works alone, undated navigation and other domains cannot supply dates',async()=>{
  const url=new URL('https://acornlane.example/');
  const home=brandPage('<a href="/careers">Jobs</a><a href="https://other.example/jobs">Other</a><a href="http://acornlane.example/news">News</a>',url,acorn.domain);
  assert.deepEqual(home.links,['https://acornlane.example/careers']);
  assert.equal(home.date,null);
  const item='<script type="application/ld+json">'+JSON.stringify({'@type':'JobPosting',datePosted:now})+'</script>';
  assert.equal(brandPage(item+item,url,acorn.domain).date,null);
  assert.equal(brandPage(item,url,acorn.domain).date,now);
  assert.deepEqual(brandPage(item,url,'lane.example'),{});
  let verdicts=0;
  const {result}=await simulate('US',io=>{
    io.directory=async()=>sampleDirectory([acorn]);
    io.screen=async()=>[acorn];
    io.inspect=async link=>{
      if(link===url.href)return {...home,text:'Acorn Lane is an American company. Shop our products.'};
      if(link.endsWith('/careers'))return {links:[url.href+'careers/seo-director']};
      if(link.endsWith('seo-director'))return {date:now,text:'Acorn Lane is hiring a SEO director to improve online conversion'};
      return {};
    };
    io.judge=async prompt=>{
      verdicts++;
      assert.match(prompt,/improve online conversion/);
      return [{index:0,country:'US',match:false,risk:'No buying intent'}];
    };
  });
  assert.equal(verdicts,1);
  assert.equal(result.matched,1);
  assert.equal(result.coverage.jobs,1);
  assert.equal(result.total_added,0);
  assert.equal(result.matches,0);
  assert.equal(result.reserved.recheck,undefined);
});
