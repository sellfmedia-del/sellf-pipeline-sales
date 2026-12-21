import test from 'node:test';
import assert from 'node:assert/strict';
import {createProposalHandler} from '../api/proposal.js';
import {createOfferHandler} from '../api/offer.js';
import {snapshotBrief,briefHash} from '../src/bhs/brief.mjs';
import {conversationAuditResult} from '../src/bhs/conversation-report.mjs';
import {pricingEngine} from '../src/engines/pricing-engine.mjs';
import {createPricingProof,digest} from '../src/pricing/proof.mjs';
import {logoProof} from '../src/proposal/logo-proof.mjs';
import {generateRoadmap,applyRoadmap} from '../src/proposal/claude-roadmap.mjs';
import {brief as base,researchedReport,researchSources,memoryLedger} from './fixtures/bhs-conversation.mjs';
import {offerFixture,response,runId} from './fixtures/offer.mjs';

const secret='synthetic-test',host='preview.vercel.app',session='x'.repeat(43),codec=createPricingProof(secret);
const request=body=>({method:'POST',headers:{host,origin:'https://'+host,cookie:'__Host-offer-research='+session,authorization:'Bearer '+'x'.repeat(43)},body});
async function fixture(t,monthly=false){
 const env=process.env.VERCEL_ENV;process.env.VERCEL_ENV='preview';
 t.after(()=>{if(env===undefined)delete process.env.VERCEL_ENV;else process.env.VERCEL_ENV=env;});
 const brief=snapshotBrief({...base,meetingNotes:'Bilgi için demo@example.org. Parola: TEST-secret-098'});
 const audit={stage:'audit',...conversationAuditResult(brief,{conversationReport:researchedReport(),conversationSources:researchSources})};
 assert.ok(audit.data.quality.contentComplete);
 const {logo}=await offerFixture(),context={leadId:'lead-1',spaceId:'space-1'};
 const input=monthly?{pricingMode:'monthly',monthlyPlan:{months:[{month:1,services:[{serviceId:'meta'}]},{month:2,services:[{serviceId:'google_ads'}]}]}}:
  {serviceSelection:{alternatives:[{id:'growth_operations',services:[{serviceId:'growth_initial'},{serviceId:'meta'}]},
   {id:'operations_bundle',services:[{serviceId:'meta'}]}],projects:[{serviceId:'project_wordpress'}]}};
 const pricing={stage:'pricing',...await pricingEngine.run({brief,...input},{audit})};
 const body={action:'start',context,brief,audit,pricing,logo:{...logo.data,logoProof:logoProof(secret,host,logo.data)},
  proposalProof:codec.encode({kind:'pricing_ready',createdAt:Date.now(),budgetLeadId:context.leadId,budgetResearchRunId:runId,
   briefHash:briefHash(brief),auditHash:digest(audit),pricingHash:digest(pricing)},session,host)};
 const scopes=[],seen=[];
 const options={getSecret:()=>secret,logger:{warn(){}},getLedger:async(req,res,lead,{scope})=>{
  scopes.push(scope);const status=async()=>({capKurus:1000,chargedKurus:0});return {begin:status,status};
 },getProviders:()=>({generate:async(stage,input)=>({model:'synthetic',data:{translations:input.texts||[],plans:[]}})})};
 const run=async(extra={},generate=answer)=>{
  const out=response();
  await createProposalHandler({...options,generateRoadmap:async(_,ctx,lang)=>{seen.push(ctx);return generate(ctx,lang);}})(request({...body,...extra}),out);
  return out;
 };
 return {body,scopes,seen,run};
}
function answer(ctx,lang){
 const en=lang==='en';
 return {plans:ctx.groups.map(group=>({groupId:group.id,steps:(group.month?[group.month===1?'Pilot':'Review']:
  en?['Check order attribution','Pilot product messaging','Review order quality']:['Sipariş kaynağı','Ürün anlatımı','Sipariş kalitesi']).map(title=>({
   category:'growth',impact:'high',outcome:en?'Clearer conversion signals':'Daha güvenilir sipariş ölçümü',
   serviceIds:group.services.map(s=>s.id),findingIds:[ctx.findings[0].id],briefQuote:'',title,
   reason:en?'Check the external order path.':'Harici sipariş akışını doğrulamak gerekiyor.',
   actions:en?['Compare referral events','Review order logs']:['Yönlendirmeleri karşılaştır','Sipariş kayıtlarını incele'],
   deliverable:en?'Attribution report':'Kanal raporu',measurement:en?'Matched orders':'Eşleşen sipariş sayısı'
  }))}))};
}

