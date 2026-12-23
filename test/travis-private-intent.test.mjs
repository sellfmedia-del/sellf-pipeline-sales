import test from 'node:test';
import assert from 'node:assert/strict';
import { selectSources, shortlist, linkSignals, qualify } from '../travis/quality.mjs';
import { signals, excludedBuyer, coverage } from '../travis/signals.mjs';
import { discovery, queries } from '../travis/brands.mjs';
import { contacts } from '../travis/providers.mjs';
import { simulate } from '../travis/preview.mjs';
import { enrichApproved, mergeContacts } from '../travis/card-contacts.mjs';
import { ledger } from '../travis/budget.mjs';

const row = (title, host = 'press', content = 'Current commercial news about Acorn Lane and its latest developments.') =>
  ({title,content,source_type:'rss',published_date:new Date().toISOString(),url:'https://'+host+'.example/news'});
const id = '12345678-1234-1234-1234-123456789abc';
const company='Acorn Lane',domain='acorn.example';
const params={id,space:'sample',role:'owner',country:'UK',confirmed:true};

test('exclude non-buyers before screening, including the two US public and trade examples',()=>{
  const rows=[
    row('Suffolk County Police Department Seeks Advertising & Recruitment Marketing Agency','county'),
    row('Southern Lancaster County Chamber of Commerce','chamber','Looking for a marketing partner'),
    row('Belediye yeni reklam ajansı arıyor','tr'),
    row('Marketing agency is hiring a new head of growth','vendor'),
    row('British luxury brand Cavvalure launches in US through Nordstrom','overseas'),
    row('Acorn Lane seeks a paid media agency for the United States')
  ];
  assert.deepEqual(selectSources(rows,new Set(),'US').map(r=>r.title),[rows.at(-1).title]);
  assert.equal(signals(rows.at(-1))[0],'agency');
  for (const name of ['Example Agency','Kent City Council','İstanbul Ticaret Odası','Agency Consulting']) {
    assert.equal(shortlist([{index:0,company:name,domain}],[row(name+' opens a new office')],new Set()).length,0);
  }
  assert.ok(excludedBuyer(company,'public.gov.uk'));
  assert.ok(excludedBuyer(company,domain,'We are a digital marketing agency'));
  assert.ok(!excludedBuyer(company,domain,'We are a consumer brand looking for an agency'));
});

