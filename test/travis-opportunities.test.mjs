import test from 'node:test';
import assert from 'node:assert/strict';
import { advance, version, judgePrompt } from '../travis/engine.mjs';
import { simulate, sampleDirectory } from '../travis/preview.mjs';
import { opportunityCount, selectSources, shortlist, potential } from '../travis/quality.mjs';
import { judge } from '../travis/providers.mjs';

const source = (title, i) => ({
  title, content: 'Retail Gazette: General retail market news and comments from a CEO.',
  url: 'https://publisher.example/' + i,
  source_type: 'rss', published_date: new Date().toISOString()
});

test('publisher names, roundups and repeat headlines do not suppress targeted searches', async () => {
  const feeds = Array.from({length: 80}, (_, i) => ({
    ...source(i % 2 ? 'How to launch a new business' : 'UK growth updates ' + i, i),
    url: 'https://feed' + i % 4 + '.example/' + i
  }));
  const launch = source('Northshore opens a Birmingham retail store', 99);
  assert.equal(opportunityCount([...feeds, launch, { ...launch, url: launch.url+'a' }]), 1);
  const calls = [];
  const { result } = await simulate('UK', io => {
    io.directory=async()=>sampleDirectory([{company:'Northshore',domain:'northshore.example'}]);
    io.feeds = () => [Promise.resolve(feeds)];
    io.search = async (_, kind) => { calls.push(kind); return kind === 'direct' ? [launch] : []; };
    io.linkedin = async () => { calls.push('linkedin'); return []; };
    io.screen = async prompt => {
      assert.ok(!prompt.includes(launch.title));
      calls.push('brand');
      return [{company:'Northshore',domain:'northshore.example'}];
    };
    io.page = async ()=>'Northshore UK shop products';
    io.judge = async ()=>[{index:0,country:'UK',match:false,risk:'Weak need'}];
  });
  assert.deepEqual(calls, ['brand','news', 'direct', 'linkedin']);
  assert.equal(result.signals, 1);
  assert.equal(result.matched,1);
  assert.equal(result.source_count,1);
  assert.deepEqual(result.unselected,[]);
  assert.equal(result.matches, 0);
});

test('UK retail signals survive entity decoding and aliases still deduplicate', () => {
  const rows = selectSources([
    'In Pictures: Rodd &#038; Gunn unveils new Guildford store as UK expansion continues',
    'Garage to continue UK expansion with new store at Birmingham’s Bullring',
    'Grace Beverley-backed Water2skin lands at Boots six months after debut'
  ].map(source), new Set());
  assert.equal(rows.filter(potential).length, 3);
  const picks = [{ index: 0, company: 'Rodd & Gunn', domain: 'sample.example' }];
  assert.equal(shortlist(picks, rows, new Set()).length, 1);
  assert.equal(shortlist(picks, rows, new Set(['roddgunn'])).length, 0);
  assert.ok(potential(source('Yeni satış kanalı için ajans arayışı başladı', 4)));
});

test('verify names past 300 characters, try official about page, diagnose unavailable sites', async () => {
  const { result } = await simulate('UK', io => {
    io.page = async url => {
      if (url.includes('lumavale')) return 'Navigation '.repeat(110) + 'LumaVale UK headquartered shop';
      if (url.includes('teraslate') && url.endsWith('/about')) return 'TeraSlate UK headquartered shop';
      return '';
    };
  });
  assert.equal(result.total_added, 2);
  assert.equal(result.verified, 2);
  assert.match(result.decisions.find(d => d.company === 'NoraBrook').reason, /erişilemedi/);
});

test('backup brand takes the place of a failed homepage before review', async () => {
  const names = Array.from({length:7}, (_,i) => 'SampleCo'+i);
  const {result} = await simulate('UK', io => {
    io.feeds = () => [Promise.resolve(names.map((n,i)=>source(n+' opens a London store', i)))];
    io.directory=async()=>sampleDirectory(names.map(company=>({company,domain:company.toLowerCase()+'.example'})));
    io.screen = async () => names.map((company,index)=>({company,index,domain:company.toLowerCase()+'.example'}));
    io.page = async url => (names.slice(1).find(n => url.includes(n.toLowerCase())) || '') + ' UK retail';
    io.judge = async () => names.slice(1).map((_,index)=>({index,country:'UK',match:false,risk:'No commercial need'}));
  });
  assert.equal(result.verified,6);
  assert.equal(result.shortlisted,7);
  assert.equal(result.decisions.filter(d=>d.company==='SampleCo6' && d.reason.includes('No commercial need')).length,1);
  assert.equal(result.reserved.recheck,undefined);
});

