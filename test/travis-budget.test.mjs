import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bufferedRate, ledger, prices, boundedText, counted } from '../travis/budget.mjs';
import { selectSources, classify, canonical, outcomes } from '../travis/quality.mjs';
import { contact, contacts, screen, judge, linkedin } from '../travis/providers.mjs';
import { advance, version, memory } from '../travis/engine.mjs';
import { simulate, preview } from '../travis/preview.mjs';

test('round up every provider, reserve review first, never exceed 1000 kuruş', () => {
  for (let rate = 70; rate < 500; rate++) {
    let b = ledger(rate);
    for (const k of Object.keys(prices)) {
      const ok = b.reserve(k),
        snap = b.snapshot();
      if (ok) assert.throws(() => b.reserve(k));
      assert.ok(snap.kurus <= 1000 && Number.isInteger(snap.kurus));
      b = ledger(rate, snap.reserved);
    }
    if (rate === 70) assert.equal(b.snapshot().kurus, 998);
    if (rate === 100) assert.ok(b.snapshot().reserved.claude && !b.snapshot().reserved.linkedin);
  }
  for (const data of [{ gemini: 1 }, { foo: 123 }, { claude: NaN }, { news: -10 }])
    assert.throws(() => ledger(70, data));
  for (const rate of [0, 69, NaN, Infinity]) assert.throws(() => ledger(rate));
});
test('exchange rate requires a fresh USD selling rate, prompt bounds include multibyte text', () => {
  const sample =
    '<Tarih_Date Tarih="22.12.2026"><Currency CurrencyCode="USD"><ForexSelling>51.4400</ForexSelling></Currency></Tarih_Date>';
  assert.equal(bufferedRate(sample, Date.parse('2026-12-22')), 70);
  assert.throws(() => bufferedRate(sample, Date.parse('2026-12-29')));
  assert.throws(() => bufferedRate(sample.replace('USD', 'EUR'), Date.parse('2026-12-22')));
  assert.throws(() => boundedText('ğ'.repeat(6000), 11000));
  for (const n of [0, NaN, undefined, -1, 11501]) assert.throws(() => counted(n, 11500));
});
test('score thresholds are applied server-side with fixed per-axis caps', () => {
  for (const [n, required] of [
    [49, 0],
    [50, 0],
    [69, 0],
    [70, 1],
    [84, 1],
    [85, 2],
    [100, 2],
  ]) {
    let left = n;
    const points = [30, 25, 20, 15, 10].map((max) => {
      const v = Math.min(left, max);
      left -= v;
      return v;
    });
    assert.deepEqual(classify(points), { score: n, required });
  }
  assert.equal(classify([31, 20, 10, 13, 8]), null);
  assert.equal(classify(['30', 20, 10, 13, 8]), null);
});
test('filter stale, repeated and already reviewed sources across tracking links', () => {
  const row = {
    title: 'Brand is launching a major new retail channel',
    published_date: new Date().toISOString(),
    url: 'https://brand.example/news',
  };
  assert.equal(canonical(row.url + '?utm_source=x#top'), row.url);
  assert.equal(selectSources([row, { ...row, url: row.url + '?fbclid=1' }], new Set()).length, 1);
  assert.equal(selectSources([row], new Set([row.url])).length, 0);
  assert.equal(selectSources([{ ...row, published_date: '2000-01-01' }], new Set()).length, 0);
});
test('manual pipeline is only read for names, including after the first 250', async () => {
  const db = async (path, options) => {
    assert.equal(options, undefined);
    if (!path.startsWith('leads?')) return [];
    assert.match(path, /^leads\?select=company&order=id.asc&limit=250&offset=/);
    return path.endsWith('offset=0') ? Array(250).fill({ company: 'Old' }) : [{ company: 'Later' }];
  };
  assert.ok((await memory(db, 'TR')).known.has('later'));
  const history = outcomes(
    [{ country: 'TR', review_status: 'rejected', review_reason: 'mail a@b.com' }],
    [],
    [],
    'TR',
  );
  assert.equal(history.stats.Ret, 1);
  assert.ok(!JSON.stringify(history).includes('@'));
});
for (const country of ['TR', 'UK', 'US'])
  test(country + ' complete run uses only fixture data, staged approval and watchlist', async () => {
    const { result, view } = await simulate(country);
    assert.equal(result.completed, true);
    assert.equal(result.kurus, 907);
    assert.equal(result.total_added, 2);
    assert.equal(result.watch.length, 1);
    assert.equal(result.watch[0].score, 57);
    assert.deepEqual(
      view.leads.map((x) => x.contacts.length),
      [2, 1],
    );
    assert.ok(view.leads.every((l) => l.country === country && l.review_status === 'pending'));
    assert.equal(view.research.length, 2);
    assert.equal(view.evidence.length, 4);
  });
