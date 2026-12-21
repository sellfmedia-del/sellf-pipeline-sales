import {randomUUID,createHash} from 'node:crypto';
import {runtimeStore,productionOffers,bearer} from '../runtime.mjs';
import {sessionFor} from '../proposal/preview-session.mjs';

export const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export class BudgetError extends Error{constructor(code,message){super(message);this.code=code;}}

function checkpointValue(value){
 let changed=false;
 const json=JSON.stringify(value,(_key,item)=>{
  if(typeof item!=='string')return item;
  const valid=item.toWellFormed().replaceAll('\0','\ufffd');
  if(valid!==item)changed=true;
  return valid;
 });
 return changed?JSON.parse(json):value;
}
// A tariff is valid only for its reviewed date range. Expired/unknown prices
// fail closed. The conversion is a conservative envelope, not a quoted FX rate.
export const tariff=Object.freeze({version:'sellf-bounded-2026-11-05-v2',expires:'2026-11-15T00:00:00Z',usdTry:60,overhead:1.2,normalTargetKurus:3000,capKurus:5000,infraKurus:500,
 models:{'gemini-2.5-flash':{input:.30,output:2.50,cachedInput:.03},'gemini-2.5-pro':{input:1.25,output:10,cachedInput:.125},'gemini-3.1-pro-preview':{input:2,output:12,cachedInput:.2},'gemini-4-argon':{input:2,output:10,cachedInput:.1},'gemini-3.8-flash':{input:.75,output:3.75,cachedInput:.075}},tavilyCredit:.008});