test('explicit Claude choice alone uses an isolated scope, binds the saved plan and preserves every other field',async t=>{
 const {body,run,seen,scopes}=await fixture(t);
 const ordinary=await run(),calendar=await run({bhsCalendar:true});
 assert.equal(ordinary.code,200);assert.equal(calendar.code,200);assert.equal(seen.length,0);assert.equal(ordinary.data.roadmap,undefined);
 const enabled=await run({claudeRoadmap:true});
 assert.equal(enabled.code,200);assert.equal(enabled.data.roadmap.status,'applied');
 assert.notEqual(ordinary.data.result.inputHash,enabled.data.result.inputHash);
 assert.equal(scopes.at(-1),digest(['proposal-roadmap-v1',runId,null]));
 assert.ok(scopes.slice(0,-1).every(s=>s===digest(['proposal-draft-v1',runId,null])));
 assert.equal(seen.length,1);assert.ok(seen[0].findings.length);
 assert.doesNotMatch(JSON.stringify(seen),/demo@example|TEST-secret|monthlyAmount|costSnapshot|base64/);
 const {plans,createdAt,...other}=enabled.data.result.data;
 const {plans:old,createdAt:prior,...rest}=ordinary.data.result.data;
 assert.deepEqual(other,rest);
 for(const id of Object.keys(plans)){
  assert.equal(plans[id].steps.length,3);const first=plans[id].steps[0];
  assert.equal(first.roadmap.serviceIds.includes('growth_initial'),id==='growth_operations');
  assert.ok(first.roadmap.serviceIds.includes('project_wordpress'));assert.ok(first.sourceIds.length);
  assert.equal(first.bhsActions,undefined);assert.equal(first.briefQuote,undefined);
 }
 const save=async proposal=>{
  const res=response();
  await createOfferHandler({getSecret:()=>secret,getStore:()=>({save:async(_,payload)=>{
   assert.deepEqual(payload.p_document.plans,plans);return {id:'example',version:1};
  }})})(request({action:'save',...body.context,proposal,pricing:body.pricing,saveProof:enabled.data.saveProof,logoApproved:true,scopeApproved:true}),res);
  return res.code;
 };
 assert.equal(await save(enabled.data.result),200);
 const altered=structuredClone(enabled.data.result);altered.data.plans.operations_bundle.steps[0].roadmap.actions[0]='Changed';
 assert.notEqual(await save(altered),200);
});
test('monthly English roadmap preserves month assignments, language and quote',async t=>{
 const {body,run}=await fixture(t,true);
 const res=await run({claudeRoadmap:true,brief:{...body.brief,language:'en'}});
 assert.equal(res.code,200);assert.equal(res.data.roadmap.status,'applied');
 const doc=res.data.result.data,steps=doc.plans.operations_bundle.steps;
 assert.equal(doc.language,'en');assert.equal(steps.length,2);
 assert.deepEqual(steps.map(s=>s.roadmap.serviceIds),[['meta'],['google_ads']]);
 assert.equal(steps[0].roadmap.deliverable,'Attribution report');
 assert.deepEqual(doc.monthlyPlan.months.map(m=>m.monthlyAmount),body.pricing.data.monthlyPlan.months.map(m=>m.monthlyAmount));
});
test('conflicts, manual and invalid approvals never call Claude; errors and unsafe steps keep the complete standard draft',async t=>{
 const {run,seen}=await fixture(t);
 for(const extra of [{bhsCalendar:true},{planMode:'manual',manualSteps:[{title:'Seçim',time:'Başlangıç'}]},{proposalProof:'invalid'}])
  assert.notEqual((await run({claudeRoadmap:true,...extra})).code,200);
 assert.equal(seen.length,0);
 const original=(await run()).data.result.data.plans;
 for(const change of [
  ()=>{throw Error('timeout');},()=>{throw Object.assign(Error(),{code:'budget_limit'});},
  (_,out)=>out.plans.pop(),s=>s.serviceIds.push('google_ads'),s=>s.findingIds=['fake'],
  s=>s.actions[0]='Google Ads kampanyası aç',s=>s.deliverable='Garanti satış',s=>s.reason='9000 TL',
  s=>s.actions[0]='Influencerlarla çalış',s=>s.reason='Creator partnerships',s=>s.outcome='Daha çok influencer iş birliği',
  s=>s.measurement='UGC etkileşimi',s=>s.deliverable='Influencer list',s=>s.title='Fenomenlerle iş birliği',
  s=>s.actions[0]='<script>',s=>s.actions[0]='Üç haftada teslim',s=>s.reason='Talep 99887 artacak'
 ]){
  const result=await run({claudeRoadmap:true},ctx=>{const out=answer(ctx);change(out.plans[0].steps[0],out);return out;});
  assert.equal(result.code,200);assert.notEqual(result.data.roadmap.status,'applied',String(change));
  assert.deepEqual(result.data.result.data.plans,original);assert.equal(result.data.saveProof,undefined);
 }
});
test('Claude transport counts and settles once, reuses the response, rejects exhausted budgets without a generation',async()=>{
 const {ledger,rows,total}=memoryLedger({charged:0});
 ledger.status=async()=>({capKurus:1000,chargedKurus:total()});
 const ctx={groups:[{id:'month-1',month:1,services:[{id:'meta'}]}],findings:[{id:'f'}]},data=answer(ctx,'en');
 let calls=0;
 const transport={anthropicKey:'synthetic',now:()=>Date.UTC(2026,11,21),fetchImpl:async(url,init)=>{
  if(url.includes('tcmb.gov.tr'))return new Response('<Tarih_Date Tarih="21.12.2026"><Currency Kod="USD"><ForexSelling>49.50</ForexSelling></Currency></Tarih_Date>');
  calls++;const body=JSON.parse(init.body);assert.match(body.system,/British English/);assert.equal(body.tools,undefined);
  if(url.endsWith('count_tokens'))return Response.json({input_tokens:2000});
  assert.ok(body.max_tokens>0);return Response.json({model:body.model,usage:{input_tokens:2000,output_tokens:600},stop_reason:'end_turn',content:[{type:'text',text:JSON.stringify(data)}]});
 }};
 for(let i=0;i<2;i++)assert.deepEqual(await generateRoadmap(ledger,ctx,'en',transport),data);
 assert.equal(calls,2);assert.ok(total()>0&&total()<=1000);
 for(const [key,row] of rows){assert.match(key,/^model:proposal_translation:[a-f0-9]{64}$/);assert.equal(row.charge_kurus,row.value.accountedKurus);}
 ledger.status=async()=>({capKurus:1000,chargedKurus:1000});
 await assert.rejects(generateRoadmap(ledger,ctx,'tr',transport),{code:'budget_limit'});assert.equal(calls,2);
});

