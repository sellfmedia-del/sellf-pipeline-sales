import { domainOf, key } from './quality.mjs';
import { excludedBuyer } from './signals.mjs';

const active = new Set();
function error(status, message) {
  return Object.assign(new Error(message), {status});
}

// Retain notes, legacy profile links and other contacts. A matching named
// profile may be upgraded with its first verified business email.
export function mergeContacts(existing, additions) {
  const merged = [...existing];
  let added = 0;
  for (const p of additions) {
    if (!p.email || p.verification !== 'apollo_verified') continue;
    if (merged.some(c => c.email?.toLowerCase() === p.email.toLowerCase())) continue;
    const i = merged.findIndex(c => key(c.name) === key(p.name) ||
      (p.source_url && c.source_url === p.source_url));
    if (i < 0) merged.push(p);
    else if (!merged[i].email) {
      const old = merged[i];
      merged[i] = { ...old, ...p, source_url:p.source_url || old.source_url, kind:'email' };
    } else continue;
    added++;
  }
  return { merged, added };
}

export async function enrichApproved(db, lookup, {id, country, space, role, confirmed}) {
  if (!['owner','editor'].includes(role)) throw error(403,'Travis için düzenleme yetkisi gerekli.');
  if (active.has(id)) throw error(409,'Bu kart için arama sürüyor.');
  active.add(id);
  try {
    const route = 'travis_leads?id=eq.' + encodeURIComponent(id) +
      '&space_id=eq.' + encodeURIComponent(space) + '&country=eq.' + country + '&review_status=eq.approved';
    const get = async () => (await db(route + '&select=id,company,domain,contacts,review_status,contact_status&limit=1'))[0];
    const lead = await get();
    if (lead?.review_status !== 'approved') throw error(409,'Sadece onaylı kartlarda arama yapılabilir.');
    const domain = domainOf(lead.domain);
    if (!/^(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,}$/.test(domain) || excludedBuyer(lead.company,domain))
      throw error(422,'Uygun marka veya resmî alan adı doğrulanamadı.');
    const usage = { matches:0 };
    const items = await lookup({domain, country, required:2, existing:lead.contacts || [], manual:true},
      usage, !confirmed);
    const latest = await get();
    if (latest?.review_status !== 'approved' || latest.domain !== lead.domain || latest.company !== lead.company)
      throw error(409,'Kart değişti. Yeniden açın.');
    const prior = latest.contacts || [];
    const {merged,added} = mergeContacts(prior, items);
    const verified = merged.filter(c => c.email && c.kind !== 'general' &&
      ['apollo_verified','apollo_waterfall_verified'].includes(c.verification));
    const complete = latest.contact_status === 'complete' || verified.length >= 2;
    if (added) {
      // Guard against a concurrent append or change in approval/domain.
      const size = '&contacts->' + prior.length + '=is.null' +
        (prior.length ? '&contacts->' + (prior.length-1) + '=not.is.null' : '');
      const saved = await db(route + '&domain=eq.' + encodeURIComponent(lead.domain) + size + '&select=id', {
        method:'PATCH', body:{contacts:merged,contact_status:complete?'complete':'incomplete'}
      });
      if (saved.length !== 1) throw error(409,'Kart değişti. Yeniden açın.');
    }
    return {contacts:merged, added, complete, matches:usage.matches, partial:!!usage.partial};
  } finally {
    active.delete(id);
  }
}
