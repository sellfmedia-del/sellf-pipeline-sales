import test from 'node:test';
import assert from 'node:assert/strict';
import {simulate,sampleDirectory} from '../travis/preview.mjs';
import {profileFor,commercialResults} from '../travis/commercial.mjs';
import {siteSnapshot} from '../travis/site-audit.mjs';
import {judgePrompt} from '../travis/engine.mjs';

const date=new Date().toISOString().slice(0,10);
const names=['Aloha','Howdysnax','Snake River Farms',"Willie's Remedy+",'Meat Church','Liquid Death',
  'Dubby Energy','MADRINAS','Onyx Coffee Lab','Chocolate.com','OREO','Boarderie'];

test('twelve-shop replay with no news covers the pool, no paid escalation or accidental leads',async()=>{
  const brands=names.map((company,i)=>({company,domain:'shop'+i+'.example'}));
  let calls=0,searches=0,contacts=0;
  const {result,view}=await simulate('US',io=>{
    const listing=sampleDirectory(brands);
    for (const e of listing.entries.slice(0,2)) {
      e.kind='Meta';
      e.url='https://adpackery.com/brands/'+e.company.toLowerCase();
      e.ad={...e,platform:'Meta',date,fact:e.company+' Meta Ads: 2 Active Ads'};
    }
    io.directory=async()=>listing;
    io.seedSearch=async()=>[];
    io.screen=async()=>brands;
    io.detail=async qs=>{searches+=qs.length;assert.ok(qs.every(q=>q.length<=200));return []};
    io.inspect=async(url,domain,audit)=>{
      if (!audit) return {};
      const i=brands.findIndex(b=>b.domain===domain);
      const text=names[i]+' American company. Shop now. '+([2,3].includes(i)?'Save 15% on your first order.':'');
      const html=i!==11?'':url.endsWith('/')?'<a href="/products/boarderie-gift-card-old">Gift</a>':
        '<meta name="robots" content="noindex"><h1>Boarderie Gift Cards</h1>Add to cart';
      return {text,store:siteSnapshot(html+text,url,domain)};
    };
    io.contacts=async()=>{contacts++;return []};
    io.judge=async (prompt,retry)=>{
      calls++;assert.ok(!retry && Buffer.byteLength(prompt)<=11000);
      const rows=JSON.parse(prompt.split('\n').at(-1));
      assert.deepEqual(rows.map(r=>r.company).sort(),[...names].sort());
      assert.ok(rows.every(r=>!r.brief));
      assert.equal(rows.filter(r=>r.facts.some(f=>f.includes('Active Ads'))).length,2);
      assert.equal(rows.filter(r=>r.facts.some(f=>f.includes('15%'))).length,2);
      assert.ok(!prompt.includes('indekslemeyi kapatıyor'));
      return rows.map(r=>r.facts.some(f=>f.includes('15%'))?
        {index:r.index,opportunity:45,intent:10,basis:[0],service:'CRM',why:'İkinci siparişi ölçme',timing:'İlk satış kampanyası görünür',risk:'Tekrar oranı bilinmiyor'}:
        {index:r.index,pass:'Bağımsız kanıt eksik'});
    };
  });
  assert.equal(result.researched,12);
  assert.equal(result.discovery.sent,12);
  assert.equal(result.discovery.named,12);
  assert.equal(result.commercial.filter(v=>v.service==='CRM').length,2);
  assert.equal(result.matched+contacts+view.leads.length+result.watch.length,0);
  assert.equal(calls,1);assert.equal(searches,2);assert.equal(result.kurus,907);
});

test('only a unique answer citing an actual fact for that brand can be reported',()=>{
  const profile={company:'Shopper',domain:'shopper.example',facts:[{kind:'Satış modeli',fact:'Subscribe and save',url:'https://shopper.example/'}]};
  const verdict={index:0,opportunity:45,intent:10,basis:[0],service:'CRM',why:'Abonelik akışı',timing:'Teklif görünür',risk:'Yenileme oranı belirsiz'};
  const {selected}=judgePrompt([],'TR',false,[profile]);
  const get=answers=>commercialResults([profile],selected,answers)[0];
  for (const edit of [{basis:[1]},{basis:[-1]},{basis:'0'},{service:'fly'},{risk:'<script>'},{why:'https://fake.example'},{index:1},{opportunity:101}])
    assert.equal(get([{...verdict,...edit}]).status,'Yanıt doğrulanamadı');
  assert.equal(get([verdict,verdict]).status,'Yanıt doğrulanamadı');
  assert.equal(get([{...verdict,url:'https://fake.example'}]).url,profile.facts[0].url);
  const p=profileFor({...profile,origin:{ad:{...profile,date:'2020-01-01',fact:'Old Ad'}}},
    {observedAt:date,issues:[],context:[{url:'https://wrong.example/',fact:'Fake'}]});
  assert.equal(p.facts.length,0);
});

test('UTF-8 heavy catalogue fits one request and preserves distinct indices',()=>{
  const profiles=Array.from({length:20},(_,i)=>({company:'İ'.repeat(35)+i,domain:'shop'+i+'.example',
    facts:Array.from({length:5},()=>({kind:'Satış modeli',fact:'Ü'.repeat(165)}))}));
  const {prompt,selected}=judgePrompt([],'TR',false,profiles);
  assert.ok(Buffer.byteLength(prompt)<=11000);
  assert.equal(new Set(selected.map(r=>r.index)).size,20);
  assert.ok(selected.every(r=>!r.brief && r.facts.length));
});

test('large mixed inputs keep scoring and commercial indices separate within the byte cap',()=>{
  const profiles=Array.from({length:20},(_,i)=>({company:'界'.repeat(72)+i,domain:'shop'+i+'.example',
    facts:Array.from({length:5},()=>({kind:'Satış modeli',fact:'界'.repeat(165)}))}));
  const items=profiles.slice(0,6).map(p=>({...p,site:'界'.repeat(3000),row:{published_date:date,
    title:p.company,content:'界'.repeat(3000)},related:{published_date:date,excerpt:'界'.repeat(170)}}));
  const {prompt,selected}=judgePrompt(items,'TR',false,profiles);
  assert.ok(Buffer.byteLength(prompt)<=11000);
  assert.equal(selected.length,20);
  assert.ok(selected.slice(6).every(r=>!r.brief));
  assert.equal(commercialResults(profiles,selected,[],items).length,selected.length);
});
