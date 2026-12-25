import {key,plain,trim} from './source-text.mjs';

const role=/\b(?:marketing|growth|e[ -]?commerce|performance|crm|seo|acquisition|retention|paid media)\b|pazarlama|e-ticaret|büyüme/iu;
const senior=/\b(?:head of|director|vice president|vp of|chief marketing|lead)\b|direktör|müdürü/iu;
const destination=/\/(?:jobs?|careers?|positions?|openings?|vacancies|ilan|p)\/[^/]+|(?:workable\.com|breezy\.hr|lever\.co|greenhouse\.io|ashbyhq\.com)\//i;
const opening=/\b(?:hiring|recruiting|apply now|job openings?|job|vacancy|apply to position)\b|iş ilanı|başvur|arıyoruz/iu;
const rejected=/no longer accepting|position (?:is )?(?:closed|filled)|applications? (?:are )?closed|job (?:is )?expired|başvurular sona erdi|ilan kapandı/iu;
const external=/(?:\bagenc(?:ies|y)\b|external (?:marketing |digital |growth |media )?(?:partners?|vendors?|providers?)|outsourced marketing|ajans(?:lar[ıi]?|[ıil]|larla|la)?|dış hizmet sağlayıcı)/iu;
const select=/\b(?:evaluat(?:e|ing)|select(?:ing|ion)?|sourc(?:e|ing)|appoint|procure|shortlist|onboard|vet|hire|tender|rfp)\b|seçim|seçmek|değerlendir|tedarik/iu;
const manage=/\b(?:manag(?:e|ing|ement)|oversee|coordinat(?:e|ing)|supervise|work with|partner with|accountable)\b|yönet|koordin|birlikte çalış/iu;
const negative=/not a (?:good )?fit if|not (?:a )?fit for|no (?:external |marketing )?agenc|(?:not|never|without|avoid|don.t|won.t|stop|reduce|less|instead of|rather than|away from|move off|in.house).{0,60}(?:outsource|outsourcing|agenc|external partner)|(?:agency|agencies).{0,40}(?:not welcome|in.house|not needed|not required)|ajans.{0,45}(?:istemiyor|çalışmıyor|devretme|içeri al)|dış kaynak kullanm/iu;
export function jobTitle(row) {
  return role.test(row.title) && senior.test(row.title) &&
    (opening.test(row.title+' '+trim(row.content,170)) || destination.test(row.url||'') ||
      /\b(?:jobs|careers)\b|iş ilanı/i.test(row.title));
}
// A hiring company may name its consumer brand in a dedicated section after
// a platform login notice. Only accept the subject, never arbitrary mentions.
export function brandSection(row,company) {
  if (!jobTitle(row)) return '';
  const text=trim(plain(row.content),1800).split(/similar jobs|other open positions|related jobs|people also viewed|benzer ilanlar/iu)[0];
  const quote=text.match(/\b(?:brand description|about (?:the|our) brand|company description|marka hakkında|marka tanımı)\s*[:#–-]*\s*([\p{L}\p{N} &.'’+,®™“”"\/-]{3,48}?)\s+(?:is|was|has|operates|sells|offers|provides|builds|designs|üretir|sunar|olarak)\b/iu);
  if (!quote || key(quote[1]).length<4 || (company && key(company)!==key(quote[1]))) return '';
  if (/\b(?:our client|recruiting for|on behalf of|rivals?|competitors?|alternatives to|compared to)\b|müşterimiz|rakipleri/iu.test(text.slice(0,quote.index))) return '';
  return text.slice(quote.index+quote[0].indexOf(quote[1]));
}

export function jobEvidence(row,company,body='') {
  if (!jobTitle(row) && !(role.test(row.title) && opening.test(row.title+' '+trim(row.content,180)))) return;
  if (!key(row.title).includes(key(company)) && !brandSection(row,company)) return;
  const page=trim(plain(body),20000);
  const identity=key(page.slice(0,3500)).includes(key(company));
  const text=trim([row.title,row.content,identity?page:''].join(' · '),22500)
    .split(/similar jobs|other open positions|related jobs|people also viewed|benzer ilanlar/iu)[0];
  if (rejected.test(text)) return {type:'closed',fact:trim(text.match(rejected)[0])};
  let found;
  for (const hit of text.matchAll(new RegExp(external.source,'giu'))) {
    const before=text.slice(Math.max(0,hit.index-120),hit.index);
    const after=text.slice(hit.index+hit[0].length,hit.index+hit[0].length+90);
    const left=before.split(/[.!?;·]/).at(-1);
    const right=after.split(/[.!?;·]/)[0];
    const fact=trim((left.length>94?'…'+left.slice(-93):left)+hit[0]+right.slice(0,48),165);
    if (negative.test(before+hit[0]+after)) return {type:'against',fact:trim(before.slice(-110)+hit[0]+after.slice(0,28),165)};
    const clause=left+hit[0]+right;
    if (/recruit(?:ing|ment)|staffing|job placement|experience (?:at|in|with)\b|years? of experience|işe alım/iu.test(clause)) continue;
    if (select.test(clause)) found={type:'select',fact};
    else if (manage.test(clause) && found?.type!=='select') {
      const experience=/\bexperience\b|deneyim/iu.test(clause);
      if (!found || !experience) found={type:experience?'experience':'manage',fact};
    }
  }
  return found;
}

// Only use a single, matching JobPosting. Never borrow another vacancy's duties.
export function postingText(row,company,page) {
  if (typeof page==='string') return page;
  if (page?.expired) return company+' · Job expired';
  if (!page?.role) return page?.text || '';
  const {employer,title,body}=page.role;
  if (!key(title) || !key(row.title).includes(key(title)) || key(company)!==key(employer)) return '';
  return trim(employer+' '+title+' '+plain(body).replace(/<[^>]*>/g,' '),20000);
}