test('no missing proof, invented fact, competitor or unsupported origin can become a card', async () => {
  for (const changes of [
    { fact: 'Unrelated new campaign' },
    { country: 'TR' },
    { geography: 'Sold in the USA' },
    { scale: 'An unknown capacity' },
    { match: false },
    { points: [45, 22, 17, 11, 9] },
  ]) {
    const { result } = await simulate('US', (io) => {
      const base = io.judge;
      io.judge = async () => (await base()).map((v) => ({ ...v, ...changes }));
      io.contacts = () => assert.fail('No contact lookup');
    });
    assert.equal(result.total_added, 0);
  }
});
test('watch strong leads with too few contacts instead of weakening criteria', async () => {
  const { result } = await simulate('UK', (io) => {
    io.contacts = async () => [];
  });
  assert.equal(result.total_added, 0);
  assert.equal(result.watch.length, 3);
});
test('independent free events for every target skip all optional providers', async () => {
  const { result } = await simulate('TR', (io) => {
    io.feeds = () => ['LumaVale','TeraSlate','NoraBrook'].map(company=>Promise.resolve([
      {title:company+' seeks a digital agency in Istanbul for a campaign',url:'https://one.example/'+company},
      {title:company+' opens a new store in Istanbul this week',url:'https://two.example/'+company}
    ].map(row=>({...row,content:row.title,published_date:new Date().toISOString(),source_type:'rss'}))));
    io.judge = async ()=>[0,1,2].map(index=>({index,country:'TR',match:false,risk:'Weak need'}));
  });
  assert.deepEqual(result.reserved, { gemini: 123, claude: 420 });
  assert.equal(result.matched,3);
  assert.equal(result.kurus, 543);
});
test('only the winner of a database compare-and-set can dispatch and failed calls remain reserved', async () => {
  const run = {
    id: 'run',
    user_id: 'u',
    started_at: new Date().toISOString(),
    status: 'running',
    strategy: { phase: 1, version, target_country: 'TR' },
    usage: { rate: 70, reserved: {} },
  };
  let locked = false,
    sent = 0,
    booked = 0,
    failed = false;
  const db = async (path, opts) => {
    if (!opts) return [];
    assert.match(path, /^travis_runs\?id=eq.run&status=eq.running&user_id=eq.u/);
    if (path.includes('lock=is.null')) {
      assert.match(path, /phase=eq.1/);
      if (locked) return [];
      locked = true;
    } else {
      assert.match(path, /lock=eq./);
      booked = opts.body.usage.kurus;
      failed = opts.body.status === 'failed';
    }
    return [{}];
  };
  const io = {
    screen: async () => {
      assert.equal(booked, 123);
      sent++;
      throw Error('timeout');
    },
  };
  const results = await Promise.allSettled([advance(db, run, io), advance(db, run, io)]);
  assert.deepEqual(results.map((r) => r.reason.status).sort(), [409, 502]);
  assert.equal(sent, 1);
  assert.equal(booked, 123);
  assert.ok(failed);
});
test('unknown version and a lost reservation cannot start provider calls', async () => {
  let sent = 0,
    claims = 0;
  const io = { screen: () => sent++ };
  const db = async (_path, opts) => (opts && claims++ === 0 ? [{}] : []);
  for (const v of [undefined, version])
    await assert.rejects(
      advance(
        db,
        {
          status: 'running',
          started_at: new Date().toISOString(),
          strategy: { phase: 1, version: v },
          usage: { rate: 70 },
        },
        io,
      ),
    );
  assert.equal(sent, 0);
});
test('Apollo only accepts verified, senior, company-owned personal addresses', () => {
  const p = { name: 'Ada Demo', email: 'ada@brand.com', title: 'CMO', email_status: 'verified' };
  assert.ok(contact(p, 'brand.com'));
  for (const patch of [
    { title: 'Intern' },
    { email: 'info@brand.com' },
    { email: 'ada@else.com' },
    { email_status: 'guessed' },
  ])
    assert.equal(contact({ ...p, ...patch }, 'brand.com'), null);
});
test('provider adapters fail closed on count errors and use the actor spending limit', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push([url, JSON.parse(init.body)]);
    return Response.json(url.includes('apify.com') ? [] : { totalTokens: 100000, input_tokens: 100000 });
  });
  await assert.rejects(screen('x'));
  await assert.rejects(judge('y'));
  await linkedin(['growth UK']);
  assert.equal(calls.length, 3);
  assert.match(calls[2][0], /maxTotalChargeUsd=0.02/);
});
test('Apollo standard lookups stop at eight attempts and never enable waterfall or phone', async (t) => {
  const usage = { matches: 7 };
  let matches = 0;
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url.endsWith('contacts/search')) return Response.json({ contacts: [] });
    if (url.endsWith('api_search'))
      return Response.json({
        people: [
          { id: 1, title: 'CMO' },
          { id: 2, title: 'CEO' },
        ],
      });
    assert.ok(url.endsWith('/people/match'));
    matches++;
    const body = JSON.parse(init.body);
    assert.equal(body.run_waterfall_email, false);
    assert.equal(body.reveal_phone_number, false);
    return Response.json({ person: null });
  });
  for (let i = 0; i < 3; i++) await contacts({ domain: 'brand.com', required: 2 }, usage);
  assert.equal(matches, 1);
});
test('preview contains no live CRM connection and rejects real run requests', async () => {
  const res = {
    status(n) {
      this.code = n;
      return this;
    },
    setHeader() {},
    send(s) {
      this.html = s;
    },
    json() {},
  };
  await preview({ method: 'GET' }, res);
  assert.equal(res.code, 200);
  assert.doesNotMatch(res.html, /supabase\.co|cdn\.jsdelivr|eyJhbGci/);
  await preview({ method: 'POST' }, res);
  assert.equal(res.code, 405);
});
test('a failed exchange-rate lookup or an unaffordable review cannot trigger a charge', async () => {
  for (const rate of [0, 200]) {
    const calls = [];
    await assert.rejects(
      simulate('TR', (io) => {
        io.rate = async () => rate;
        for (const k of ['search', 'linkedin', 'screen', 'judge', 'contacts'])
          io[k] = async () => {
            calls.push(k);
            return [];
          };
      }),
    );
    assert.deepEqual(calls, []);
  }
});
test('do not use a foreign employer, unrelated executive or another person’s email', () => {
  const p = { name: 'Ada Demo', title: 'CMO', email: 'ada.demo@brand.com', email_status: 'verified' };
  assert.ok(contact(p, 'brand.com', 'US'));
  for (const patch of [
    { organization: { primary_domain: 'other.com' } },
    { title: 'Director of Human Resources' },
    { email: 'other.person@brand.com' },
  ])
    assert.equal(contact({ ...p, ...patch }, 'brand.com', 'US'), null);
});
test('wire requests use the same text as preflight and cannot start unmetered tools', async (t) => {
  const bodies = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    bodies.push(JSON.parse(init.body));
    if (url.endsWith('countTokens')) return Response.json({ totalTokens: 110 });
    if (url.endsWith('count_tokens')) return Response.json({ input_tokens: 120 });
    if (url.endsWith('generateContent'))
      return Response.json({
        candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"picks":[]}' }] } }],
      });
    return Response.json({ stop_reason: 'end_turn', content: [{ type: 'text', text: '{"verdicts":[]}' }] });
  });
  assert.deepEqual(await screen('test screen'), []);
  assert.deepEqual(await judge('test review'), []);
  assert.deepEqual(bodies[0].contents, bodies[1].contents);
  assert.deepEqual(bodies[2].messages, bodies[3].messages);
  assert.equal(bodies[1].generationConfig.maxOutputTokens, 2200);
  assert.equal(bodies[3].max_tokens, 3600);
  assert.ok(bodies.every((b) => !b.tools));
});

