import {actionable, evidenceFor} from './brands.mjs';
import {canonical, fresh, trim} from './quality.mjs';
import {excludedBuyer, excludedSource} from './signals.mjs';
import {jobEvidence} from './job-evidence.mjs';

// Only the source-bound shortlist can enter human review. No raw search hits,
// fabricated verdicts, or upgrades to automatic qualification or contact lookup.
export function shortlistForReview(pool,events,country) {
  return pool.flatMap(({company,domain})=>{
    const rows=evidenceFor({company,domain},events).filter(actionable).slice(0,4);
    return rows.length ? [{company,domain,rows}] : [];
  });
}

export function manualCards(state,usage) {
  if (!state.manualReview || !state.signalFirst) return [];
  const cards=[];
  for (const buyer of state.pending || []) {
    const {company,domain}=buyer;
    if (buyer.excluded || excludedBuyer(company,domain)) continue;
    const assessment=usage.commercial?.find(c=>c.company===company);
    const decisions=usage.decisions.filter(d=>d.company===company);
    const rows=buyer.rows.filter(r=>{
      if (!canonical(r.url) || !fresh(r.published_date) || excludedSource(r,state.target_country) || !actionable(r)) return false;
      const job=usage.signalTrail?.find(s=>s.url===r.url && s.job?.company===company)?.job || jobEvidence(r,company);
      return !['closed','against'].includes(job?.type) &&
        !/\b(?:agency already appointed|request cancelled|tender cancelled|applications ended|no agencies|no longer seeking)\b/i.test(r.title+' '+r.content);
    });
    const row=rows.find(r=>r.url===assessment?.url) || rows[0];
    if (!row) continue;
    const trail=usage.signalTrail?.find(s=>s.url===row.url && s.job?.company===company);
    const reason=assessment?.reason || decisions.at(-1)?.reason || 'Hizmet ihtiyacı henüz doğrulanmadı.';
    const fact=trim([row.title,trail?.job?.fact || row.content].filter(Boolean).join(' · '),460);
    cards.push({manual:true,company,domain,country:state.target_country,source:row.source_type,
      signal:row.title || trim(row.content,140),why:assessment?.why || 'Kaynakta marka ile eşleşen güncel bir gelişme var.',
      timing:row.published_date+' · '+reason,need:assessment?.risk || 'Markayı, hedef pazarı ve dış hizmet ihtiyacını kontrol edin.',
      opportunity:assessment?.opportunity,intent:assessment?.intent,confidence:'medium',risk:reason,date:row.published_date,
      proof:[{url:row.url,title:row.title,fact}]});
  }
  return cards;
}