test('sector rotation retains parallel jobs, commercial and LinkedIn intent searches in every region',async()=>{
  for(const country of ['TR','UK','US']){
    const first=discovery(country,'',[],[]), next=discovery(country,'',[{usage:{focus:first.focus}}],[]);
    assert.notEqual(first.focus,next.focus);
    const p=queries(country,[{company:'Acorn Lane'}]);
    assert.ok([p.direct,p.news,...p.linkedin].every(q=>q.includes('"Acorn Lane"')));
    assert.ok([p.direct,p.news].every(x=>x.length<=200));
    assert.match(p.direct,/CRM/); assert.match(p.direct,/SEO/);
    assert.match(p.news,/funding|yatırım/);
    assert.match(p.linkedin.join(' '),/CMO|pazarlama direktörü/);
    assert.match(p.linkedin.join(' '),/agency|ajans/);
    let starts=[];
    const {result}=await simulate(country,io=>{
      const asyncCall=async kind=>{
        starts.push(kind);
        await new Promise(ok=>setImmediate(ok));
        if(starts.length!==3) throw Error('serial');
        return [];
      };
      io.search=(_,kind)=>asyncCall(kind);
      io.linkedin=()=>asyncCall('linkedin');
    });
    assert.deepEqual(starts,['news','direct','linkedin']);
    assert.deepEqual(result.warnings,[]);
    assert.equal(result.kurus,487); assert.equal(result.reserved.claude,undefined);
  }
});
test('a single overrepresented sector cannot crowd out jobs and marketing signals',async()=>{
  const items=Array.from({length:50},(_,i)=>row('Exclusive new retail launch in Dallas by company '+i,'source'+i));
  const {result}=await simulate('US',io=>{
    io.feeds=()=>[Promise.resolve(items)];
  });
  assert.ok(result.reserved.direct&&result.reserved.linkedin);
  const classes=coverage(['Ekibimize e-ticaret yöneticisi arıyoruz','New marketing director joins Acorn Lane',
    'Acorn Lane raises $30 million in funding','Acorn Lane launches a new store','Dijital ajans arıyoruz'].map((x,i)=>row(x,'src'+i)));
  assert.deepEqual(classes,{agency:1,jobs:1,leadership:1,funding:1,expansion:1});
});
test('cross-validation needs a separate publisher, same brand, distinct event and exact quote',()=>{
  const primary=row('Acorn Lane opens a new London store');
  const extra=row('Acorn Lane is hiring a CRM manager','careers','Join the Acorn Lane growth team in London.');
  const item={company,domain,row:primary,site:'Acorn Lane is based in London, England',siteUrl:'https://acorn.example/'};
  linkSignals([item],[primary,row(extra.title),row(primary.title,'syndicated'),row('Acorn LaneX is hiring a CRM manager','wrong')]);
  assert.equal(item.related,undefined);
  linkSignals([item],[primary,extra]);
  assert.equal(item.related.url,extra.url);
  const verdict={match:true,country:'UK',confidence:'high',points:[26,22,0,14,10],fact:primary.title,
    geography:'based in London, England',signal:'New store',need:'Local campaigns',why:'Performance',timing:'Soon',
    risk:'In-house',role:'CMO',approach:'Ask about CRM',capacity:'Unknown',support:extra.title};
  const lead=qualify(verdict,item,'UK');
  assert.equal(lead.score,72);assert.equal(lead.proof.length,3);assert.ok(lead.corroborated);
  assert.equal(qualify({...verdict,support:'Acorn Lane wants to hire an agency'},item,'UK').proof.length,2);
  assert.equal(qualify({...verdict,points:[9,22,0,14,10]},item,'UK'),null);
  assert.equal(qualify({...verdict,country:'US'},item,'US'),null);
});
test('all optional research combinations are capped, including recheck',()=>{
  for(let rate=70;rate<=500;rate++)for(let mask=0;mask<8;mask++){
    let b=ledger(rate);
    const jobs=['news','direct','linkedin'].filter((_,i)=>mask&(1<<i));
    for(const k of [...jobs,'gemini','claude','recheck']){
      b.reserve(k);
      const snap=b.snapshot();
      assert.ok(snap.kurus<=1000);
      b=ledger(rate,snap.reserved);
    }
  }
});

