// These observations are research questions, never intent evidence. The model
// chooses a follow-up from an allowlist. No generated claim is saved as proof.
import {canonical, fresh, trim} from './quality.mjs';

const questions={
  indexing:'Bu sayfaların arama sonuçlarından çıkarılması bilinçli bir tercih mi?',
  traffic:'Etkilenen sayfalara organik trafik geliyor mu?',
  language:'Hedef pazar ile açılış sayfasının dili uyumlu mu?',
  checkout:'Aynı engel gerçek müşteri yolculuğunda da görülüyor mu?',
  landing:'Aktif reklam veya kampanya bu sayfaya trafik gönderiyor mu?',
  acquisition:'Reklamın teklifi ile karşılama sayfasındaki teklif aynı mı?',
  retention:'İlk sipariş kampanyasının tekrar satın almaya katkısı ölçülüyor mu?',
  brief:'Talebin kapsamı ve teklif son tarihi marka tarafından doğrulanabiliyor mu?'
};
const seo=/SEO|Kanonik/;
export function investigation(target,audit) {
  if (!audit?.pages || !fresh(audit.observedAt)) return;
  const issue=audit.issues[0], campaign=audit.campaign;
  const ad=target.origin?.ad;
  const current=ad && ad.domain===target.domain && ad.company===target.company && fresh(ad.date);
  let service,choices,proof;
  if (issue) {
    proof=issue.proof.at(-1);
    if (seo.test(issue.kind)) {
      service='SEO'; choices=['indexing','traffic'];
    } else if (issue.kind==='Yerelleştirme') {
      service='Yerelleştirme'; choices=['language'];
    } else {
      service='Dönüşüm optimizasyonu'; choices=['checkout','landing'];
    }
  } else if (campaign?.kind==='Ajans arayışı') {
    service='Ajans arayışı'; proof=campaign; choices=['brief'];
  } else if (current && campaign?.kind==='Müşteri kazanımı') {
    service='Reklam ve CRM'; proof=campaign; choices=['acquisition','retention'];
  } else return;
  if(!canonical(proof?.url) || !proof.fact) return;
  const host=new URL(proof.url).hostname;
  if (host!==target.domain && !host.endsWith('.'+target.domain)) return;
  return {company:target.company,service,url:proof.url,fact:trim(proof.fact,165),choices,
    observed:audit.observedAt.slice(0,10),strong:!!issue?.strong,
    channel:current?ad.platform:undefined};
}

export function appendChecks(packed, probes, start) {
  if (!probes.length) return packed;
  const split=packed.prompt.lastIndexOf('\n');
  const lead=packed.prompt.slice(0,split)+' For investigate entries only, assess whether the observation warrants follow-up. Return in verdicts only {index,check} selecting one listed check or "skip". Never score or infer purchase intent for these.\n';
  const selected=[...packed.selected];
  for (const [i,p] of probes.entries()) {
    if (selected.length>=6) break;
    const next={index:start+i,company:p.company,investigate:p.service,observed:p.observed,
      evidence:p.fact,channel:p.channel,checks:Object.fromEntries(p.choices.map(k=>[k,questions[k]]))};
    if (Buffer.byteLength(lead+JSON.stringify([...selected,next]))<=11000) selected.push(next);
  }
  return selected.length===packed.selected.length ? packed : {selected,prompt:lead+JSON.stringify(selected)};
}

export function checkResults(probes, start, selected, verdicts) {
  return probes.map(({choices,strong,...p},i)=>{
    const sent=selected.some(v=>v.index===start+i && v.investigate);
    const check=sent && verdicts.find(v=>v?.index===start+i)?.check;
    const reviewed=choices.includes(check);
    return {...p,reviewed,question:reviewed?questions[check]:null,
      status:reviewed?'Kontrol önerisi':check==='skip'?'Ek kontrol önerilmedi':sent?'Karar doğrulanamadı':'Yalnızca gözlem'};
  });
}

// Keep each call under the provider's 200-character bound. The best unresolved
// gap should get a service-specific search, even when six brands are available.
export function serviceQueries(country,ranked,audits) {
  const tr=country==='TR',market=tr?'Türkiye':country==='UK'?'United Kingdom':'United States';
  const service=t=>audits.get(t.domain)?.issues.some(i=>seo.test(i.kind))?'SEO':
    t.origin?.ad?'performance marketing':audits.get(t.domain)?.campaign?'CRM':'ecommerce';
  const primary=service(ranked[0]);
  const term=tr?({'performance marketing':'performans pazarlama',ecommerce:'e-ticaret'}[primary]||primary):primary;
  const detailed=[tr?'yeni mağaza OR lansman OR yatırım OR pazarlama':'launch OR expansion OR CMO OR marketing',
    term+(tr?' ajans OR iş ilanı OR CRM':' agency OR hiring OR CRM')];
  // If a whole name would be dropped, use a shorter topic on each of
  // the same two requests. Never split a brand or omit the target market.
  const compact=[tr?'lansman OR yatırım OR atama':'launch OR expansion OR CMO',
    term+(tr?' ajans OR ilan':' agency OR hiring')];
  function pack(tails) {
    const groups=[[],[]];
    for(const [i,t] of ranked.entries()){
      const name='"'+t.company.replace(/["\\]/g,' ')+'"';
      const preferred=i%2===0?1:0;
      for(const j of [preferred,1-preferred]){
        const next=[...groups[j],name];
        if(next.join(' OR ').length+market.length+tails[j].length+4>200)continue;
        groups[j]=next;break;
      }
    }
    return {count:groups[0].length+groups[1].length,
      pair:groups.map((g,j)=>'('+(g.length?g:[groups[1][0]]).join(' OR ')+') '+market+' '+tails[j])};
  }
  const original=pack(detailed);
  if (original.count===ranked.length) return original.pair;
  const shorter=pack(compact);
  return shorter.count>original.count?shorter.pair:original.pair;
}