test('the Vercel CommonJS entry loads ESM modules dynamically and serves an isolated run',async t=>{
  const { readFile }=await import('node:fs/promises');
  const source=await readFile(new URL('../api/travis-run.js',import.meta.url),'utf8');
  assert.doesNotMatch(source,/^import .* from .*\.mjs/m);
  const previous=process.env.VERCEL_ENV;
  t.after(()=>{ if (previous===undefined) delete process.env.VERCEL_ENV; else process.env.VERCEL_ENV=previous; });
  process.env.VERCEL_ENV='preview';
  t.mock.method(globalThis,'fetch',()=>assert.fail('No preview network'));
  const {default:handler}=await import('../api/travis-run.js');
  const res={setHeader(){},status(n){this.code=n;return this},json(data){this.result=data.result}};
  await handler({method:'GET',query:{sample:'US'}},res);
  assert.equal(res.code,200);
  assert.equal(res.result.discovery.signalFirst,true);
  assert.equal(res.result.discovery.market,3);
  assert.equal(res.result.discovery.sent,2);
  assert.equal(res.result.total_added,3);
  assert.equal(res.result.manual_added,2);
  assert.deepEqual(res.result.watch.map(w=>w.company),['NoraBrook']);
  assert.equal(res.result.matches,1);
  assert.equal(res.result.kurus,907);
});
