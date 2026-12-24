import {originClaim} from './origin.cjs';
import {canonical, key, trim} from './source-text.mjs';

// A location belongs to the buyer only when the subject and a foundation or
// headquarters statement occur together. URL, shipping and retailer lists do
// not establish origin. Retain the original text, never a generated paraphrase.
const location=/\b(?:founded|headquartered|based|established|headquarters(?: (?:is|are|located|is located|are located|are based|is based))?)\s+(?:in (?:18|19|20)\d\d\s+)?in\s+|\b(?:U\.?S\.?|United States|American)[- ](?:based|founded|headquartered|brand|company|manufacturer|retailer)\b|\b[A-Z][a-z]+(?: [A-Z][a-z]+){0,2}-based\b/gi;
const ambiguous=/\b(?:not|never|formerly|unlike|retailers?|supplier|distributor|partner|client|competing|competitor|customer|stockist|fulfillment|warehouse|subsidiary|branch|regional|ships?|shipping|delivery|made in|designed in)\b/i;
const firstPerson=/\b(?:we (?:are|were|are now)|our (?:company|brand|global|corporate)|our|we're|we’re)\s*$/i;
function knownPlace(marker,tail) {
  if (!/in\s+$/i.test(marker)) return originClaim(marker);
  const place=tail.slice(marker.length);
  if (/^(?:the )?(?:U\.?S\.?A?|United States|America)\b/i.test(place)) return true;
  // Permit "in Miami, Florida", but do not borrow a location from the
  // next clause or a partner's address.
  const parts=place.split(/[;!?]|\.\s|\b(?:and|but|with|while|where|our|before|after)\b/i,1)[0].split(',',2);
  return parts.some(value=>originClaim('based in '+value.trim()));
}
export function hasUSStatement(text) {
  return !!text && Array.from(text.matchAll(location)).some(m=>knownPlace(m[0],text.slice(m.index,m.index+115)));
}

export function usEvidence(company,domain,url,source) {
  const href=canonical(url);
  if (!href || !company || !domain) return;
  const host=new URL(href).hostname;
  if (host!==domain && !host.endsWith('.'+domain)) return;
  const text=trim(source,100000);
  const name=company.toLowerCase();
  const firstParty=key(text.slice(0,4200)).includes(key(company));
  const about=/\/(?:about(?:-us)?|our-story|our-history|our-company|who-we-are)(?:\/|$)/i.test(new URL(href).pathname);
  for (const match of text.matchAll(location)) {
    const pos=match.index;
    const left=text.slice(Math.max(0,pos-105),pos);
    const right=text.slice(pos,pos+115);
    if (!knownPlace(match[0],right)) continue;
    const start=left.toLowerCase().lastIndexOf(name);
    const prefix=start<0?'':left.slice(start+name.length);
    const named=start>=0 && !/[\p{L}\p{N}]/u.test(left[start-1]||'') &&
      /^(?:[ ,:–—|'-]|\b(?:was|is|an?|the|has|been|proudly|originally|company|brand|shop|products|global|corporate|our|and|now|inc|llc|s)\b)*$/i.test(prefix);
    const we=firstParty && firstPerson.test(left) && !ambiguous.test(left.split(/[.!?]/).at(-1));
    const reverse=right.slice(match[0].length).toLowerCase().indexOf(name);
    const followed=reverse>=0 && reverse<58 && !/[\p{L}\p{N}]/u.test(right[match[0].length+reverse+name.length]||'') && /^(?:[ ,:-]|\b(?:an?|the|brand|company|retailer|manufacturer|in|is|was|of)\b)*$/i.test(right.slice(match[0].length,match[0].length+reverse));
    const introduction=about && firstParty && /(?:^|[.!?]\s+|our story\s+|about us\s+)$/i.test(left) &&
      /^(?:founded|established|headquartered)/i.test(match[0]) && /^.{0,45},\s*(?:we\b|our\b)/i.test(right);
    if (!named && !we && !followed && !introduction) continue;
    const fact=trim((named?left.slice(start):we?left.match(firstPerson)[0]:'')+right,180).split(/(?<=[a-z])\.\s|[;!?]/)[0];
    if (ambiguous.test(fact.slice(0,fact.indexOf(match[0])+match[0].length)) ||
        /\b(?:not|unlike|our partner|competitor)\s*$/i.test(left.slice(0,start)) ||
        /\b(?:formerly|not|no longer)\b/i.test(prefix) ||
        /\b(?:Canada|UK|Europe|London|China|Australia|British Columbia|Ontario)\b/i.test(fact)) continue;
    if (fact.length>=12 && hasUSStatement(fact)) return {url:href,fact};
  }
}