export function tariffReadiness(now=Date.now(),pricing=tariff){
 if(pricing.reviewAt){
  const remaining=Date.parse(pricing.reviewAt)-now;
  return {status:remaining<=7*86400000?'review_due':'valid',reviewAt:pricing.reviewAt,paidCallsAllowed:true,daysRemaining:Math.max(0,Math.ceil(remaining/86400000))};
 }
 const remaining=Date.parse(pricing.expires)-now,valid=Number.isFinite(remaining)&&remaining>0;
 return {status:!valid?'expired':remaining<=7*86400000?'review_due':'valid',expires:pricing.expires,paidCallsAllowed:valid,daysRemaining:Math.max(0,Math.ceil(remaining/86400000))};
}
export function quoteModel(model,inputUpper,outputUpper,now=Date.now(),pricing=tariff){
 if(now>=Date.parse(pricing.expires)||!pricing.models[model])throw new BudgetError('tariff_expired','Maliyet tarifesi doğrulanmadan yeni ücretli işlem başlatılamaz.');
 if(!Number.isSafeInteger(inputUpper)||inputUpper<0||!Number.isSafeInteger(outputUpper)||outputUpper<0||inputUpper>190000)throw new BudgetError('input_budget','Analiz girdisi güvenli maliyet sınırını aşıyor.');
 const rate=pricing.models[model];return Math.ceil((inputUpper*rate.input+outputUpper*rate.output)/1e6*pricing.usdTry*pricing.overhead*100);
}
export const quoteSearch=(depth='advanced')=>{if(!['basic','advanced'].includes(depth))throw new BudgetError('invalid_query','Arama derinliği geçersiz.');return Math.ceil((depth==='basic'?1:2)*tariff.tavilyCredit*tariff.usdTry*tariff.overhead*100);};
// Reservation and consumed usage are different quantities. Keep the original
// conservative ceiling for in-flight requests; settle verified usage at the
// published FX snapshot plus a visible 3% conversion allowance, not at 72 TRY/USD.
export function consumedModel(model,input,output,fx,now=Date.now(),cachedInput=0,pricing=tariff){
 quoteModel(model,input,output,now,pricing);
 if(!Number.isFinite(fx)||fx<=0||fx>tariff.usdTry||!Number.isSafeInteger(cachedInput)||cachedInput<0||cachedInput>input)throw new BudgetError('provider_accounting','Kullanım veya kur kaydı geçersiz.');
 const rate=pricing.models[model],usd=((input-cachedInput)*rate.input+cachedInput*rate.cachedInput+output*rate.output)/1e6;
 return Math.ceil(usd*fx*1.03*100);
}
export function consumedSearch(credits,fx){if(!Number.isFinite(credits)||credits<0||credits>2||!Number.isFinite(fx)||fx<=0||fx>tariff.usdTry)throw new BudgetError('provider_accounting','Arama tüketimi veya kur kaydı geçersiz.');return Math.ceil(credits*tariff.tavilyCredit*fx*1.03*100);}
export async function budgetFor(req,res,leadId,{store=runtimeStore(),secret=process.env.OFFER_PORTAL_SECRET,researchRunId}={}){
 if(typeof leadId!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(leadId))throw new BudgetError('budget_context','Teklifin kart bilgisi gerekli.');
 const session=productionOffers()?(bearer(req)?{accessToken:bearer(req)}:null):await sessionFor(req,res,store,secret);if(!session)throw new BudgetError('budget_session','Pipeline oturumu gerekli.');
 if(researchRunId!==undefined&&!/^[a-f0-9-]{36}$/.test(researchRunId))throw new BudgetError('budget_context','Araştırma kaydı geçersiz.');
 const call=(op,args={})=>store.call('budget',{jwt:session.accessToken,leadId,...(researchRunId?{researchRunId}:{}),op,...args});
 return createLedger(call);
}
export const draftBudgetCapKurus=1000;
export async function draftBudgetFor(req,res,leadId,{scope,store=runtimeStore(),secret=process.env.OFFER_PORTAL_SECRET}={}){
 if(typeof leadId!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(leadId)||!/^[a-f0-9]{64}$/.test(scope||''))
  throw new BudgetError('budget_context','Teklif taslağının bütçe bilgisi geçersiz.');
 const accessToken=productionOffers()?bearer(req):(await sessionFor(req,res,store,secret))?.accessToken;
 if(!accessToken)throw new BudgetError('budget_session','Pipeline oturumu gerekli.');
 return createLedger((op,args={})=>{
  // The installed draft ledger accepts one storage namespace. Keep the
  // existing translation keys and isolate implementation receipts within it.
  const step=/^model:proposal_implementation:[a-f0-9]{64}$/.test(args.step||'')?
   'model:proposal_translation:'+hash(['implementation-receipt-v1',args.step]):args.step;
  return store.call('draft_budget',{jwt:accessToken,leadId,scope,op,...args,...(step?{step}:{})});
 });
}
export function createLedger(call,{reuseCompleted=false}={}){
 const observed=new Map();
 let claims=Promise.resolve();
 const remember=(key,row)=>{
  if(row&&Number.isSafeInteger(row.charge_kurus)&&row.charge_kurus>=0)
   observed.set(key,reuseCompleted&&row.state==='complete'?structuredClone(row):row);
  return row;
 };
 const get=async key=>{
  const saved=observed.get(key);
  if(reuseCompleted&&saved?.state==='complete')return structuredClone(saved);
  return remember(key,await call('get',{step:key}));
 };
 async function reserve(args,limitKurus){
  if(limitKurus===undefined)return call('reserve',args);
  if(!Number.isSafeInteger(limitKurus)||limitKurus<0||limitKurus>tariff.capKurus)throw new BudgetError('budget_limit','Maliyet üst sınırı geçersiz.');
  // A phase has one durable coordinator. Serialise only its short claims,
  // keeping network/search execution parallel; the database still enforces 50.
  const previous=claims;let release;claims=new Promise(resolve=>{release=resolve;});await previous;
  try{
   const existing=await get(args.step);
   if(!existing&&(await call('status')).chargedKurus+args.amount>limitKurus)throw new BudgetError('budget_limit','Bu işlemin rezervi araştırma için kalan bütçeye sığmıyor. Kayıtlar ve rezervler korundu.');
   return await call('reserve',args);
  }finally{release();}
 }
 return {begin:()=>call('begin'),status:()=>call('status'),get,
  // A request may not have read every historical receipt. Never present the
  // unclassified remainder as verified spend or silently drop old reservations.
  describe(total){
   let verifiedUsageKurus=0,knownReservationKurus=0;
   for(const row of observed.values()){
    if(row.state==='complete'&&row.value?.accountedKurus===row.charge_kurus)verifiedUsageKurus+=row.charge_kurus;
    else if(['reserved','uncertain'].includes(row.state))knownReservationKurus+=row.charge_kurus;
   }
   const historicalCommittedKurus=total.chargedKurus-tariff.infraKurus-verifiedUsageKurus-knownReservationKurus;
   if(historicalCommittedKurus<0)return;
   return {verifiedUsageKurus,knownReservationKurus,historicalCommittedKurus,infraReserveKurus:tariff.infraKurus};
  },
  async once(key,input,amount,run,{settle,limitKurus}={}){
   if(!Number.isSafeInteger(amount)||amount<0||amount>4500)throw new BudgetError('budget_limit','İşlem teklif bütçesini aşıyor.');
   const inputHash=hash(input),token=randomUUID(),reservation=await reserve({step:key,hash:inputHash,amount,token},limitKurus);
   remember(key,reservation.step);
   if(reservation.blocked)throw new BudgetError('budget_limit','Teklifin toplam 50 TL maliyet sınırına ulaşıldı. Yeni ücretli işlem başlatılmadı.');
   if(!reservation.claimed){
    if(reservation.step?.state==='complete'){if(reservation.step.value?.rejected)throw new BudgetError('provider_rejected','Bu istek sağlayıcı tarafından reddedilmiş; aynı istek tekrar başlatılmadı.');return reservation.step.value;}
    throw new BudgetError(reservation.step?.state==='uncertain'?'budget_uncertain':'budget_pending',reservation.step?.state==='uncertain'?'Önceki isteğin sonucu belirsiz; yeniden ücretli çağrı başlatılmadı.':'Bu aşama zaten çalışıyor. Aynı işlem yeniden başlatılmadı.');
   }
   try{const output=await run(),actual=settle?settle(output):amount;
    if(!Number.isSafeInteger(actual)||actual<0||actual>amount)throw new BudgetError('provider_accounting','Doğrulanmış tüketim ayrılan üst tutarla eşleşmiyor.');
    // A sliced or malformed provider string can contain an orphan surrogate
    // or NUL. Postgres rejects either in jsonb, even in an otherwise valid
    // report. Return the same transport-safe value that is durably committed.
    const value=checkpointValue(output);
    remember(key,await call('complete',{step:key,hash:inputHash,token,value,amount:actual}));return value;}
   catch(error){
    if(amount>0&&error.definitelyNotBilled===true){try{await call('complete',{step:key,hash:inputHash,token,amount:0,value:{rejected:true,accountedKurus:0,code:error.code,providerStatus:error.providerStatus,providerReason:error.providerReason,parameterHints:error.parameterHints,providerOperation:error.providerOperation,
     ...(/^req_[a-zA-Z0-9_-]{1,100}$/.test(error.providerRequestId||'')?{providerRequestId:error.providerRequestId}:{})}});throw error;}catch(failure){if(failure===error)throw error;}}
    const diagnostic={code:error.code||'stage_failed',...([0,1].includes(error.recoveryRound)?{recoveryRound:error.recoveryRound}:{}),...(key.startsWith('model:')&&Number.isInteger(error.providerStatus)?{providerStatus:error.providerStatus}:{}),...(['countTokens','generateContent'].includes(error.providerOperation)?{providerOperation:error.providerOperation}:{}),...(error.modelAttempts?{modelAttempts:error.modelAttempts}:{})};
    if(amount===0&&key.startsWith('audit:scoped-round:')&&/^[a-f0-9]{64}$/.test(error.scopedFailureFingerprint||''))
     diagnostic.scopedFailureFingerprint=error.scopedFailureFingerprint;
    try{remember(key,await call('uncertain',{step:key,hash:inputHash,token,value:diagnostic}));}catch{/* Reservation remains charged. */}throw error;}
  }
 };
}