test('December draft with production defaults reaches English translation and Claude, reuses paid translation and preserves prices',async t=>{
 const {body}=await fixture(t);
 const {createRuntimeProviders}=await import('../src/budget/providers.mjs');
 const old={model:process.env.OFFER_SUPPORT_MODEL,transport:process.env.OFFER_MODEL_TRANSPORT};
 delete process.env.OFFER_SUPPORT_MODEL;delete process.env.OFFER_MODEL_TRANSPORT;
 t.after(()=>{for(const [key,value] of [['OFFER_SUPPORT_MODEL',old.model],['OFFER_MODEL_TRANSPORT',old.transport]]){
  if(value===undefined)delete process.env[key];else process.env[key]=value;
 }});
 const {ledger,total}=memoryLedger({charged:0});
 ledger.begin=ledger.status=async()=>({capKurus:1000,chargedKurus:total()});
 const calls=[];
 let date=Date.UTC(2026,11,21);
 const claims=codec.decode(body.proposalProof,session,host,Date.now());
 body.proposalProof=codec.encode({...claims,createdAt:date},session,host);
 const handler=createProposalHandler({now:()=>date,getSecret:()=>secret,logger:{warn(){}},getLedger:async()=>ledger,generateRoadmap:(_,ctx,language)=>answer(ctx,language),
  getProviders:opts=>createRuntimeProviders({...opts,geminiKey:'synthetic',now:()=>date,
   researchFx:async()=>({usdTry:50}),fetchImpl:async(url,init)=>{
    calls.push(url);
    if(url.endsWith(':countTokens'))return Response.json({totalTokens:4500});
    const req=JSON.parse(init.body),{texts}=JSON.parse(req.contents[0].parts[0].text);
    const data=texts?{translations:texts.map(text=>'English '+text),plans:[]}:{plans:[]};
    return Response.json({modelVersion:'gemini-3.8-flash',usageMetadata:{promptTokenCount:4500,candidatesTokenCount:1500,totalTokenCount:6000},
     candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(data)}]}}]});
   }})});
 const compose=async(language,claudeRoadmap)=>{
  const res=response();await handler(request({...body,brief:{...body.brief,language},claudeRoadmap}),res);
  assert.equal(res.code,200,res.data.error);
  assert.deepEqual(res.data.result.data.alternatives.map(a=>a.monthlyAmount),body.pricing.data.alternatives.map(a=>a.monthlyAmount));
  return res.data;
 };
 const en=await compose('en',true);assert.equal(en.roadmap.status,'applied');assert.ok(en.saveProof);
 assert.equal(en.result.data.provenance.translation.model,'gemini-3.8-flash');
 const afterEnglish=total();assert.equal(afterEnglish,47);
 assert.equal((await compose('en',false)).roadmap,undefined);
 assert.equal(total(),afterEnglish);assert.equal(calls.length,2);
 date=Date.UTC(2027,0,2);
 body.proposalProof=codec.encode({...claims,createdAt:date},session,host);
 await compose('tr',false);assert.equal(calls.length,4);
 assert.equal(total()-afterEnglish,93);
 assert.ok(calls.every(url=>url.includes('/gemini-3.8-flash:')));
});

