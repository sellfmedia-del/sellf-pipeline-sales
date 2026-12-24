import test from 'node:test';
import assert from 'node:assert/strict';
import { createRateReader } from '../travis/rates.mjs';
import { simulate, sampleService } from '../travis/preview.mjs';
import { ledger, prices } from '../travis/budget.mjs';

const time = Date.parse('2026-12-24T07:45:00Z');
const daily = 'https://www.tcmb.gov.tr/kurlar/today.xml';
const backup = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml';
const archive = 'https://www.tcmb.gov.tr/kurlar/202612/23122026.xml';
const tcmb = (date='23.12.2026', value='51.49') =>
  '<Tarih_Date Tarih="'+date+'"><Currency CurrencyCode="USD"><ForexSelling>'+value+'</ForexSelling></Currency></Tarih_Date>';
const ecb = (date='2026-12-23', price='66') =>
  '<Cube time="'+date+'"><Cube currency="USD" rate="1.1"/><Cube currency="TRY" rate="'+price+'"/></Cube>';
const response = text=>new Response(text);
const offline = ()=>{ throw Error('unavailable'); };

test('fast primary shares in-flight requests and keeps the original USD margin and minimum',async()=>{
  const calls=[];
  const read=createRateReader({clock:()=>time,request:async(url,options)=>{
    calls.push(url);
    assert.equal(options.redirect,'error');
    assert.ok(options.signal instanceof AbortSignal);
    return response(tcmb());
  }});
  const [a,b]=await Promise.all([read(),read()]);
  assert.deepEqual(a,{source:'TCMB',date:'2026-12-23',rate:70});
  assert.deepEqual(a,b);
  assert.deepEqual(calls,[daily]);
});

test('a stalled primary is cancelled after an independent dated ECB cross-rate succeeds',async()=>{
  let cancelled=false;
  const read=createRateReader({clock:()=>time,delay:2,request:(url,{signal})=>{
    if(url===daily) return new Promise((_,reject)=>signal.addEventListener('abort',()=>{
      cancelled=true;reject(Error('cancelled'));
    }));
    assert.equal(url,backup);
    return response(ecb());
  }});
  assert.deepEqual(await read(),{source:'ECB',date:'2026-12-23',rate:81});
  assert.equal(cancelled,true);
});

test('invalid primary or unavailable currency does not block a verified independent fallback',async()=>{
  for (const body of ['<html>Unavailable</html>',tcmb('15.12.2026'),tcmb('25.12.2026'),tcmb('32.11.2026'),
    tcmb().replace('USD','EUR'),tcmb(undefined,'0'),tcmb(undefined,'NaN'),tcmb().repeat(2)]) {
    const read=createRateReader({clock:()=>time,request:async url=>response(url===daily?body:ecb())});
    assert.equal((await read()).source,'ECB');
  }
});

test('a cold instance can use a correctly dated archive, including previous Friday on Monday',async()=>{
  for (const [now,expected,date] of [[time,archive,'23.12.2026'],
    [Date.parse('2026-12-28T09:00Z'),archive.replace('23122026','25122026'),'25.12.2026']]){
    const calls=[];
    const read=createRateReader({clock:()=>now,request:async url=>{
      calls.push(url);
      return url===expected?response(tcmb(date)):new Response('',{status:503});
    }});
    assert.equal((await read()).source,'TCMB arşivi');
    assert.deepEqual(calls,[daily,backup,expected]);
  }
});

test('a temporary outage uses a validated quote without refreshing its lifetime or ignoring publication age',async()=>{
  for (const [publication,advance] of [['23.12.2026',86400001],['20.12.2026',18*3600000]]) {
    let now=time,online=true;
    const read=createRateReader({clock:()=>now,request:async()=>online?response(tcmb(publication,'60')):offline()});
    assert.equal((await read()).rate,81);
    online=false;
    now+=60000;
    assert.equal((await read()).cached,true);
    now=time+advance;
    await assert.rejects(read(),{code:'TRAVIS_RATE_UNAVAILABLE'});
    online=true;
    now=time;
    assert.equal((await read()).cached,undefined);
  }
});

test('invalid cross-rates and a mismatched archive cannot unlock model, search or contact charges',async()=>{
  for (const xml of [ecb('2026-12-01'),ecb('2026-12-25'),ecb(undefined,'0'),ecb().replace('USD','EUR'),
    ecb().replace('1.1','0'),ecb()+ecb(),ecb().replace('</Cube>','')]){
    const read=createRateReader({clock:()=>time,request:async url=>
      url===daily?offline():response(url===backup?xml:tcmb('22.12.2026'))});
    let calls=0;
    await assert.rejects(simulate('US',io=>{
      io.rate=read;
      for(const name of ['directory','linkedin','seedSearch','detail','screen','judge','contacts'])
        io[name]=async()=>{calls++;return []};
    }),e=>e.status===502 && /USD\/TL.*0,00 TL/.test(e.message));
    assert.equal(calls,0);
  }
});

test('a fallback is pinned across steps, visible in the report and never bypasses the ledger',async()=>{
  for(const country of ['TR','UK','US']){
    let calls=0;
    const reader=createRateReader({clock:()=>time,request:async url=>url===backup?response(ecb()):offline()});
    const {result}=await simulate(country,io=>{
      sampleService(io);
      io.rate=async()=>{calls++;return reader()};
    });
    assert.equal(calls,1);
    assert.ok(result.warnings.some(w=>w.includes('ECB') && w.includes('2026-12-23')));
    assert.ok(result.kurus<=1000);
    assert.equal(result.kurus,Object.values(result.reserved).reduce((s,v)=>s+v,0));
    assert.equal(result.reserved.gemini,Math.ceil(prices.gemini*81/10000));
    assert.equal(ledger(81,result.reserved).snapshot().kurus,result.kurus);
  }
});