const person={id:'one',name:'Selin Kaya',email:'selin.kaya@acorn.example',email_status:'verified',title:'Marketing Director'};
const full={id,country:'UK',review_status:'approved',company,domain,contact_status:'complete',contacts:[]};
test('only approved cards in the right workspace and a permitted role can request Apollo',async()=>{
  for(const review_status of ['rejected','pending',null]) {
    const db=async path=>{
      assert.match(path,/space_id=eq.sample&country=eq.UK&review_status=eq.approved/);
      return [{...full,review_status}];
    };
    await assert.rejects(enrichApproved(db,()=>assert.fail('No Apollo'),params),{status:409});
  }
  await assert.rejects(enrichApproved(()=>assert.fail('No DB'),contacts,{...params,role:'viewer'}),{status:403});
  await assert.rejects(enrichApproved(async()=>[{...full,domain:'police.gov'}],()=>assert.fail('No Apollo'),params),{status:422});
});
test('manual matches reuse saved contacts, skip duplicates, filter roles and never exceed two reveals',async t=>{
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    const body=JSON.parse(opts.body);
    if(url.endsWith('contacts/search'))return Response.json({contacts:[person]});
    if(url.endsWith('api_search')){
      assert.deepEqual(body.q_organization_domains_list,[domain]);
      return Response.json({people:[person,{id:'hr',title:'HR Director'},...['two','two','three','four'].map(id=>({id,title:'CMO'}))]});
    }
    assert.ok(url.endsWith('/people/match'));calls.push(body.id);
    assert.ok(['reveal_personal_emails','reveal_phone_number','run_waterfall_email','run_waterfall_phone'].every(k=>body[k]===false));
    return Response.json({person:{...person,id:body.id,name:'Ada Smith',email:'ada.smith@acorn.example',
      email_status:body.id==='two'?'unverified':'verified'}});
  });
  const old={name:'Selin Kaya',email:person.email,verification:'apollo_verified',apollo_id:'one'};
  const saved=[];
  const db=async(path,o)=>{
    if(!o) return [{...full,contacts:[old]}];
    assert.equal(o.method,'PATCH');
    assert.match(path,/^travis_leads\?.*review_status=eq.approved&domain=eq.acorn.example/);
    saved.push(o.body); return [{id}];
  };
  const result=await enrichApproved(db,contacts,params);
  assert.equal(result.added,1);assert.equal(result.matches,2);
  assert.deepEqual(calls,['two','three']);assert.equal(saved.length,1);
  assert.deepEqual(saved[0].contacts[0],old);
  assert.equal(saved[0].contacts[1].email,'ada.smith@acorn.example');
});
test('upgrade a saved profile without deleting its metadata or duplicating the email',()=>{
  const old={name:'Selin Kaya',kind:'linkedin',source_url:'https://linkedin.com/in/demo',note:'Keep this'};
  const addition={name:'Selin Kaya',email:person.email,verification:'apollo_verified'};
  const {merged,added}=mergeContacts([old],[addition,addition]);
  assert.equal(added,1);assert.equal(merged.length,1);
  assert.equal(merged[0].kind,'email');assert.equal(merged[0].note,old.note);
  assert.equal(merged[0].source_url,old.source_url);
});
test('a concurrent lookup is refused and a revoked approval cannot receive contacts',async()=>{
  let reads=0;
  const db=async()=>[{...full,review_status:++reads===1?'approved':'rejected'}];
  const first=enrichApproved(db,async()=>[],params);
  await assert.rejects(enrichApproved(db,async()=>[],params),{status:409});
  await assert.rejects(first,{status:409});
});
test('manual lookup route demands confirmation and uses the approved database domain only',async t=>{
  const old=process.env.APOLLO_API_KEY,env=process.env.VERCEL_ENV;
  t.after(()=>{
    for(const [k,v] of Object.entries({APOLLO_API_KEY:old,VERCEL_ENV:env}))
      if(v===undefined)delete process.env[k];else process.env[k]=v;
  });
  process.env.APOLLO_API_KEY='mock';process.env.VERCEL_ENV='test';
  let calls=0;
  t.mock.method(globalThis,'fetch',async(url,o)=>{
    const path=new URL(url).pathname;
    if(path.endsWith('/auth/v1/user')) return Response.json({id:'user'});
    if(path.endsWith('travis_members')) return Response.json([{role:'owner'}]);
    if(path.endsWith('travis_spaces')) return Response.json([{id:'sample'}]);
    if(path.endsWith('travis_leads'))return Response.json([full]);
    if(path.endsWith('contacts/search')){
      calls++;assert.equal(JSON.parse(o.body).q_keywords,domain);
      return Response.json({contacts:[person,{...person,id:'bob',name:'Bob Hill',email:'bob@acorn.example'}]});
    }
    throw Error('unexpected call');
  });
  const {default:handler}=await import('../api/travis-run.js');
  const run=async confirmed=>{
    const res={setHeader(){},status(n){this.code=n;return this},json(x){this.body=x}};
    await handler({method:'POST',headers:{authorization:'Bearer test'},body:{action:'find_decision_makers',
      lead_id:id,country:'UK',space_id:'sample',domain:'wrong.example',confirm_credit_use:confirmed}},res);
    return res;
  };
  assert.equal((await run(false)).code,400);assert.equal(calls,0);
  const r=await run(true);assert.equal(r.code,200);assert.equal(r.body.added,2);
  assert.equal(r.body.matches,0);assert.equal(calls,1);
});

test('hiring freezes, biographies and unrelated mentions are not recruitment or leadership changes',()=>{
  assert.deepEqual(signals(row('With a return to growth still years off, brand limits hiring, cuts travel budget')),[]);
  assert.equal(signals(row('A marketing report', 'posts', 'A new special report ' + 'about market trends '.repeat(6) + 'CMO-CFO alignment')).includes('leadership'),false);
  assert.equal(selectSources([row('Personal update','posts', "Let me reintroduce myself. I'm a fractional Chief Marketing Officer.")],new Set(),'US').length,0);
  assert.ok(signals(row('Acorn Lane is hiring a Performance Marketing Director')).includes('jobs'));
  assert.ok(signals(row('Acorn Lane appoints a new Chief Marketing Officer')).includes('leadership'));
});