test('once only, recover fresh events overlooked by an empty legacy UK run', async () => {
  const item = source('Newco launches in UK with a new retail partner',1);
  const stale = {...source('Oldco launches in the UK',2),published_date:'2020-01-01'};
  const previous = {id:'prior',usage:{qualified:0,reviewed_urls:[item.url,stale.url]}};
  for (const already of [false,true]) {
    const run = {status:'running',id:'r',user_id:'u',started_at:new Date().toISOString(),
      strategy:{version,phase:0,target_country:'UK'},usage:{}};
    let saved=[];
    const db = async (path, opts) => {
      if (opts?.method==='PATCH') { Object.assign(run,structuredClone(opts.body)); return [{}]; }
      if (opts?.method==='POST') {saved=opts.body; return [];}
      if (path.includes('limit=8')) {
        assert.match(path,/target_country=eq.UK/);
        return [previous,{usage:{recovered_urls:already?[item.url]:[]}}];
      }
      if (path.startsWith('travis_run_sources?')) return [item,stale];
      return [];
    };
    const io={rate:async()=>70,feeds:()=>[Promise.resolve([item])],search:async()=>[],linkedin:async()=>[]};
    io.directory=async()=>sampleDirectory([{company:'Newco',domain:'newco.example'}]);
    io.screen=async prompt=>{
      assert.equal(prompt.includes(item.title),!already);
      return [{company:'Newco',domain:'newco.example'}];
    };
    io.page=async ()=>'Newco UK retail';
    await advance(db,run,io);
    await advance(db,run,io);
    assert.deepEqual(saved.map(r=>r.url),already?[]:[item.url]);
  }
});

test('evidence prompt includes late UK context and six candidates within the byte ceiling', () => {
  const items = Array.from({length:6}, (_,i) => ({
    company:'Étoile'+i,domain:'example.com',
    row:{title:'New launch in December', content:'şğ'.repeat(650)+' now opening in Birmingham, United Kingdom'},
    site:'Şişli '.repeat(500)+' British fashion label'
  }));
  const {prompt,selected}=judgePrompt(items,'UK');
  assert.equal(selected.length,6);
  assert.ok(Buffer.byteLength(prompt)<=11000);
  assert.match(prompt,/Birmingham/);
});

test('one bounded repair when proof is malformed, with no paid retry for a substantive rejection',async () => {
  for (const rate of [70,71]) {
    const calls=[];
    const {result}=await simulate('UK',io=>{
      io.rate=async()=>rate;
      const base=io.judge;
      io.judge=async (prompt,retry=false)=>{
        calls.push(retry);
        const verdicts=await base();
        if (retry) return verdicts.slice(0,1);
        return verdicts.map((v,i)=>i===0?{...v,fact:'not in news at all'}:{...v,match:false,risk:'Weak fit'});
      };
    });
    assert.equal(result.total_added,rate===70?1:0);
    assert.deepEqual(calls,rate===70?[false,true]:[false]);
    assert.ok(result.kurus<=1000);
    assert.match(result.decisions[0].reason,/alıntısı/);
    assert.equal(result.decisions[0].score,88);
    if(rate===70) assert.equal(result.kurus,998);
  }
  const {result}=await simulate('UK',io=>{
    const base=io.judge;
    io.judge=async()=> (await base()).map(v=>({...v,points:[8,22,15,14,9]}));
  });
  assert.equal(result.reserved.recheck,undefined);
  assert.ok(result.decisions.every(d=>d.reason.includes('sinyali zayıf')));
  assert.equal(result.matches,0);
});

test('evidence repair token check fails closed including output ceiling',async t=>{
  let count=2501;
  const bodies=[];
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    if(url.endsWith('count_tokens')) return Response.json({input_tokens:count});
    bodies.push(JSON.parse(opts.body));
    return Response.json({stop_reason:'end_turn', content:[{type:'text',text:'{"verdicts":[]}'}]});
  });
  await assert.rejects(judge('text',true));
  assert.equal(bodies.length,0);
  count=2500;
  await judge('text',true);
  assert.equal(bodies.length,1);
  assert.equal(bodies[0].max_tokens,800);
});