test('the same BHS advice can be included in one option and outside the fee in another',()=>{
 const services=ids=>ids.map(id=>({id}));
 const ctx={groups:[{id:'growth_operations',services:services(['influencer','meta'])},
  {id:'operations_bundle',services:services(['ugc','meta'])}],brief:{},findings:[{id:'f',statement:'Pilot',sourceIds:['s']}]};
 const doc={plans:{growth_operations:{steps:[]},operations_bundle:{steps:[]}},
  bhs:{findings:[{id:'f',recommendation:{action:'Test influencer marketing'}}]}};
 const out=answer(ctx,'en');
 out.plans[0].steps[0].actions[0]='Pilot influencer marketing';
 out.plans[1].steps[0].actions[0]='Review UGC assets';
 const {plans}=applyRoadmap(doc,ctx,out,'en');
 assert.equal(plans.growth_operations.optionalFindingIds,undefined);
 assert.deepEqual(plans.operations_bundle.optionalFindingIds,['f']);
 assert.equal(plans.growth_operations.steps[0].roadmap.impact,'high');
 out.plans[1].steps[0].actions[0]='Launch influencer collaborations';
 assert.throws(()=>applyRoadmap(doc,ctx,out,'en'),/Unsafe/);
 out.plans[1].steps[0].serviceIds.push('influencer');
 assert.throws(()=>applyRoadmap(doc,ctx,out,'en'),/Unverified/);
});

test('twelve selected services need at least six phases and full coverage',()=>{
 const services=['account','growth_after','meta','marketplace','ecommerce_planning','social','design','brand_marketing',
  'influencer','ecommerce_webmaster','amazon_ppc','technical_seo'].map(id=>({id}));
 const ctx={groups:[{id:'growth_operations',services}],brief:{},findings:[{id:'f',statement:'Pilot',sourceIds:['s']}]};
 const doc={plans:{growth_operations:{steps:[]}}},out=answer(ctx,'en'),steps=out.plans[0].steps;
 assert.throws(()=>applyRoadmap(doc,ctx,out,'en'),/phase count/);
 steps.push(...steps.map(s=>({...s,title:'Revise '+s.title})));
 steps.forEach((step,i)=>step.serviceIds=services.slice(i*2,i*2+2).map(s=>s.id));
 assert.equal(applyRoadmap(doc,ctx,out,'en').plans.growth_operations.steps.length,6);
 steps[5].serviceIds.pop();
 assert.throws(()=>applyRoadmap(doc,ctx,out,'en'),/Unverified/);
});

test('a service-linked BHS observation cannot be replaced by unrelated findings',()=>{
 const ctx={groups:[{id:'operations_bundle',services:[{id:'meta',findingIds:['relevant']}]}],brief:{},
  findings:['other','relevant'].map(id=>({id,statement:'Observation',sourceIds:['s']}))};
 const doc={plans:{operations_bundle:{steps:[]}}},out=answer(ctx,'en');
 assert.throws(()=>applyRoadmap(doc,ctx,out,'en'),/linked BHS/);
 out.plans[0].steps[0].findingIds=['relevant'];
 assert.deepEqual(applyRoadmap(doc,ctx,out,'en').plans.operations_bundle.steps[0].findingIds,['relevant']);
});
