import test from 'node:test';
import assert from 'node:assert/strict';
import {usEvidence} from '../travis/market.mjs';
import {profileFor,commercialResults} from '../travis/commercial.mjs';
import {evidenceFor,verifyBrand} from '../travis/brands.mjs';
import {signals,coverage} from '../travis/signals.mjs';
import {selectSources,potential,qualify,opportunityCount} from '../travis/quality.mjs';
import {judgePrompt} from '../travis/engine.mjs';
import {siteSnapshot,auditBrand,stalePromotion} from '../travis/site-audit.mjs';
import {simulate,sampleDirectory} from '../travis/preview.mjs';

const date=new Date().toISOString().slice(0,10);
const buyer={company:'ToyHouse',domain:'toyhouse.example',siteUrl:'https://toyhouse.example/'};
const source=(title,i,content='The latest retail and store updates for shoppers')=>({
  title,content,url:'https://publisher.example/post/'+i,published_date:date,source_type:'tavily'
});
// Titles and the essential fixture excerpts from the US report. Test URLs,
// dates, origin claims and model decisions are local, never live data.
const examples=[
  source('John on Facebook: "New The Uzzle Expansion 1 board game. This set includes two new blocks and 50 Level 5 challenge cards"',1),
  source('Kelly on Facebook: "The Uzzle Board Game + Expansion Pack 🧩🎲 Race to build the pattern on the card"',2),
  source('Jazwares Expands Stranger Things Universe with New Collectibles Range - Brand License',3,'The lineup also introduces new characters.'),
  source('Relatable company profile: firmographics, business model, customers, competitors | akta.pro',4,
    '# Relatable ## Relatable competitors and assessment ### Expansion highlights5 records ### Direct peers - Squishmallows (Jazwares)')
];
test('only the actual collectibles launch remains from four reported growth sources',()=>{
  const rows=selectSources(examples,new Set(),'US');
  assert.equal(opportunityCount(rows),1);
  assert.equal(coverage(examples).expansion,1);
  assert.deepEqual(evidenceFor({company:'The Uzzle'},rows),[]);
  assert.deepEqual(evidenceFor({company:'Jazwares'},rows).map(e=>e.url),[examples[2].url]);
  for (const r of [examples[0],examples[1],examples[3]]) {
    assert.equal(potential(r),false);
    assert.deepEqual(signals(r),[]);
  }
});
test('company-specific expansion, hiring and funding survive product vocabulary, competitors do not inherit events',()=>{
  const real=source('ToyHouse expands distribution to 40 new stores',5,'The range includes an expansion pack and game accessories.');
  const rival=source('Northwind opens new stores in California',6,'Competitors include ToyHouse and others.');
  const job=source('ToyHouse is hiring a Head of Ecommerce',7,'The role supports board games and expansion packs.');
  const capital=source('ToyHouse raises $10 million in funding',8);
  for(const r of [real,job,capital])assert.equal(evidenceFor(buyer,[r]).length,1);
  assert.equal(evidenceFor(buyer,[rival]).length,0);
  assert.deepEqual(signals(job),['jobs']);
  assert.ok(!potential(source('Kutu Oyunu genişleme paketi',9)));
});
test('a distant, first-party US statement retains its quote and URL through scoring and validation',async()=>{
  const fact='ToyHouse was founded in Miami, Florida.';
  const about=buyer.siteUrl+'pages/our-story';
  const site='ToyHouse Shop now with 60 employees.';
  const pages=[];
  const brand=await verifyBrand(buyer,{inspect:async url=>{
    pages.push(url);
    if(url===buyer.siteUrl)return {text:site,links:[about]};
    if(url===about)return {text:'ToyHouse story',identityText:'ToyHouse '+'Catalogue '.repeat(800)+fact};
    return {};
  }},'US',/founded in|American company/i);
  assert.equal(pages.length,3);
  assert.deepEqual(brand.originProof,{url:about,fact});
  const row=source('ToyHouse seeks a marketing agency',5,'ToyHouse seeks a marketing agency for a rollout with 40 stores.');
  const p=profileFor(brand,null,row,'US');
  assert.equal(p.market,true);
  const {selected}=judgePrompt([{...brand,row}],'US',false,[p]);
  assert.equal(selected[0].originQuote,fact);
  const answer={country:'US',match:true,confidence:'high',points:[27,22,15,14,9],fact:row.title,
    geography:fact,scale:'with 40 stores',why:'Performance service',timing:'Current brief',signal:'Agency search',
    need:'Growth partner',role:'Director',risk:'Budget unknown',approach:'Measurement plan',capacity:'40 stores'};
  const accepted=qualify(answer,{...brand,row},'US');
  assert.ok(accepted.proof.some(f=>f.url===about&&f.fact===fact));
  assert.equal(qualify(answer,{...brand,row,originProof:{url:'https://fake.example/',fact}},'US'),null);
  assert.equal(qualify({...answer,geography:'ToyHouse is American'},{...brand,row},'US'),null);
  const foreign='ToyHouse ships to the United States';
  assert.equal(qualify({...answer,geography:foreign},{...brand,row,originProof:{url:about,fact:foreign}},'US'),null);
});
test('resolve full-page US proof after repeated navigation but reject shipping, resellers, foreign origins and loose mentions',()=>{
  const proof=text=>usEvidence(buyer.company,buyer.domain,buyer.siteUrl,text);
  for (const text of ['ToyHouse products. '.repeat(50)+'ToyHouse was founded in California.',
    'ToyHouse. Our global headquarters are in California.', 'ToyHouse. We are headquartered in Miami, Florida.',
    'ToyHouse was founded in 2011 in California.', 'US-based ToyHouse makes toys.'])
    assert.ok(proof(text),text);
  for (const text of ['ToyHouse. Free shipping on US orders.','ToyHouse. Our retailer is based in New York.',
    'ToyHouse. OtherBrand is headquartered in California.', 'ToyHouse is not a US-based brand.',
    'ToyHouse is based in Berlin with a partner headquartered in Seattle.',
    'ToyHouse. We manufacture in California.', 'ToyHouse. Products designed in the USA.',
    'ToyHouse. US-based ToyHousehold sells products.', 'ToyHouse shop. Our US warehouse is based in Austin.'])
    assert.equal(proof(text),undefined,text);
  assert.ok(!usEvidence(buyer.company,buyer.domain,'https://toyhouse.example.fake.com/','ToyHouse was founded in California.'));
});
test('product slots prioritize merchandise, prices and repeat-purchase evidence without additional page calls',async()=>{
  const samples=['gift-card','egift-card','shipping-protection','old','blocks','puzzle','extra'];
  const markup=samples.map(x=>'<a href="/products/'+x+'">Shop now</a>').join('');
  const store=siteSnapshot('ToyHouse shop now. Subscribe and save. '+markup,buyer.siteUrl,buyer.domain);
  const visited=[];
  const audit=await auditBrand({...buyer,store},{inspect:async (url,domain)=>{
    visited.push(url);
    const name=url.endsWith('/blocks')?'Blocks':'Puzzle';
    return {store:siteSnapshot('<h1>'+name+'</h1> $24.95 Add to cart. Free shipping over $90.',url,domain)};
  }});
  assert.deepEqual(visited.map(u=>u.split('/').pop()),['blocks','puzzle']);
  const p=profileFor({...buyer,store},audit,null,'US');
  const {prompt}=judgePrompt([],'US',false,[p]);
  assert.match(prompt,/Blocks · \$24.95/);assert.match(prompt,/Puzzle · \$24.95/);
  assert.match(prompt,/Subscribe and save/);
  assert.doesNotMatch(prompt,/gift.card|\$90/i);
  assert.equal(audit.issues.length,0);
});
test('stale seasonal copy and expired offers cannot become current commercial evidence',()=>{
  const december=new Date('2026-12-24T10:00:00Z');
  for (const s of ["Mother's Day Sale",'Mother’s Day special','Anneler Günü','Offer ends 2026-12-12','Sale 2025','Expired discount'])
    assert.ok(stalePromotion(s,december),s);
  assert.equal(stalePromotion('Year-end Sale 2026',december),false);
  assert.equal(stalePromotion('Mother’s Day offer',new Date('2026-05-02')),false);
  const store=siteSnapshot('ToyHouse. Shop now. Save 10% on your first order. Offer ends 2020-01-01.',buyer.siteUrl,buyer.domain);
  assert.equal(store.campaign,'');
});
test('ad inventory and a rewards menu cannot be presented as spend or a current launch',()=>{
  const facts=[{url:'https://adpackery.com/brands/toyhouse',kind:'Reklam gözlemi',signal:'ad',fact:'ToyHouse 519 ads',date},
    {url:buyer.siteUrl,kind:'Satış modeli',signal:'model',fact:'Rewards Program'}];
  const p={...buyer,market:true,observed:date,facts};
  const {selected}=judgePrompt([],'US',false,[p]);
  const answer={index:0,opportunity:40,intent:15,basis:[0,1],service:'CRM',
    why:'59 aktif reklam yüksek medya harcaması gösteriyor',timing:'Aktif rewards lansmanı dönemi',risk:'Harcama kanıtı sadece reklam sayısı'};
  const [row]=commercialResults([p],selected,[answer]);
  assert.doesNotMatch(JSON.stringify(row),/yüksek medya|lansmanı|Harcama kanıtı/);
  assert.deepEqual([row.opportunity,row.intent,row.status],[40,15,'Yetersiz kanıt']);
  assert.match(row.reason,/70/);
});
test('US report fixture uses two search calls and a single Claude reservation, no score changes or forced leads',async()=>{
  let calls=0,queries=0;
  const brands=['Strolee Baby','Montessori Generation','Mockingbird','SpeedCubeShop','PLUSHSHOP','The Uzzle',
    'Tokullectibles','Limited Run Games','MOB Entertainment','Jazwares','sonnyangelstore-usa','TheCubicle']
    .map((company,i)=>({company,domain:'toys'+i+'.example'}));
  const {result,view}=await simulate('US',io=>{
    io.screen=async()=>brands;
    io.directory=async()=>sampleDirectory(brands);
    io.seedSearch=async()=>[];
    io.detail=async qs=>{queries+=qs.length;return examples};
    io.inspect=async(url,domain,audit)=>{
      if(!audit)return {};
      const name=brands.find(b=>b.domain===domain).company;
      const text=name+' Shop now. Products. '+'Menu '.repeat(100)+name+' was founded in California.';
      return {text,store:siteSnapshot(text,url,domain)};
    };
    io.judge=async (prompt,retry)=>{
      calls++;assert.ok(!retry && Buffer.byteLength(prompt)<=11000);
      assert.doesNotMatch(prompt,/Expansion Pack|Expansion 1|Expansion highlights/);
      assert.match(prompt,/Collectibles Range/);
      return JSON.parse(prompt.split('\n').at(-1)).map(r=>({index:r.index,opportunity:40,intent:15,basis:[],
        service:'Belirsiz',why:'Kanıtlar yetersiz.',timing:'Tarih belirsiz.',risk:'Hizmet talebi yok.'}));
    };
  });
  assert.equal(result.researched,12);
  assert.equal(result.commercial.filter(r=>r.originProof).length,12);
  assert.deepEqual([result.signals,result.source_count,result.coverage.expansion],[1,1,1]);
  assert.deepEqual(result.datedSources.map(s=>[s.companies,s.url]),[[['Jazwares'],examples[2].url]]);
  assert.deepEqual([queries,calls,result.kurus],[2,1,907]);
  assert.equal(view.leads.length+result.watch.length+result.matches,0);
});
