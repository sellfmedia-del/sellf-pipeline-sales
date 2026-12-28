import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const source = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const script = source.match(/<script>([\s\S]*?)<\/script>/)[1];

function fixture() {
  const els = new Map();
  const element = id => {
    if (!els.has(id)) els.set(id, {
      value: '', hidden: true, disabled: false, dataset: {}, children: [], textContent: '',
      addEventListener() {}, appendChild(child) { this.children.push(child); }, focus() {},
      set innerHTML(value) { this.html = value; this.children = []; }, get innerHTML() { return this.html; },
    });
    return els.get(id);
  };
  const context = vm.createContext({
    window: { supabase: { createClient: () => ({ auth: { getSession: () => ({ then() {} }) } }) } },
    document: { getElementById: element, createElement: () => ({ dataset: {}, addEventListener() {}, children: [], appendChild(child) { this.children.push(child); } }) },
    console,
  });
  vm.runInContext(script, context);
  const run = code => vm.runInContext(code, context);
  run(`db = {
    spaces: { tr: {id:'tr',name:'Türkiye'}, uk: {id:'uk',name:'UK'} },
    columns: { tr: [{id:'a',title:'Teklif Aşamasında'},{id:'b',title:'Yeni Lead'}], uk: [{id:'c',title:'Yeni Lead'}] },
    leads: {
      tr: [
        {id:'1',colId:'a',name:'İpek Işık',company:'Çınar Gıda',notes:'Yıllık bütçe görüşüldü',value:'100000',contacts:[{name:'Özge',role:'Pazarlama Direktörü',email:'ozge@example.com'}],timeline:[{type:'Toplantı',note:'Numune lansmanı',date:'28 Aralık'}]},
        {id:'2',colId:'b',name:'Ali',company:'Başka Marka',notes:'',contacts:[],timeline:[]}
      ],
      uk: [{id:'3',colId:'c',name:'İpek Işık',company:'Çınar UK',notes:'Yalnızca UK notu'}]
    }
  }; activeSpaceId='tr'; renderBoard();`);
  return { run, element };
}

test('search matches Turkish case/diacritics, contact fields, notes, timeline and status', () => {
  const {run} = fixture();
  for (const query of ['IPEK ISIK', 'cinar gida', 'yillik butce', 'pazarlama direktoru', 'ozge@example.com', 'numune lansmani', 'teklif asamasinda', '100000', '  Cinar   Ozge  ']) {
    assert.equal(run(`matchesSpaceSearch(getLeads()[0],getCols()[0].title,searchTokens(${JSON.stringify(query)}))`), true, query);
  }
  for (const query of ['cinar olmayan', '.*', '<script>', 'yalnizca UK notu']) {
    assert.equal(run(`matchesSpaceSearch(getLeads()[0],getCols()[0].title,searchTokens(${JSON.stringify(query)}))`), false, query);
  }
  assert.equal(run(`matchesSpaceSearch(getLeads()[0],getCols()[0].title,searchTokens('  '))`), true);
});

test('board search is display-only: counts, empty state, clear, and resetting on space switch', () => {
  const {run,element} = fixture();
  const before = run('JSON.stringify(db)');
  const search = element('space-search');
  assert.equal(search.disabled,false);
  assert.equal(element('topbar-badge').textContent,'2 lead');
  search.value='cinar';
  run('renderBoard()');
  assert.equal(element('topbar-badge').textContent,'1 / 2 lead');
  assert.equal(element('space-search-empty').hidden,true);
  assert.equal(element('space-search-clear').hidden,false);
  search.value='yalnizca UK notu';
  run('renderBoard()');
  assert.equal(element('topbar-badge').textContent,'0 / 2 lead');
  assert.equal(element('space-search-empty').hidden,false);
  assert.equal(run('JSON.stringify(db)'),before);
  run('activeSpaceId="uk"; renderBoard()');
  assert.equal(search.value,'');
  assert.equal(element('topbar-badge').textContent,'1 lead');
  search.value='yalnizca UK notu';
  run('renderBoard()');
  assert.equal(element('topbar-badge').textContent,'1 / 1 lead');
  run('clearSpaceSearch()');
  assert.equal(search.value,'');
  assert.equal(element('topbar-badge').textContent,'1 lead');
  run('resetSpaceSearch()');
  assert.equal(search.disabled,true);
  assert.equal(run('JSON.stringify(db)'),before);
});
