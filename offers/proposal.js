(function(){'use strict';
const template="<div class=\"so-shell\">\n<header class=\"so-header\"><div class=\"so-brands\"><div class=\"so-own\"><img src=\"data:image/png;base64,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\" alt=\"Sellf logosu\"></div><span class=\"so-cross\" aria-hidden=\"true\">×</span><div class=\"so-client\" aria-label=\"Müşteri logosunun yerleşim alanı\">Marka logosu</div></div><div class=\"so-docmeta\"><strong>Marka özel teklifi</strong><br><span class=\"so-date\"></span></div></header>\n<div class=\"so-hero\"><div><p class=\"so-kicker\">BÜYÜME, MÜHENDİSLİK İŞİDİR.</p><h1>Net hedefler.<br><span>Birlikte büyüme.</span></h1><p class=\"so-sub\">Örnek Marka için strateji, uygulama ve ölçümü bir araya getiren işbirliği teklifimiz.</p></div><div class=\"so-motif\" aria-hidden=\"true\"><span class=\"so-orbit\"></span><span class=\"so-orbit\"></span><span class=\"so-orbit\"></span><span class=\"so-motif-label\">STRATEJİ · OPERASYON · VERİMLİLİK</span></div></div>\n<div class=\"so-bhs\"><button class=\"so-bhs-bar cursor-interaction\" type=\"button\" aria-expanded=\"true\" aria-controls=\"so-analysis\"><span class=\"so-bhs-left\"><span class=\"so-bhs-icon\"><i data-lucide=\"scan-line\" aria-hidden=\"true\"></i></span><span><span class=\"so-bhs-label\">Ön BHS · Öncelik haritası</span><span class=\"so-bhs-priorities\"><span class=\"so-priority-count urgent\" id=\"so-count-urgent\">Acil · 1</span><span class=\"so-priority-count important\" id=\"so-count-important\">Önemli · 2</span><span class=\"so-priority-count\" id=\"so-count-low\">Düşük öncelikli · 1</span></span></span></span><span class=\"so-link\">Daralt −</span></button><div class=\"so-bhs-detail\" id=\"so-analysis\"><div class=\"so-dims\" role=\"group\" aria-label=\"BHS boyutu\"><button class=\"cursor-interaction\" type=\"button\" aria-pressed=\"true\" data-dim=\"financial\">Finansal</button><button class=\"cursor-interaction\" type=\"button\" aria-pressed=\"false\" data-dim=\"operations\">Operasyon</button><button class=\"cursor-interaction\" type=\"button\" aria-pressed=\"false\" data-dim=\"funnel\">Funnel</button><button class=\"cursor-interaction\" type=\"button\" aria-pressed=\"false\" data-dim=\"digital\">Dijital</button><button class=\"cursor-interaction\" type=\"button\" aria-pressed=\"false\" data-dim=\"perception\">Algı</button><button class=\"cursor-interaction\" type=\"button\" aria-pressed=\"false\" data-dim=\"competition\">Rekabet</button></div><div aria-live=\"polite\"><div class=\"so-dim-flow\" id=\"so-flow\" aria-label=\"Finansal değerlendirme ilişkisi\"></div><p class=\"so-takeaway\" id=\"so-takeaway\"></p></div><div class=\"so-action-board\" aria-label=\"Önerilen eylemler\"><div class=\"so-action-lane urgent\"><div class=\"so-lane-head\"><span>Acil</span><span>Önce doğrula</span></div><ul id=\"so-actions-urgent\"></ul></div><div class=\"so-action-lane important\"><div class=\"so-lane-head\"><span>Önemli</span><span>İlk çalışma odağı</span></div><ul id=\"so-actions-important\"></ul></div><div class=\"so-action-lane\"><div class=\"so-lane-head\"><span>Düşük öncelikli</span><span>Sonraki aşama</span></div><ul id=\"so-actions-low\"></ul></div></div><div class=\"so-chart-foot\"><span>Puan: Yeterli veri yok</span><span>İç verilerle derinleştirilecek</span></div></div></div>\n<div class=\"so-heading\"><h2>İşbirliği alternatifleri</h2><span>Bir model seçin, kapsamını inceleyin.</span></div>\n<div class=\"so-options\" role=\"group\" aria-label=\"Teklif alternatifleri\">\n<button class=\"so-option cursor-interaction\" type=\"button\" data-plan=\"growth\" aria-pressed=\"true\"><span class=\"so-option-meta\"><span>01 / ENTEGRE</span><span class=\"so-recommended\">Önerilen</span></span><span class=\"so-option-title\">Growth + Operasyon</span><span class=\"so-option-price\">166.000 <small>TL / ay</small></span></button>\n<button class=\"so-option cursor-interaction\" type=\"button\" data-plan=\"operations\" aria-pressed=\"false\"><span class=\"so-option-meta\"><span>02 / UYGULAMA</span></span><span class=\"so-option-title\">Operasyon Paketi</span><span class=\"so-option-price\">106.000 <small>TL / ay</small></span></button>\n\n</div>\n\n<div class=\"so-scope\"><div class=\"so-scope-top\"><div><h3 class=\"so-scope-title\" id=\"so-scope-title\">Strateji ve uygulama, aynı yapıda.</h3><p class=\"so-scope-note\" id=\"so-scope-note\">Growth ekibi ve operasyonların birlikte yönetimi.</p></div><span class=\"so-selected\">SEÇİLİ KAPSAM</span></div><div class=\"so-services\" id=\"so-service-list\"></div></div>\n<p class=\"so-feenote\" id=\"so-fee-note\">Toplam aylık hizmet bedelidir. KDV, reklam harcaması ve üçüncü taraf bedelleri dahil değildir.</p>\n<div class=\"so-process\"><div class=\"so-heading\"><h2>Başlangıç planı</h2><span id=\"so-process-model\">Growth + Operasyon</span></div><div class=\"so-track\" id=\"so-track\"></div></div>\n<div class=\"so-end\"><div><strong id=\"so-choice-label\">Growth + Operasyon ile ilerleyelim.</strong><p>Kapsam ve başlangıç planını sözleşmeye taşıyalım.</p></div><button class=\"so-cta cursor-interaction\" type=\"button\" id=\"so-request-open\" aria-expanded=\"false\" aria-controls=\"so-request-form\">Sözleşme talep et <span aria-hidden=\"true\">↗</span></button></div>\n<form class=\"so-request\" id=\"so-request-form\" data-notification-recipients=\"yigit@sellfmedia.com,businessdevelopment@sellfmedia.com\" hidden><h3>Sözleşme talebi</h3><p id=\"so-request-model\">Growth + Operasyon · 166.000 TL / ay</p><div class=\"so-fields\"><label>Yetkili adı<input name=\"name\" required maxlength=\"160\" type=\"text\" autocomplete=\"name\" placeholder=\"Ad Soyad\"></label><label>İş e-postası<input name=\"email\" required maxlength=\"254\" type=\"email\" autocomplete=\"email\" placeholder=\"isim@marka.com\"></label></div><button type=\"submit\" class=\"so-cta\">E-postayı aç ↗</button><small role=\"status\" class=\"so-request-status\"></small></form>\n<footer><span>Örnek Marka için özel olarak hazırlanmıştır.</span><span>Konuk Reklam, Pazarlama ve Ticaret Ltd.</span></footer>\n</div>\n";

 const names={financial:'Finansal',operations:'Operasyon',funnel:'Funnel',digital:'Dijital',perception:'Algı',competition:'Rekabet'};
 const money=n=>new Intl.NumberFormat('tr-TR',{maximumFractionDigits:2}).format(n);
 function quoteAmount(data,alternative){
  if(!data.quote)return alternative.monthlyAmount;
  const quoted=data.quote.alternatives?.find(a=>a.id===alternative.id);
  if(data.quote.currency!=='USD'||data.quote.status!=='ready'||!quoted||!Number.isFinite(quoted.monthlyAmount)||quoted.monthlyAmount<0)throw Error('Dolar teklifi için doğrulanmış kur ve tutar gerekli.');
  return quoted.monthlyAmount;
 }
 const currencyLabel=data=>data.quote?.currency==='USD'?'USD':data.language==='en'?'TRY':'TL';
 function monthlyAmount(data,row){
  if(!data.quote)return row.monthlyAmount;
  const quoted=data.quote.monthlyPlan?.months?.find(m=>m.month===row.month);
  if(data.quote.status!=='ready'||!quoted||!Number.isFinite(quoted.monthlyAmount))throw Error('Aylık dolar fiyatları doğrulanamadı.');
  return quoted.monthlyAmount;
 }
 const monthLabel=(month,english)=>english?'Month '+month:month+'. ay';

 const contractRecipients=Object.freeze(['yigit@sellfmedia.com','businessdevelopment@sellfmedia.com']);
 const englishText={"Sellf logosu":"Sellf logo","Müşteri logosunun yerleşim alanı":"Client logo","Marka logosu":"Brand logo","Marka özel teklifi":"A proposal for your brand","BÜYÜME, MÜHENDİSLİK İŞİDİR.":"GROWTH IS ENGINEERING.","STRATEJİ · OPERASYON · VERİMLİLİK":"STRATEGY · OPERATIONS · EFFICIENCY","Ön BHS · Öncelik haritası":"Preliminary BHS · Priority map","BHS boyutu":"BHS dimension","Finansal değerlendirme ilişkisi":"Financial assessment","Önerilen eylemler":"Recommended actions","Acil":"Urgent","Önemli":"Important","Düşük öncelikli":"Lower priority","Önce doğrula":"Validate first","İlk çalışma odağı":"Initial focus","Sonraki aşama":"Next phase","Puan: Yeterli veri yok":"Score: Insufficient data","İç verilerle derinleştirilecek":"To be refined with internal data","İşbirliği alternatifleri":"Partnership options","Bir model seçin, kapsamını inceleyin.":"Choose an option and explore its scope.","Teklif alternatifleri":"Proposal options","01 / ENTEGRE":"01 / INTEGRATED","02 / UYGULAMA":"02 / EXECUTION","Önerilen":"Recommended","Growth + Operasyon":"Growth + Operations","Operasyon Paketi":"Operations Package","TL / ay":"TRY / month","Strateji ve uygulama, aynı yapıda.":"Strategy and execution, together.","Growth ekibi ve operasyonların birlikte yönetimi.":"Growth consulting and operations, managed together.","SEÇİLİ KAPSAM":"SELECTED SCOPE","Toplam aylık hizmet bedelidir. KDV, reklam harcaması ve üçüncü taraf bedelleri dahil değildir.":"Total monthly service fee. VAT, advertising spend and third-party fees are excluded.","Başlangıç planı":"Getting started","Growth + Operasyon ile ilerleyelim.":"Let’s proceed with Growth + Operations.","Kapsam ve başlangıç planını sözleşmeye taşıyalım.":"Let’s take the agreed scope and starting plan into a contract.","Sözleşme talep et":"Request a contract","Sözleşme talebi":"Contract request","Yetkili adı":"Contact name","Ad Soyad":"Full name","İş e-postası":"Work email","isim@marka.com":"name@brand.com","E-postayı aç ↗":"Open email ↗","Finansal":"Financial","Operasyon":"Operations","Dijital":"Digital","Algı":"Perception","Rekabet":"Competition","Daralt −":"Collapse −","Analizi aç ↗":"Expand analysis ↗","Doğrulanacak: ":"To be verified: ","Çıkarım: ":"Inference: ","İş etkisi ve dayanak":"Business impact and evidence","Bu öncelikte doğrulanmış bulgu yok.":"No verified findings at this priority.","Ön BHS: ":"Preliminary BHS: ","Yeterli veri yok":"Insufficient data"," kaynak · ":" sources · "," rakip · Dışsal ön analiz":" competitors · Preliminary external assessment","Bu boyutta yeterli veri yok.":"Insufficient data for this dimension.","Veri eksik":"Insufficient data","Kaynaklı değerlendirme":"Source-based assessment","İç veriyle doğrula":"Validate with internal data","Aylık web trafiği":"Monthly website traffic","Sosyal kitle":"Social audience","Yorumlar":"Reviews","Reklam aktivitesi":"Advertising activity","İçerik olgunluğu":"Content maturity","Ciro / büyüme":"Revenue / growth","Farklılaştırıcı":"Differentiator","Tahmini Ön BHS":"Estimated preliminary BHS","Rakip karşılaştırmasını incele":"Explore the competitor comparison","Aynı dönem ve coğrafyada doğrulanamayan metrikler boş bırakılmıştır.":"Metrics that could not be verified for the same period and geography are left blank.","Metrik":"Metric","Veri bulunamadı":"Data unavailable","Seçili bulguların kaynakları":"Sources for selected findings","Growth danışmanlığı ve seçili operasyonların birlikte yönetimi.":"Growth consulting and selected operations, managed together.","Seçili hizmetler için uygulama, ölçüm ve takip.":"Execution, measurement and monitoring for the selected services.","Çalışma odağı: ":"Working focus: "," ile ilerleyelim.":" — let’s proceed."," / ay":" / month","Teklif kuru: 1 USD = ":"Proposal exchange rate: 1 USD = "," TL · TCMB dolar satış kuru, ":" TRY · CBRT USD selling rate, ",". Bu teklifin USD tutarları sabittir.":". USD amounts in this proposal are fixed.",": ayrıca fiyatlandırılacak; bu toplama dahil değildir.":": priced separately; excluded from this total.",": sonraki aşamaya ayrıldı.":": deferred to a later phase.","Kapsam sınırları":"Scope exclusions","E-posta taslağı müşteri bağlantısı oluşturulduktan sonra açılabilir.":"The email draft is available after the customer link is published.","E-posta taslağını yeniden aç":"Reopen email draft","Gönderimi e-posta uygulamanızdaki taslaktan tamamlayın.":"Complete sending from the draft in your email application.","E-posta taslağı hazırlanamadı.":"The email draft could not be prepared.","Sözleşme talebi · ":"Contract request · ","Marka: ":"Brand: ","Teklif: ":"Proposal: ","Alternatif: ":"Option: ","Aylık hizmet bedeli: ":"Monthly service fee: ","Teklif bağlantısı: ":"Proposal link: ","Yetkili: ":"Contact: ","E-posta: ":"Email: "," için özel olarak hazırlanmıştır.":" — prepared exclusively for your brand."," logosu":" logo","Geçerli yayınlanmış teklif bağlantısı gerekli.":"A valid published proposal link is required.","Geçerli işbirliği alternatifini seç.":"Choose a valid partnership option.","Yetkili adı ve geçerli iş e-postası gerekli.":"A contact name and valid work email are required."};
 // Resolve only the findings explicitly selected for this step. A shared page
 // can support several observations without proving the whole proposed action.
 function implementationEvidence(data,steps){
  const sourceById=new Map((data.bhs?.sources||[]).map(source=>[source.id,source]));
  const findingById=new Map((data.bhs?.findings||[]).filter(f=>f.kind==='observation'&&!f.verification).map(f=>[f.id,f]));
  const sources=[],byUrl=new Map();
  function reference(id){
   const source=sourceById.get(id);if(!source)return null;
   let url;try{url=new URL(source.url);}catch{return null;}
   if(!['https:','http:'].includes(url.protocol)||url.username||url.password)return null;
   const key=new URL(url.href);key.hash='';
   for(const name of [...key.searchParams.keys()])if(/^(?:utm_.+|gclid|fbclid|msclkid)$/i.test(name))key.searchParams.delete(name);
   key.searchParams.sort();
   if(!byUrl.has(key.href)){const row={number:sources.length+1,title:source.title||url.hostname,url:url.href};sources.push(row);byUrl.set(key.href,row);}
   return byUrl.get(key.href).number;
  }
  const rows=steps.map(step=>{
   const allowed=new Set(step.sourceIds||[]),findings=[];
   const explicit=Object.prototype.hasOwnProperty.call(step,'findingIds');
   if(explicit){
    for(const id of new Set(Array.isArray(step.findingIds)?step.findingIds:[])){
     const finding=findingById.get(id);if(!finding)continue;
     const references=[...new Set((finding.sourceIds||[]).filter(id=>allowed.has(id)).map(reference).filter(Boolean))];
     if(references.length)findings.push({id,statement:finding.statement,references});
    }
   }
   const references=[...new Set(explicit?findings.flatMap(f=>f.references):[...allowed].map(reference).filter(Boolean))];
   return {findings,references,legacy:!explicit};
  });
  return {steps:rows,sources};
 }
 function projectQuote(data,plan,month){
  if(!data.quote)return plan;
  const q=month?data.quote.monthlyPlan?.months.find(row=>row.month===month)?.projectPlan:data.quote.projectPlan;
  if(data.quote.status!=='ready'||!q||q.items.length!==plan.items.length)throw Error('Dolar proje fiyatları doğrulanamadı.');
  return q;
 }
 function buildMailto(data,{offerUrl,offerId,alternativeId,name,email}){
  const english=data.language==='en',t=value=>english?(englishText[value]??value):value,money=n=>new Intl.NumberFormat(english?'en-GB':'tr-TR',{maximumFractionDigits:2}).format(n);
  const url=new URL(offerUrl),alternative=data.alternatives.find(a=>a.id===alternativeId);
  const tokenLink=url.pathname==='/offers/customer.html'&&/^#[A-Za-z0-9_-]{43}$/.test(url.hash),slugLink=!url.hash&&url.pathname.length<=121&&/^\/[a-z0-9]+(?:-[a-z0-9]+)*-teklifi(?:-v\d+-[a-f0-9]{8})?$/.test(url.pathname);
  if(url.protocol!=='https:'||url.username||url.password||url.search||!(tokenLink||slugLink))throw Error(t('Geçerli yayınlanmış teklif bağlantısı gerekli.'));
  if(data.pricingMode==='monthly'&&alternativeId!=='operations_bundle')throw Error(t('Geçerli işbirliği alternatifini seç.'));
  if(!alternative||alternative.available===false||!Number.isFinite(alternative.monthlyAmount))throw Error(t('Geçerli işbirliği alternatifini seç.'));
  if(typeof name!=='string'||!name.trim()||name.length>160||/[\r\n]/.test(name)||typeof email!=='string'||email.length>254||!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email))throw Error(t('Yetkili adı ve geçerli iş e-postası gerekli.'));
  const line=value=>String(value??'').replace(/[\r\n]/g,' ');
  const subject=t('Sözleşme talebi · ')+line(data.brand.name).slice(0,150);
  const feeLines=data.pricingMode==='monthly'?data.monthlyPlan.months.map(row=>monthLabel(row.month,english)+': '+money(monthlyAmount(data,row))+' '+currencyLabel(data)+' · '+row.services.map(s=>line(s.name)).join(', ')):[t('Aylık hizmet bedeli: ')+money(quoteAmount(data,alternative))+' '+currencyLabel(data)+t(' / ay')];
  const projectLines=(plan,month)=>{if(!plan)return [];const q=projectQuote(data,plan,month);return [(month?monthLabel(month,english)+' · ':'')+(english?'One-off projects: ':'Tek seferlik projeler: ')+money(q.oneTimeAmount)+' '+currencyLabel(data),...plan.items.map(p=>line(p.name)+(p.quantity>1?' × '+p.quantity:'')+': '+money(q.items.find(item=>(item.id||item.serviceId)===p.id).amount)+' '+currencyLabel(data))];};
  if(data.projectPlan)feeLines.push(...projectLines(data.projectPlan));
  for(const row of data.monthlyPlan?.months||[])feeLines.push(...projectLines(row.projectPlan,row.month));
  const body=[t('Marka: ')+line(data.brand.name),t('Teklif: ')+line(offerId)+' · v'+line(data.version),t('Alternatif: ')+(data.pricingMode==='monthly'?(english?'Monthly operations plan':'Ay bazlı operasyon planı'):line(alternative.name)),...feeLines,t('Teklif bağlantısı: ')+url.href,t('Yetkili: ')+name.trim(),t('E-posta: ')+email.trim()].join('\r\n');
  return 'mailto:'+contractRecipients.join(',')+'?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body);
 }
 function mount(container,data,{offerUrl,offerId}={}){
  const english=data.language==='en',t=value=>english?(englishText[value]??value):value,money=n=>new Intl.NumberFormat(english?'en-GB':'tr-TR',{maximumFractionDigits:2}).format(n);
  container.innerHTML='<div id="sellf-two-option-offer">'+template+'</div>';
  const root=container.firstElementChild,$=s=>root.querySelector(s),add=(tag,text,parent,cls)=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;parent.append(n);return n;};
  root.lang=english?'en':'tr';
  if(english){
   const walker=document.createTreeWalker(root,4);let node;while((node=walker.nextNode())){const text=node.textContent.trim();if(englishText[text])node.textContent=node.textContent.replace(text,englishText[text]);}
   root.querySelectorAll('[aria-label],[placeholder],[alt]').forEach(el=>{for(const attr of ['aria-label','placeholder','alt'])if(el.hasAttribute(attr))el.setAttribute(attr,t(el.getAttribute(attr)));});
  }
  $('.so-date').textContent=new Date(data.createdAt).toLocaleDateString(english?'en-GB':'tr-TR')+(data.version?' · v'+data.version:'');
  const own=$('.so-own img');own.alt=t('Sellf logosu');
  const client=$('.so-client');client.replaceChildren();client.style.background=data.logo.background;const img=document.createElement('img');img.alt=data.brand.name+t(' logosu');img.src=data.logo.image;client.append(img);
  const h=$('h1');h.replaceChildren();h.append(document.createTextNode(data.copy.headline),document.createElement('br'));add('span',data.copy.accent,h);
  $('.so-sub').textContent=data.copy.subtitle;
  if(data.bhs.summary){const summary=document.createElement('p');summary.className='so-bhs-brief so-feenote';summary.textContent=data.bhs.summary;$('#so-analysis').prepend(summary);}
  $('footer span').textContent=data.brand.name+t(' için özel olarak hazırlanmıştır.');
  $('.so-bhs-icon').textContent='◎';
  const findings=data.bhs.findings||[],priority={high:'urgent',medium:'important',low:'low'};
  for(const key of ['urgent','important','low']){
   const items=findings.filter(f=>priority[f.priority]===key),list=$('#so-actions-'+key);list.replaceChildren();
   items.forEach(f=>{const li=add('li',(f.verification==='unverified'?t('Doğrulanacak: '):f.kind==='inference'?t('Çıkarım: '):'')+f.statement,list);li.title=f.impact;if(f.impact){const detail=add('details','',li);add('summary',t('İş etkisi ve dayanak'),detail);add('p',f.impact,detail);add('small',(f.sourceIds||[]).join(' · '),detail);}});
   if(!items.length)add('li',t('Bu öncelikte doğrulanmış bulgu yok.'),list);
   $('#so-count-'+key).textContent=({urgent:t('Acil'),important:t('Önemli'),low:t('Düşük öncelikli')})[key]+' · '+items.length;
  }
  const advice=[];
  if(data.bhs.bhsSections){
   const grouped=add('section','',$('#so-analysis'),'so-benchmark');
   const byId=new Map(findings.map(f=>[f.id,f]));
   const quadrants={strength:['Güçlü yön','Strength'],weakness:['Zayıf yön','Weakness'],opportunity:['Fırsat','Opportunity'],threat:['Tehdit','Threat']};
   for(const section of data.bhs.bhsSections){
    add('h3',section.title,grouped);
    if(!section.complete)add('p',english?'This section has findings still to verify.':'Bu bölümde doğrulanacak bulgu eksiği var.',grouped);
    if(section.missingQuadrants?.length){
     const missing=section.missingQuadrants.map(q=>quadrants[q]?.[english?1:0]).filter(Boolean);
     if(missing.length)add('p',(english?'SWOT areas awaiting evidence · ':'Kanıt bekleyen SWOT kolları · ')+missing.join(', '),grouped);
    }
    const list=add('ol','',grouped);
    for(const id of section.findingIds){
     const f=byId.get(id);if(!f)continue;
     const row=add('li','',list);
     const label=quadrants[f.swotQuadrant]?.[english?1:0];
     add('strong',(label?label+' · ':'')+f.statement,row);
     add('p',f.impact,row);
     if(f.recommendation?.action)advice.push({finding:f,node:add('p','',row)});
     if(f.recommendation?.measurement)add('p',(english?'Success measure: ':'Başarı ölçümü: ')+f.recommendation.measurement,row);
     add('small',f.sourceIds.join(' · '),row);
    }
   }
   if(data.bhs.meetingQuestions?.length){
    add('h3',english?'Questions for the meeting':'Toplantıda doğrulanacak sorular',grouped);
    const questions=add('ul','',grouped);
    for(const question of data.bhs.meetingQuestions)add('li',question,questions);
   }
  }
  if(data.bhs.verifiedResearch?.buyerProcurement?.length){
   const block=add('section','',$('#so-analysis'),'so-benchmark');
   add('h3',english?'How buyers purchase':'Satın alma yapısı',block);
   for(const {segment,label,targetMarket,evidence,hypothesis} of data.bhs.verifiedResearch.buyerProcurement){
    add('h4',[segment,label,targetMarket].join(' · '),block);
    if(evidence)add('p',[english?'Source-backed observation':'Kaynaklı gözlem',evidence.segment,evidence.market,evidence.value,evidence.sourceIds.join(', ')].join(' · '),block);
    if(hypothesis)add('p',(english?'Pilot hypothesis':'Pilot hipotezi')+' · '+hypothesis,block);
   }
  }
  const foot=$('.so-chart-foot');foot.replaceChildren();
  add('span',t('Ön BHS: ')+(data.bhs.scoring?.total==null?t('Yeterli veri yok'):data.bhs.scoring.total+'/100'),foot);
  add('span',(data.bhs.sources||[]).length+t(' kaynak · ')+(data.bhs.competitors||[]).length+t(' rakip · Dışsal ön analiz'),foot);
  function dimension(id){
   const d=(data.bhs.dimensions||[]).find(x=>x.id===id),flow=$('#so-flow');flow.replaceChildren();
   root.querySelectorAll('[data-dim]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.dim===id)));
   if(!d){$('#so-takeaway').textContent=t('Bu boyutta yeterli veri yok.');return;}
   const labels=[t(names[id]),d.score==null?t('Veri eksik'):d.score+'/100',d.dataStatus==='full'?t('Kaynaklı değerlendirme'):t('İç veriyle doğrula')];
   labels.forEach((label,i)=>{if(i)add('span','→',flow);add('div',label,flow);});
   $('#so-takeaway').textContent=d.rationale;
   let highlights=$('#so-dimension-highlights');if(!highlights){highlights=document.createElement('ul');highlights.className='so-dimension-highlights';highlights.id='so-dimension-highlights';$('#so-takeaway').after(highlights);}highlights.replaceChildren();for(const item of (d.highlights||[]))add('li',(item.verification==='unverified'?t('Doğrulanacak: '):'')+item.text,highlights);
   if(d.score!=null){const bar=add('div','',flow,'so-score');bar.style.gridColumn='1 / -1';const fill=add('span','',bar);fill.style.width=Math.max(0,Math.min(100,d.score))+'%';}
  }
  root.querySelectorAll('[data-dim]').forEach(b=>b.addEventListener('click',()=>dimension(b.dataset.dim)));dimension('financial');
  $('.so-bhs-bar').addEventListener('click',function(){const p=$('#so-analysis');p.hidden=!p.hidden;this.setAttribute('aria-expanded',String(!p.hidden));this.querySelector('.so-link').textContent=p.hidden?t('Analizi aç ↗'):t('Daralt −');});
  const benchmarkNames={webTraffic:t('Aylık web trafiği'),domainAuthority:'Domain authority',socialAudience:t('Sosyal kitle'),reviews:t('Yorumlar'),adActivity:t('Reklam aktivitesi'),contentMaturity:t('İçerik olgunluğu'),revenueOrGrowth:t('Ciro / büyüme'),differentiator:t('Farklılaştırıcı'),preBhsScore:t('Tahmini Ön BHS')};
  if((data.bhs.benchmarks||[]).length){
   const details=add('details','',$('#so-analysis'),'so-benchmark');add('summary',t('Rakip karşılaştırmasını incele'),details);
   const scroll=add('div','',details,'so-benchmark-scroll'),table=add('table','',scroll);add('caption',t('Aynı dönem ve coğrafyada doğrulanamayan metrikler boş bırakılmıştır.'),table);
   const ids=[...new Set(data.bhs.benchmarks.flatMap(b=>b.entries.map(e=>e.entityId)))],peerNames=new Map((data.bhs.competitors||[]).map(p=>[p.id,p.name]));
   const head=add('tr','',add('thead','',table));add('th',t('Metrik'),head);ids.forEach(id=>add('th',peerNames.get(id)||data.brand.name,head));const body=add('tbody','',table);
   for(const row of data.bhs.benchmarks){const tr=add('tr','',body);add('th',t(benchmarkNames[row.metric]||row.metric),tr);for(const id of ids){const e=row.entries.find(e=>e.entityId===id);const td=add('td',e?.value==null?t('Veri bulunamadı'):(e.verification==='unverified'?t('Doğrulanacak: '):'')+[e.value,e.unit,e.period].filter(Boolean).join(' · '),tr);td.title=(e?.sourceIds||[]).join(' · ');}}
  }else{
   const peers=(data.bhs.competitors||[]).filter(p=>p.sourceIds?.length);
   if(peers.length){
    const details=add('details','',$('#so-analysis'),'so-benchmark');
    add('summary',english?'Verified competitors':'Doğrulanan rakipler',details);
    const list=add('ul','',details);
    for(const peer of peers)add('li',peer.name+' · '+peer.sourceIds.join(' · '),list);
   }
  }
  const full=add('details','',$('#so-analysis'));add('summary',t('Seçili bulguların kaynakları'),full);
  for(const source of data.bhs.sources||[]){const p=add('p',source.id+' · '+source.title+' · ',full,'so-detail-source');try{const u=new URL(source.url);if(['https:','http:'].includes(u.protocol)){const a=add('a',u.href,p);a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';}}catch{}}
  const monthly=data.pricingMode==='monthly',options=$('.so-options');options.replaceChildren();let selected;
  const form=$('#so-request-form'),status=$('.so-request-status');
  function select(id){
   if(monthly&&id!=='operations_bundle')return;
   const next=data.alternatives.find(a=>a.id===id);if(!next||next.available===false)return;selected=next;status.textContent='';form.querySelector('.so-mailto-reopen')?.remove();
   options.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.alternative===id)));
   $('#so-scope-title').textContent=selected.name;$('#so-scope-note').textContent=id==='growth_operations'?t('Growth danışmanlığı ve seçili operasyonların birlikte yönetimi.'):t('Seçili hizmetler için uygulama, ölçüm ve takip.');
   const list=$('#so-service-list');list.replaceChildren();
   selected.services.forEach((s,i)=>{const box=add('div','',list,'so-service'),b=add('button','✓ '+s.name+' +',box);b.type='button';b.setAttribute('aria-expanded','false');const p=add('p',s.description,box);p.hidden=true;p.id='so-service-'+i;b.setAttribute('aria-controls',p.id);b.addEventListener('click',()=>{p.hidden=!p.hidden;b.setAttribute('aria-expanded',String(!p.hidden));});});
   const track=$('#so-track');track.replaceChildren();
   const detailed=data.plans[id].steps.some(step=>step.roadmap);
   const outside=new Set(data.plans[id].optionalFindingIds||[]);
   for(const {finding,node} of advice){
    const label=outside.has(finding.id)?(english?'Optional BHS recommendation · Outside this scope and fee — ':'BHS önerisi · Bu paketin kapsamına ve ücretine dahil değildir — '):
     (english?'Recommended action: ':'Önerilen aksiyon: ');
    node.textContent=label+finding.recommendation.action;
   }
   const serviceNames=new Map(data.plans[id].steps.some(step=>step.roadmap?.category)?[...selected.services,...(data.projectPlan?.items||[]),
    ...(data.monthlyPlan?.months||[]).flatMap(m=>[...m.services,...(m.projectPlan?.items||[])])].map(s=>[s.id,s.name]):[]);
   track.classList.toggle('so-roadmap',detailed);
   if(detailed||$('.so-process h2').dataset.roadmap){
    const heading=$('.so-process h2');
    if(!heading.dataset.roadmap)heading.dataset.roadmap=heading.textContent;
    heading.textContent=detailed?(english?'Implementation roadmap':'Uygulama yol haritası'):heading.dataset.roadmap;
   }
   const planEvidence=implementationEvidence(data,data.plans[id].steps);
   data.plans[id].steps.forEach((s,index)=>{
    const item=add(s.roadmap?'details':'div','',track,'so-step');
    const header=s.roadmap?add('summary','',item):item;
    add('span',s.time,header);add('strong',s.title,header);
    if(s.roadmap){
     item.open=index===0;
     const {category,impact,outcome,serviceIds}=s.roadmap;
     if(category&&impact){
      const stages=english?{quick_win:'Quick win',growth:'Growth',scale:'Scale'}:{quick_win:'Hızlı kazanım',growth:'Büyüme',scale:'Ölçekleme'};
      const levels=english?{high:'High impact',medium:'Medium impact',low:'Low impact'}:{high:'Yüksek etki',medium:'Orta etki',low:'Düşük etki'};
      add('small',stages[category]+' · '+levels[impact],item);
      const names=(serviceIds||[]).map(id=>serviceNames.get(id)).filter(Boolean);
      if(names.length)add('small',(english?'Services · ':'Hizmetler · ')+names.join(', '),item);
     }
     add('p',s.roadmap.reason,item);
     const actions=add('ul','',item);
     for(const action of s.roadmap.actions)add('li',action,actions);
     add('small',(english?'Deliverable · ':'Beklenen çıktı · ')+s.roadmap.deliverable,item);
     if(outcome)add('small',(english?'Expected effect · ':'Beklenen etki · ')+outcome,item);
    }
    if(s.measurement)add('small',(english?'Measure · ':'Ölçüm · ')+s.measurement,item);
    for(const action of s.bhsActions||[]){
     const label=action.recommendation?(english?'BHS recommendation':'BHS önerisi'):(english?'BHS pilot':'BHS pilotu');
     add('small',label+' · '+action.title,item);
     add('small',(english?'Measure · ':'Ölçüm · ')+action.measurement,item);
    }
    const basis=planEvidence.steps[index];
    if(basis.legacy&&basis.references.length){
     add('small',(english?'Saved source references':'Kayıtlı kaynak referansları')+' · '+basis.references.map(n=>'['+n+']').join(' '),item);
    }else if(basis.references.length){
     const detail=add('details','',item,'so-step-basis');
     add('summary',(english?'Supporting observations':'Dayanak bulgular')+' · '+basis.references.map(n=>'['+n+']').join(' '),detail);
     for(const finding of basis.findings)add('p',finding.statement+' '+finding.references.map(n=>'['+n+']').join(' '),detail);
    }
   });
   let planSources=$('#so-plan-sources');if(!planSources){planSources=add('details','',$('.so-process'),'so-plan-sources');planSources.id='so-plan-sources';}
   planSources.replaceChildren();planSources.hidden=!planEvidence.sources.length;
   if(planEvidence.sources.length){
    add('summary',english?'Plan sources':'Plan kaynakları',planSources);
    add('p',english?'Sources document the observations. Actions and measures describe our proposed work.':'Kaynaklar bulguların dayanağıdır. Uygulama ve ölçüm adımları çalışma önerimizi açıklar.',planSources);
    for(const source of planEvidence.sources){
     const row=add('p','['+source.number+'] ',planSources),link=add('a',source.title,row);
     link.href=source.url;link.target='_blank';link.rel='noopener noreferrer';
    }
   }
   let focus=$('.so-plan-focus');if(!focus)focus=add('p','',$('.so-process'),'so-feenote so-plan-focus');focus.textContent=t('Çalışma odağı: ')+data.plans[id].focus;
   $('#so-process-model').textContent=selected.name;$('#so-choice-label').textContent=selected.name+t(' ile ilerleyelim.');
   $('#so-request-model').textContent=monthly?(english?'Monthly operations plan · Fees as shown above':'Ay bazlı operasyon planı · Yukarıdaki aylık bedeller geçerlidir'):selected.name+' · '+money(quoteAmount(data,selected))+' '+currencyLabel(data)+t(' / ay');
   if(data.projectPlan)$('#so-request-model').textContent+=(english?' + one-off projects: ':' + tek seferlik projeler: ')+money(projectQuote(data,data.projectPlan).oneTimeAmount)+' '+currencyLabel(data);
   if(monthly){
    $('#so-scope-title').textContent=english?'Planned operations':'Planlanan operasyonlar';
    $('#so-process-model').textContent=english?'Monthly operations plan':'Ay bazlı operasyon planı';
    $('#so-choice-label').textContent=english?'Let’s proceed with the monthly plan.':'Aylık planla ilerleyelim.';
   }
  }
  if(monthly){
   options.classList.add('so-monthly-options');options.setAttribute('aria-label',english?'Monthly service fees':'Aylık hizmet bedelleri');
   const heading=options.previousElementSibling;heading.querySelector('h2').textContent=english?'Monthly service fees':'Aylık hizmet bedelleri';heading.querySelector('span').textContent=english?'Scope and fee for each month.':'Her ayın kapsamı ve hizmet bedeli.';
   const table=add('table','',options,'so-monthly-table'),caption=add('caption',english?'Monthly operations plan':'Ay bazlı operasyon planı',table);caption.className='so-monthly-caption';
   const hasProjects=data.monthlyPlan.months.some(row=>row.projectPlan);
   const headers=english?['Month','Scope','Monthly retainer']:['Ay','Kapsam','Aylık retainer'];if(hasProjects)headers.push(english?'One-off projects':'Tek seferlik projeler');
   const head=add('tr','',add('thead','',table));for(const label of headers)add('th',label,head).scope='col';
   const body=add('tbody','',table);
   for(const row of data.monthlyPlan.months){
    const tr=add('tr','',body);tr.dataset.month=row.month;add('th',monthLabel(row.month,english),tr).scope='row';
    const services=add('td','',tr);for(const service of row.services){add('strong',service.name,services);if(service.description!==service.name)add('span',service.description,services);}
    for(const project of row.projectPlan?.items||[])add('span',(english?'Project: ':'Proje: ')+project.name+(project.quantity>1?' × '+project.quantity:''),services);
    const retainerCell=add('td',money(monthlyAmount(data,row))+' '+currencyLabel(data),tr,'so-monthly-amount');retainerCell.dataset.label=english?'Monthly retainer':'Aylık retainer';
    if(hasProjects){const cell=add('td',row.projectPlan?money(projectQuote(data,row.projectPlan,row.month).oneTimeAmount)+' '+currencyLabel(data):'—',tr,'so-project-amount');cell.dataset.label=english?'One-off project fee':'Tek seferlik proje bedeli';if(row.projectPlan?.items.length>1){const q=projectQuote(data,row.projectPlan,row.month);for(const p of row.projectPlan.items)add('small',p.name+': '+money(q.items.find(item=>(item.id||item.serviceId)===p.id).amount)+' '+currencyLabel(data),cell);}}
   }
  }else for(const [i,a]of data.alternatives.entries()){
   const b=add('button','',options,'so-option');b.type='button';b.dataset.alternative=a.id;
   const meta=add('span','',b,'so-option-meta');add('span',i===0?t('01 / ENTEGRE'):t('02 / UYGULAMA'),meta);
   if(a.id===data.recommendedAlternativeId)add('span',t('Önerilen'),meta,'so-recommended');
   add('span',a.name,b,'so-option-title');if(a.available===false){b.disabled=true;b.setAttribute('aria-disabled','true');add('span',english?'No operations selected':'Operasyon kapsamı seçilmedi',b,'so-feenote');continue;}const amount=add('span',money(quoteAmount(data,a))+' ',b,'so-option-price');add('small',currencyLabel(data)+t(' / ay'),amount);
   b.addEventListener('click',()=>select(a.id));
  }
  if(data.projectPlan){
   const plan=data.projectPlan,q=projectQuote(data,plan),section=add('section','',options.parentElement,'so-projects');options.after(section);
   add('h3',english?'One-off project fees':'Tek seferlik proje bedelleri',section);
   add('p',english?'Charged once, separately from the monthly retainer. Applies to either option.':'Aylık retainer’dan ayrı, bir kez ücretlendirilir. Her iki alternatif için geçerlidir.',section,'so-feenote');
   for(const p of plan.items){const row=add('div','',section,'so-project-line');add('span',p.name+(p.quantity>1?' × '+p.quantity:''),row);add('strong',money(q.items.find(item=>(item.id||item.serviceId)===p.id).amount)+' '+currencyLabel(data),row);if(p.description!==p.name)add('small',p.description,row);}
   const total=add('div','',section,'so-project-line so-project-total');add('span',english?'One-off total':'Tek seferlik toplam',total);add('strong',money(q.oneTimeAmount)+' '+currencyLabel(data),total);
  }
  select(data.recommendedAlternativeId);
  if(data.quote?.status==='ready'){const fx=data.quote.exchangeRate;const note=add('p',t('Teklif kuru: 1 USD = ')+new Intl.NumberFormat(english?'en-GB':'tr-TR',{maximumFractionDigits:6}).format(fx.rate)+t(' TL · TCMB dolar satış kuru, ')+fx.publishedAt+t('. Bu teklifin USD tutarları sabittir.'),$('.so-options').parentElement,'so-feenote so-exchange-rate');$('.so-options').after(note);}
  const exclusions=[...(data.exclusions||[]),...(data.pending||[]).map(s=>s.name+t(': ayrıca fiyatlandırılacak; bu toplama dahil değildir.')),...(data.deferred||[]).map(s=>s.name+t(': sonraki aşamaya ayrıldı.'))];
  if(exclusions.length){const d=add('details','',$('.so-scope'));add('summary',t('Kapsam sınırları'),d);const ul=add('ul','',d);exclusions.forEach(t=>add('li',t,ul));}
  $('#so-request-open').addEventListener('click',function(){form.hidden=!form.hidden;this.setAttribute('aria-expanded',String(!form.hidden));if(!form.hidden)form.elements.name.focus();});
  form.addEventListener('submit',e=>{
   e.preventDefault();if(!form.reportValidity())return;
   if(!offerUrl){status.textContent=t('E-posta taslağı müşteri bağlantısı oluşturulduktan sonra açılabilir.');return;}
   try{
    const href=buildMailto(data,{offerUrl,offerId,alternativeId:selected.id,name:form.elements.name.value.trim(),email:form.elements.email.value.trim()});
    form.querySelector('.so-mailto-reopen')?.remove();
    const link=add('a',t('E-posta taslağını yeniden aç'),form,'so-mailto-reopen');link.href=href;
    // Keep the native mailto launch synchronous with the user's click.
    link.click();status.textContent=t('Gönderimi e-posta uygulamanızdaki taslaktan tamamlayın.');
   }catch(error){status.textContent=error.message||t('E-posta taslağı hazırlanamadı.');}
  });
  return {select};
 }
 window.PipelineProposal=Object.freeze({mount,buildMailto,implementationEvidence});
})();
