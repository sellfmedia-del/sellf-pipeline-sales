// The publishable/anon key is intentionally public; RLS protects Travis rows.
const client = window.supabase.createClient(
  'https://gxngmqewskhrbxqmnpps.supabase.co',
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imd4bmdtcWV3c2tocmJ4cW1ucHBzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzc5NzI0ODYsImV4cCI6MjA5MzU0ODQ4Nn0.SuFoGMZFzD_Rc-FZkg1OQDZqQE_8v1H51BDYvg4LRW0'
);

const demo = false;
const view = { spaces: [], columns: [], leads: [], research: [], evidence: [], interactions: [], activeSpace: null, openLead: null, role: null };
const $ = id => document.getElementById(id);
const state = (message, error = false) => { $('travis-state').textContent = message; $('travis-state').classList.toggle('error', error); };
const make = (tag, className, content) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content != null) node.textContent = content;
  return node;
};

async function loadTravis() {
  const { data: sessionData } = await client.auth.getSession();
  if (!sessionData.session) { location.replace('/'); return; }
  const member = await client.from('travis_members').select('role').eq('user_id', sessionData.session.user.id).maybeSingle();
  if (member.error || !member.data) { state('Intent Motoru erişimi tanımlı değil', true); $('travis-run').disabled = true; return; }
  const [spaces, columns, leads, research, evidence, interactions] = await Promise.all([
    client.from('travis_spaces').select('*'),
    client.from('travis_columns').select('*').order('sort_order'),
    client.from('travis_leads').select('*'),
    client.from('travis_research').select('*'),
    client.from('travis_evidence').select('*'),
    client.from('travis_interactions').select('*').order('created_at', { ascending: false })
  ]);
  const failed = [spaces, columns, leads, research, evidence, interactions].find(x => x.error);
  if (failed) { state('Veri yüklenemedi: ' + failed.error.message, true); return; }
  Object.assign(view, { spaces: spaces.data, columns: columns.data, leads: leads.data, role: member.data.role,
    research: research.data, evidence: evidence.data, interactions: interactions.data });
  if (!view.spaces.some(s => s.id === view.activeSpace)) view.activeSpace = view.spaces[0]?.id || null;
  render();
  state('Hazır');
}

function render() {
  const evidenceIds=new Set(view.evidence.map(e=>e.lead_id));
  const readyManual=new Set(view.research.filter(r=>manualInfo(r) && evidenceIds.has(r.lead_id)).map(r=>r.lead_id));
  const visible=view.leads.filter(l=>l.review_status!=='rejected' &&
    (readyManual.has(l.id) || !(l.source_run_id && l.contact_status==='incomplete' && !l.contacts?.length)));
  const sidebar = $('travis-spaces'); sidebar.replaceChildren();
  view.spaces.forEach(space => {
    const row = make('button', 'sidebar-space' + (space.id === view.activeSpace ? ' active' : ''));
    row.type = 'button';
    row.style.width = 'calc(100% - 8px)';
    const dot = make('span', 'sp-dot'); dot.style.background = space.color || '#378ADD';
    row.append(dot, make('span', 'sp-name', space.name), make('span', 'sp-count', String(visible.filter(l => l.space_id === space.id).length)));
    row.onclick = () => { view.activeSpace = space.id; render(); };
    sidebar.append(row);
  });
  $('travis-title').textContent = view.spaces.find(s => s.id === view.activeSpace)?.name || 'Intent Motoru';
  const leads = visible.filter(l => l.space_id === view.activeSpace);
  const rejectedCount = view.leads.filter(l => l.space_id === view.activeSpace && l.review_status === 'rejected').length;
  $('travis-rejected').hidden = rejectedCount === 0;
  $('travis-rejected').textContent = `Reddedilenler (${rejectedCount})`;
  $('travis-count').textContent = leads.length + ' intent';
  const board = $('travis-board'); board.replaceChildren();
  view.columns.filter(c => c.space_id === view.activeSpace).forEach(column => {
    const wrapper = make('div', 'column');
    const head = make('div', 'col-header');
    const titleRow = make('div', 'col-title-row');
    const dot = make('span', 'col-dot'); dot.style.background = column.dot || '#378ADD';
    titleRow.append(dot, make('span', 'col-title', column.title));
    head.append(titleRow, make('span', 'col-count', String(leads.filter(l => l.col_id === column.id).length)));
    const cards = make('div', 'col-cards');
    wrapper.append(head, cards);
    cards.ondragover = event => event.preventDefault();
    cards.ondrop = async event => {
      event.preventDefault();
      const id = event.dataTransfer.getData('text/plain');
      const lead = leads.find(l => l.id === id);
      if (!lead || lead.col_id === column.id || lead.review_status === 'pending' || lead.review_status === 'rejected') return;
      const { error } = await client.from('travis_leads').update({ col_id: column.id, last_contact: Date.now() }).eq('id', id);
      if (error) state(error.message, true); else { lead.col_id = column.id; render(); }
    };
    leads.filter(l => l.col_id === column.id).forEach(lead => {
      const card = make('button', 'card'); card.type = 'button'; card.style.textAlign = 'left'; card.style.width = '100%';
      card.draggable = true;
      card.ondragstart = event => event.dataTransfer.setData('text/plain', lead.id);
      const top = make('div', 'card-header');
      const names = make('div', '');
      names.append(make('div', 'card-name', lead.name || lead.company), make('div', 'card-company', lead.company));
      top.append(names, make('div', 'card-avatar', (lead.company || '?').slice(0, 1).toUpperCase()));
      card.append(top, make('div', 'card-date', lead.country || ''));
      if (lead.review_status === 'pending' && readyManual.has(lead.id)) card.append(make('div','card-value','Manuel inceleme · Onay bekliyor'));
      else if (lead.review_status === 'pending') card.append(make('div', 'card-value', 'Onay bekliyor' + (lead.contact_status === 'incomplete' ? ' · Kontak eksik' : '')));
      const info = view.research.find(r => r.lead_id === lead.id);
      const manual=manualInfo(info);
      if (manual && Number.isInteger(manual.intent)) card.append(make('div','intent-score','Fırsat '+manual.opportunity+' · Niyet '+manual.intent));
      const score = metadata(info)?.score;
      if (score) card.append(make('div','intent-score',score+' / 100'));
      if (info?.timing_reason) card.append(make('div', 'card-value', info.timing_reason.slice(0, 95)));
      card.onclick = () => openLead(lead.id);
      cards.append(card);
    });
    board.append(wrapper);
  });
}

function section(parent, title, value) {
  const box = make('section', 'travis-section');
  box.append(make('h3', '', title), make('p', '', value || 'Henüz bilgi yok.'));
  parent.append(box);
  return box;
}
function openRejectedArchive() {
  const items = view.leads.filter(l => l.space_id === view.activeSpace && l.review_status === 'rejected');
  const modal = $('travis-modal'); modal.replaceChildren();
  const head = make('div', 'modal-head');
  const title = make('div', 'modal-name', 'Reddedilen intentler');
  const close = make('button', 'modal-close', '×'); close.type = 'button'; close.onclick = closeLead;
  head.append(title, close);
  const list = make('div', 'travis-archive');
  items.forEach(lead => {
    const row = make('button', 'travis-archive-row'); row.type = 'button';
    row.append(make('strong', '', lead.company), make('span', '', lead.review_reason || 'Ret nedeni belirtilmemiş'));
    row.onclick = () => openLead(lead.id);
    list.append(row);
  });
  modal.append(head, list);
  $('travis-overlay').classList.add('open');
}
$('travis-rejected').onclick = openRejectedArchive;

async function deleteLeadPermanently(lead, button) {
  if (view.role !== 'owner') return;
  if (!window.confirm(`“${lead.company}” intent kartı ve tüm ilişkili araştırma, kaynak ve görüşme kayıtları Supabase’den kalıcı olarak silinecek. Bu işlem geri alınamaz. Devam edilsin mi?`)) return;
  button.disabled = true;
  const { data, error } = await client.from('travis_leads').delete()
    .eq('id', lead.id).eq('space_id', lead.space_id).select('id');
  if (error || data?.length !== 1) {
    state(error?.message || 'Kart silinemedi. Yetkinizi veya kayıt durumunu kontrol edin.', true);
    button.disabled = false;
    return;
  }
  closeLead();
  await loadTravis();
  state('Intent kartı ve bağlı kayıtları kalıcı olarak silindi.');
}
const lookingUp = new Set();
const contactResults = new Map();
function contactSection(lead) {
  const id = lead.id;
  const contacts = make('section', 'travis-section apollo-contacts'); contacts.append(make('h3', '', 'Contacts · Karar alıcılar'));
  (lead.contacts || []).forEach(c => {
    const row = make('p', '', [c.name, c.role, c.email ? c.email + ' (' + (c.verification || 'doğrulanmadı') + ')' : 'LinkedIn profili'].filter(Boolean).join(' · '));
    try {
      const url = new URL(c.source_url);
      if (['https:', 'http:'].includes(url.protocol)) {
        const link = make('a', 'travis-source', c.kind === 'linkedin' ? 'Profili aç' : 'Kaynağı aç');
        link.href = url.href; link.target = '_blank'; link.rel = 'noopener noreferrer';
        row.append(' · ', link);
      }
    } catch { /* No source link for this contact. */ }
    contacts.append(row);
  });
  if (!(lead.contacts || []).length) contacts.append(make('p', '', 'Henüz doğrulanmış kişi yok.'));
  if (lead.review_status === 'approved' && (demo || ['owner','editor'].includes(view.role))) {
    const ready = Boolean(lead.domain && ['TR','UK','US'].includes(lead.country));
    const button = make('button','btn btn-primary apollo-find','Apollo ile karar alıcı e-postası bul');
    button.type = 'button';
    button.disabled = !ready || lookingUp.has(id);
    const status = make('p','apollo-status', !ready ? 'Arama için marka alan adı ve ülke gerekli.' :
      lookingUp.has(id) ? 'Apollo aranıyor…' : contactResults.get(id) ||
      (demo ? 'Örnek arama · Kredi kullanılmaz.' : 'Önce kayıtlı kişiler aranır. Onayla en fazla 2 yeni kişi sorgulanır. Apollo paket kredileri ayrıdır.'));
    status.setAttribute('role','status');
    button.onclick = async () => {
      if (lookingUp.has(id) || !ready) return;
      if (!demo && !window.confirm(lead.company+' için önce kayıtlı kişilere bakılacak. Gerekirse en fazla 2 yeni kişi için Apollo paket kredisi kullanılacak. E-posta gönderilmez. Devam edilsin mi?')) return;
      lookingUp.add(id); button.disabled = true;
      status.textContent = 'Apollo aranıyor…';
      try {
        let result;
        if (demo) {
          const email = 'deniz@'+lead.domain;
          const additions = lead.contacts.some(c=>c.email===email) ? [] :
            [{name:'Deniz Demo',email,role:'Head of Growth',verification:'Örnek veri'}];
          result = {added:additions.length,contacts:[...lead.contacts,...additions],matches:0,complete:true};
        } else {
          const {data} = await client.auth.getSession();
          if (!data.session) throw Error('Oturumunuzu yenileyin.');
          const response = await fetch('/api/travis-run',{method:'POST',
            headers:{'Content-Type':'application/json',Authorization:'Bearer '+data.session.access_token},
            body:JSON.stringify({action:'find_decision_makers',confirm_credit_use:true,
              country:lead.country,space_id:lead.space_id,lead_id:id})});
          result = await response.json();
          if (!response.ok) throw Error(result.error || 'Apollo araması tamamlanamadı.');
        }
        const current = view.leads.find(item=>item.id===id);
        if (current) {
          current.contacts = result.contacts;
          current.contact_status = result.complete ? 'complete' : 'incomplete';
        }
        contactResults.set(id,(result.added ? result.added+' yeni e-posta eklendi.' : 'Yeni doğrulanmış e-posta bulunamadı.')+
          (demo ? ' Örnek veri, kredi kullanılmadı.' : ' Yeni kişi sorgusu '+result.matches+'.')+
          (result.partial ? ' Aramanın bir bölümü tamamlanamadı.' : ''));
      } catch (error) {
        contactResults.set(id,error.message || 'Arama tamamlanamadı.');
      } finally {
        lookingUp.delete(id);
        if (view.openLead === id) {
          // Refresh just this section so unsaved notes and scroll position survive.
          const current = view.leads.find(item=>item.id===id);
          const box = $('travis-modal').querySelector('.apollo-contacts');
          if (box && current) box.replaceWith(contactSection(current));
        }
      }
    };
    contacts.append(button,status);
  }
  return contacts;
}
function openLead(id) {
  view.openLead = id;
  const lead = view.leads.find(l => l.id === id), info = view.research.find(r => r.lead_id === id);
  if (!lead) return;
  const modal = $('travis-modal'); modal.replaceChildren();
  const head = make('div', 'modal-head');
  const close = make('button', 'modal-close', '×'); close.type = 'button'; close.onclick = closeLead;
  const labels = make('div', '');
  labels.append(make('div', 'modal-name', lead.name || lead.company), make('div', 'modal-company', [lead.company, lead.country].filter(Boolean).join(' · ')));
  head.append(make('div', 'modal-icon', (lead.company || '?').slice(0, 1).toUpperCase()), labels, close);
  const body = make('div', 'travis-detail');
  const left = make('div', ''), right = make('div', '');
  const manual=manualInfo(info);
  if (manual) {
    section(left,lead.review_status==='approved'?'Manuel onaylandı':'Manuel inceleme',
      'Otomatik doğrulama tamamlanmadı. '+(manual.risk || ''));
    section(left,'Kontrol edilecek alan adı',lead.domain);
    if (Number.isInteger(manual.intent)) section(left,'Puanlar','Ticari fırsat '+manual.opportunity+'/100 · Hizmet alım niyeti '+manual.intent+'/100');
  }
  section(left, 'Geliştirme · Erken sinyal', info?.signal_summary);
  section(left, 'Neden Sellf?', info?.fit_reason);
  section(left, 'Neden şimdi?', info?.timing_reason);
  section(left, 'Satış hipotezi', info?.hypothesis);
  const details=metadata(info);
  if (details) {
    section(left,'Fırsat puanı · '+details.score+'/100','Sinyal '+details.points[0]+'/30 · İhtiyaç '+details.points[1]+'/25 · Bütçe '+details.points[2]+'/20 · Zaman '+details.points[3]+'/15 · Uyum '+details.points[4]+'/10');
    if (details.corroborated) section(left,'Çapraz doğrulama','İki farklı kaynakta farklı gelişmeler doğrulandı.');
    if (details.discovery) {
      section(left,'Marka kaynağı',details.discovery.kind+(details.discovery.date?' · '+details.discovery.date:''));
      sourceLink(left,details.discovery);
    }
    if (details.siteFindings?.length) {
      section(left,'Site denetimi',(details.observedAt||'').slice(0,10)+' · '+details.siteFindings.join(' · '));
    }
    section(left,'Kapasite tahmini',details.capacity);
    section(left,'Karşı görüş',details.risk);
    section(left,'İlk temas · '+details.role,details.approach);
  }
  const sources = make('section', 'travis-section'); sources.append(make('h3', '', manual?'İncelenecek kaynaklar':'Doğrulanan kaynaklar'));
  view.evidence.filter(e => e.lead_id === id).forEach(e => {
    try {
      const url = new URL(e.url);
      if (!['http:', 'https:'].includes(url.protocol)) return;
      const a = make('a', 'travis-source', e.title || url.hostname);
      a.href = url.href; a.target = '_blank'; a.rel = 'noopener noreferrer';
      sources.append(a, make('p', '', e.fact || ''));
    } catch { /* Ignore malformed URLs. */ }
  });
  if (!sources.querySelector('a')) sources.append(make('p', '', 'Kaynak kaydı bulunamadı.'));
  left.append(sources);
  right.append(contactSection(lead));
  if (demo) {
    if (lead.review_status === 'pending') {
      const approve = make('button','btn','Örnek kartı onayla');
      approve.type='button';
      approve.onclick=()=>{lead.review_status='approved';render();openLead(id);};
      right.append(approve);
    }
    right.append(make('p','travis-hint','Örnek kart · Kayıt ve gönderim kapalı.'));
    body.append(left,right); modal.append(head,body);
    $('travis-overlay').classList.add('open');
    return;
  }

  const columns = view.columns.filter(c => c.space_id === lead.space_id);
  if (lead.review_status === 'pending') {
    const review = make('section', 'travis-section');
    review.append(make('h3', '', 'Intent değerlendirmesi'));
    const hint = make('p', '', manual?'Onaylamadan önce marka, alan adı, hedef pazar ve hizmet ihtiyacını kontrol edin. Onay tek başına Apollo kredisi kullanmaz.':lead.contact_status === 'incomplete' ?
      'İki uygun ve doğrulanmış karar alıcı henüz tamamlanmadı. Güçlü intent için alternatif iletişim kanalı gösterilir.' :
      'Kaynakları ve gerekçeyi inceleyip karar verin.');
    const approve = make('button', 'btn btn-primary', 'Onayla'); approve.type = 'button';
    approve.onclick = async () => {
      const { error } = await client.from('travis_leads').update({ review_status: 'approved' }).eq('id', id);
      if (error) { state(error.message, true); return; }
      lead.review_status = 'approved'; await loadTravis(); openLead(id);
    };
    const reason = make('textarea', 'travis-field'); reason.placeholder = 'Ret nedeni (zorunlu)…';
    const reject = make('button', 'btn', 'Reddet'); reject.type = 'button';
    reject.onclick = async () => {
      const value = reason.value.trim();
      if (!value) { state('Ret nedenini yazın.', true); reason.focus(); return; }
      const { error } = await client.from('travis_leads').update({ review_status: 'rejected', review_reason: value }).eq('id', id);
      if (error) { state(error.message, true); return; }
      closeLead(); await loadTravis(); state('Intent boarddan kaldırıldı; ret nedeni Supabase’de saklandı.');
    };
    review.append(hint, approve, reason, reject); right.append(review);
  } else if (lead.review_status === 'rejected') {
    section(right, 'Ret nedeni', lead.review_reason);
  }
  const statusBox = make('section', 'travis-section'); statusBox.append(make('h3', '', 'Durum'));
  const select = make('select', 'travis-field');
  columns.forEach(c => { const option = make('option', '', c.title); option.value = c.id; option.selected = c.id === lead.col_id; select.append(option); });
  select.disabled = lead.review_status === 'pending' || lead.review_status === 'rejected';
  select.onchange = async () => {
    const { error } = await client.from('travis_leads').update({ col_id: select.value, last_contact: Date.now() }).eq('id', id);
    if (error) { state(error.message, true); select.value = lead.col_id; return; }
    lead.col_id = select.value; render();
  };
  statusBox.append(select); right.append(statusBox);
  const notes = make('section', 'travis-section'); notes.append(make('h3', '', 'Senin notun'));
  const textarea = make('textarea', 'travis-field'); textarea.value = lead.notes || ''; textarea.placeholder = 'Bu şirketle ilgili değerlendirmen…';
  const saveNote = make('button', 'btn', 'Notu kaydet'); saveNote.type = 'button';
  saveNote.onclick = async () => {
    const { error } = await client.from('travis_leads').update({ notes: textarea.value }).eq('id', id);
    if (error) state(error.message, true); else { lead.notes = textarea.value; state('Not kaydedildi'); }
  };
  notes.append(textarea, saveNote); right.append(notes);
  const log = make('section', 'travis-section'); log.append(make('h3', '', 'Görüşme geçmişi'));
  const form = make('form', 'travis-form');
  const type = make('select', 'travis-field');
  ['E-posta', 'Arama', 'Toplantı', 'Takip', 'Teklif', 'Sözleşme', 'Sonuç'].forEach(v => { const o = make('option', '', v); o.value = v; type.append(o); });
  const note = make('textarea', 'travis-field'); note.required = true; note.placeholder = 'Görüşme notu veya sonuç…';
  const submit = make('button', 'btn btn-primary', 'Görüşme ekle'); submit.type = 'submit';
  form.append(type, note, submit);
  form.onsubmit = async ev => {
    ev.preventDefault();
    const { data: auth } = await client.auth.getUser();
    const { error } = await client.from('travis_interactions').insert({
      lead_id: id, user_id: auth.user.id, type: type.value, note: note.value.trim(), occurred_at: new Date().toISOString()
    });
    if (error) { state(error.message, true); return; }
    note.value = ''; await loadTravis(); openLead(id);
  };
  log.append(form);
  view.interactions.filter(i => i.lead_id === id).forEach(i => {
    const entry = make('div', 'travis-event');
    entry.append(make('div', 'travis-tag', i.type + ' · ' + new Date(i.occurred_at).toLocaleDateString('tr-TR')), make('p', '', i.note));
    log.append(entry);
  });
  right.append(log);
  body.append(left, right); modal.append(head, body);
  if (view.role === 'owner') {
    const footer = make('div', 'modal-footer-bar');
    const remove = make('button', 'del-lead-btn', 'Kalıcı olarak sil'); remove.type = 'button';
    remove.onclick = () => deleteLeadPermanently(lead, remove);
    footer.append(remove); modal.append(footer);
  }
  $('travis-overlay').classList.add('open');
}
function closeLead() { $('travis-overlay').classList.remove('open'); view.openLead = null; }
$('travis-overlay').onclick = ev => { if (ev.target === $('travis-overlay')) closeLead(); };

$('travis-run').onclick = async () => {
  const country = $('travis-country').value;
  if (!['TR', 'UK', 'US'].includes(country)) { state('Önce arama ülkesini seçin.', true); $('travis-country').focus(); return; }
  const button = $('travis-run'); button.disabled = true; $('travis-country').disabled = true;
  state($('travis-country').selectedOptions[0].textContent + ' için araştırma başlıyor…');
  try {
    $('run-detail').hidden=true;
    $('run-result').textContent='Hedef markalar belirleniyor…';
    $('budget').textContent='Araştırma sınırı 10 TL';
    if (demo) {
      const data=await (await fetch('/api/travis-run?sample='+country)).json();
      Object.assign(view,data.view);
      render(); showReport(data.result);
      return;
    }
    const space=view.activeSpace;
    const call=async body=>{
      const {data:auth}=await client.auth.getSession();
      const response=await fetch('/api/travis-run',{method:'POST',
        headers:{'Content-Type':'application/json', Authorization:'Bearer '+auth.session.access_token},
        body:JSON.stringify({space_id:space,country,...body})});
      const data=await response.json();
      if (!response.ok) throw Error(data.error||'Araştırma tamamlanamadı');
      return data;
    };
    const steps=['Ticari sinyal arama ve marka doğrulama','Site denetimi ve ihtiyaç araştırması','Fırsat puanlama','Karar alıcı doğrulama'];
    let result=await call({action:'start'});
    while (!result.completed) {
      state(steps[result.phase]+' · '+(result.phase+1)+'/4');
      $('budget').textContent='Ayrılan '+money(result.kurus)+' / 10 TL';
      $('run-result').textContent='Sekmeyi açık tutun. Kesilirse aynı ülkeyi seçerek devam edebilirsiniz.';
      result=await call({action:'step',run_id:result.run_id,phase:result.phase});
    }
    await loadTravis();
    showReport(result);
  } catch (error) {
    state('Araştırma durdu',true);
    $('run-result').textContent=error.message;
  } finally {
    button.disabled=false; $('travis-country').disabled=false;
  }
};

function manualInfo(info) {
  try {
    const value=JSON.parse(info?.verification||'null');
    return value?.version==='travis-manual-v1'?value:null;
  } catch { return null; }
}
function metadata(info) {
  try {
    const value=JSON.parse(info?.verification||'null');
    return value?.version==='travis-10-v1'?value:null;
  } catch { return null; }
}
const money=kurus=>(kurus/100).toFixed(2).replace('.',',')+' TL';
function sourceLink(parent,source) {
  try {
    const url=new URL(source.url);
    if (url.protocol!=='https:' || url.username || url.password) return;
    const link=make('a','travis-source',url.hostname);
    link.href=url.href; link.rel='noopener noreferrer'; link.target='_blank';
    parent.append(link);
  } catch {}
}
function showReport(r) {
  state(demo?'Örnek sonuç · Harcama yok':'Araştırma tamamlandı');
  $('budget').textContent='Ayrılan '+money(r.kurus)+' / 10 TL';
  const inspected=(r.audits||[]).reduce((n,a)=>n+a.pages,0);
  $('run-result').textContent=(inspected?inspected+' site sayfası · ':'')+r.source_count+(r.signalTrail?' eşleşen tarihli kaynak · ':Number.isInteger(r.researched)?' tarihli kaynak · ':' kaynak · ')+r.total_added+' yeni kart'+(r.manual_added?' ('+r.manual_added+' manuel inceleme)':'')+' · '+r.watch.length+' izleme · '+r.matches+' Apollo sorgusu';
  const box=$('run-lines'); box.replaceChildren();
  const line=s=>box.append(make('p','',s));
  line('Tutarlar kur payı dahil üst sınırdır. Apollo paket kredileri ayrıdır.');
  const labels={news:r.discovery?.signalFirst?'Talep ve ilan araması':r.discovery?'Marka keşfi':'Haber',direct:'Ek arama',linkedin:'LinkedIn',gemini:'Gemini',claude:'Claude',recheck:'Ek kanıt kontrolü'};
  line(Object.entries(r.reserved).map(([k,v])=>labels[k]+' '+money(v)).join(' · '));
  if (r.per_lead) line('Kart başına en fazla '+money(r.per_lead));
  for (const [source,n] of Object.entries(r.yield_by_source)) line((source==='site_audit'?'Site denetimi':source==='ad_library'?'Reklam ve site denetimi':source)+' · '+n+' kart');
  if (Number.isInteger(r.researched)) {
    line(r.shortlisted+' aday marka · '+r.verified+' doğrulanan site · '+r.researched+' araştırılan marka');
    line(r.signals+(r.signalTrail?' markayla doğrulanan gelişme · ':' güncel gelişme · ')+(r.discovery?.signalFirst && !r.discovery.sent ? 'Claude çağrılmadı' : Number.isInteger(r.discovery?.scored)?
      r.discovery.scored+' / '+(r.discovery.sent??r.researched)+' marka iki ayrı puan aldı':r.matched+' marka intent puanlamasına uygun'));
  } else if (Number.isInteger(r.signals)) line(r.signals+' olay başlığı · '+r.shortlisted+' ön aday · '+r.verified+' doğrulanan site');
  if (r.discovery) {
    const d=r.discovery;
    if (d.signalFirst) {
      if (d.focus) line('Sektör · '+d.focus+' · '+d.repeated+' tekrar ve '+d.lists+' ajans listesi elendi'+(d.fallback?' · Yedek sektör araması kullanıldı':''));
      line(d.sources+' kaynak kaydı · '+d.triggers+' güncel sinyal · '+d.market+' marka için pazar doğrulandı');
      line((d.eligible||0)+' marka ticari kanıt kontrolünü geçti · '+d.sent+' marka Claude’a gönderildi');
    } else {
    line(d.directories+' dizin kaydı · '+d.sources+' sektör ve arama kaynağı · '+d.ads+' tarihli reklam kaydı');
    line((d.selectedAds||0)+' reklam veren araştırıldı · '+(d.adReviews||0)+' marka reklam ve site bulgusuyla değerlendirmeye geçti');
    }
    if (Number.isInteger(d.backups)) line(d.backups+' yedek marka araştırıldı · '+d.remaining+' yedek bekliyor');
    if (d.searchPool) line('Ek arama sorgularında adı geçen marka sayısı '+(d.named||0)+' / '+d.searchPool);
    if (r.origins?.length) {
      const detail=make('details','');
      detail.append(make('summary','','Markaların kaynakları ve ekip büyüklüğü'));
      for(const origin of r.origins){
        const band=origin.size==='target'?'20–250 çalışan':origin.size==='small'?'20’den az çalışan':'Çalışan sayısı doğrulanamadı';
        detail.append(make('p','',[origin.company,origin.kind,origin.date,band].filter(Boolean).join(' · ')));
        sourceLink(detail,origin);
        if (origin.teamPage) sourceLink(detail,{url:origin.teamPage});
      }
      detail.append(make('p','','Reklam tarihi, dizindeki gözlem tarihidir. Bütçe ve hizmet alım niyeti ayrıca değerlendirilir.'));
      box.append(detail);
    }
  }
  if (r.signalTrail?.length) {
    const trail=make('details','');
    const duty={experience:'Ajans yönetimi deneyimi',select:'Dış ajans seçimi',manage:'Ajans yönetimi',against:'Dış hizmete karşı ifade',closed:'Kapalı ilan'};
    trail.append(make('summary','',r.signalTrail.length+' tarihli sinyal ve eleme nedenleri'));
    for (const row of r.signalTrail) {
      trail.append(make('p','',row.date+' · '+row.title));
      sourceLink(trail,row);
      if (row.job) trail.append(make('p','',duty[row.job.type]+' · '+row.job.fact));
      if (row.jobRead===false && !row.job) trail.append(make('p','','İlanın ayrıntıları doğrulanamadı. Yalnızca arama özeti mevcut.'));
      if (!row.buyers.length) trail.append(make('p','',row.scanned?'Model aday seçmedi':'Metin sınırı nedeniyle modele iletilmedi'));
      for (const name of row.buyers) {
        const verdict=r.commercial?.find(c=>c.company===name);
        const decision=r.decisions?.find(d=>d.company===name && d.url===row.url) ||
          r.decisions?.find(d=>d.company===name);
        const result=r.decisions?.some(d=>d.company===name && d.reason?.startsWith('Manuel inceleme'))?'Kart · Manuel inceleme':verdict?.status || (decision?decision.stage+' · '+decision.reason:'Ön aday');
        trail.append(make('p','',name+' · '+result));
      }
    }
    box.append(trail);
  }
  if (r.datedSources?.length) {
    const detail=make('details','');
    detail.append(make('summary','','Markalarla eşleşen tarihli kaynaklar ('+r.datedSources.length+')'));
    for (const row of r.datedSources) {
      detail.append(make('p','',[row.companies.join(', '),row.date,row.title].join(' · ')));
      sourceLink(detail,row);
    }
    box.append(detail);
  }
  if (r.commercial?.length && Number.isInteger(r.discovery?.scored)) {
    const detail=make('details','');
    detail.open=true;
    detail.append(make('summary','','Ticari değerlendirme · '+r.discovery.sent+' marka Claude’a iletildi · '+r.watch.length+' izleme'));
    detail.append(make('p','','İzleme için en az 70 fırsat puanı ve doğrulanmış ticari kanıt gerekir. Nitelikli kart için ayrıca en az 70 hizmet alım niyeti puanı, açık talep, kalite ve karar alıcı kontrolü gerekir. Manuel inceleme kartları bu koşulların tümünü karşılamaz.'));
    const origins=r.commercial.filter(c=>c.originProof);
    if (origins.length) detail.append(make('p','',origins.length+' markanın ABD kuruluş veya merkez bilgisi doğrulandı.'));
    const rank=c=>c.status.startsWith('Kart')?2:c.status==='İzleme'?1:0;
    for (const c of [...r.commercial].sort((a,b)=>rank(b)-rank(a)||(b.opportunity??-1)-(a.opportunity??-1))) {
      detail.append(make('strong','',[c.company,c.service,c.status].filter(Boolean).join(' · ')));
      if (Number.isInteger(c.intent)) detail.append(make('p','','Ticari fırsat '+c.opportunity+'/100 · Hizmet alım niyeti '+c.intent+'/100'));
      if (c.originProof) {
        detail.append(make('p','','ABD bağlantısı · '+(c.originProof.provider || 'Resmî site')+' · '+c.originProof.fact));
        sourceLink(detail,c.originProof);
      }
      for (const f of c.proofs || []) {
        const when=f.date || (c.observed?'Gözlem '+c.observed:'');
        detail.append(make('p','',[f.kind,when,f.fact].filter(Boolean).join(' · ')));
        sourceLink(detail,f);
      }
      for (const text of [c.why,c.timing && 'Zamanlama · '+c.timing,c.risk && 'Eksik kanıt veya risk · '+c.risk,c.reason])
        if (text) detail.append(make('p','',text));
      if (c.points) detail.append(make('p','','Kart kontrolü · '+['Niyet','İhtiyaç','Kapasite','Aciliyet','Uyum'].map((name,i)=>name+' '+c.points[i]+'/'+[30,25,20,15,10][i]).join(' · ')));
      detail.append(make('br',''));
    }
    box.append(detail);
  } else if (r.commercial?.length) {
    const detail=make('details','');
    const ideas=r.commercial.filter(c=>c.status==='Hipotez');
    const missing=r.commercial.filter(c=>c.status==='Yanıt doğrulanamadı').length;
    detail.open=!r.total_added;
    detail.append(make('summary','','Ticari değerlendirme · '+r.discovery.sent+' marka Claude’a iletildi · '+ideas.length+' hizmet hipotezi'));
    detail.append(make('p','','Hipotezler görüşme öncesi doğrulama gerektirir. Tek başına kart, izleme veya Apollo sorgusu oluşturmaz.'));
    if (missing) detail.append(make('p','',missing+' marka için model yanıtı doğrulanamadı.'));
    for (const c of [...ideas,...r.commercial.filter(c=>c.status!=='Hipotez')]) {
      detail.append(make('strong','',[c.company,c.service,c.status].filter(Boolean).join(' · ')));
      if (c.fact) detail.append(make('p','',[c.kind,c.date || c.observed,c.fact].filter(Boolean).join(' · ')));
      if (c.url) sourceLink(detail,c);
      for (const text of [c.reason,c.why,c.timing && 'Zamanlama · '+c.timing,c.risk && 'Doğrulanacak nokta · '+c.risk])
        if (text) detail.append(make('p','',text));
      detail.append(make('br',''));
    }
    box.append(detail);
  }
  if (r.checks?.length) {
    const detail=make('details','');
    detail.open=!r.total_added;
    detail.append(make('summary','',r.checks.length+' fırsat bulgusu · '+(r.discovery?.checksSent||0)+' ayrı kontrol için Claude’a iletildi'));
    detail.append(make('p','','Bu bulgular için hizmet alım niyeti doğrulanmadı. Kart veya izleme kaydı oluşturulmadı.'));
    for (const item of r.checks) {
      detail.append(make('p','',[item.company,item.service,item.observed,item.status].join(' · ')));
      detail.append(make('p','',item.fact));
      sourceLink(detail,item);
      if (item.question) detail.append(make('p','',item.question));
    }
    box.append(detail);
  }
  if (r.audits?.length) {
    const findings=r.audits.filter(a=>a.findings.length).length;
    line(findings+' markada site bulgusu · '+r.siteOnly+' marka haber olmadan değerlendirmeye geçti');
    const details=make('details','');
    details.append(make('summary','','Markalara göre site denetimi'));
    for (const a of r.audits) {
      const parts=[a.company,a.pages+' sayfa'];
      if (a.unavailable) parts.push(a.unavailable+' sayfa doğrulanamadı');
      if (a.campaign) parts.push(a.campaign);
      if (a.findings.length) parts.push(...a.findings);
      else parts.push(a.pages?'İncelenen örnekte belirgin sorun saptanmadı':'Denetim için veri yetersiz');
      if (a.tags.length) parts.push('Görülen etiketler '+a.tags.join(', '));
      details.append(make('p','',parts.join(' · ')));
    }
    details.append(make('p','','HTML örnekleri incelendi. Etiketler reklam harcamasını veya ölçümün çalıştığını kanıtlamaz.'));
    box.append(details);
  }
  if (r.coverage) {
    const c=r.coverage;
    line('Ajans arayışı '+c.agency+' · İş ilanı '+c.jobs+' · Yönetici '+c.leadership+' · Yatırım '+c.funding+' · Büyüme '+c.expansion);
    line('Birden fazla gelişmeyle doğrulanan aday '+r.corroborated);
  }
  for (const d of r.decisions || []) {
    const score=Number.isInteger(d.score)?' ('+d.score+'/100)':'';
    line(d.stage+' · '+d.company+score+' · '+d.reason);
  }
  for (const w of r.watch) line('İzleme · '+w.company+' ('+(Number.isInteger(w.intent)?
    'Fırsat '+w.score+'/100 · Niyet '+w.intent+'/100':w.score+'/100')+') · '+w.reason);
  if (r.unselected?.length) {
    const details=make('details','');
    details.append(make('summary','',r.unselected.length+' olay başlığı ön aday listesine girmedi'));
    for (const item of r.unselected) details.append(make('p','',(item.scanned?'Model seçmedi':'Metin sınırı')+' · '+item.title));
    box.append(details);
  }
  for (const message of new Set(r.warnings)) line(message);
  $('run-detail').hidden=false;
  $('run-detail').open=Boolean(r.warnings.length || !r.total_added);
}
if (demo) {
  document.querySelectorAll('.travis-switch').forEach(a=>a.remove());
  $('travis-run').textContent='Örnek taramayı göster';
  $('travis-title').textContent='Travis · Önizleme';
  $('run-result').textContent='Yalnızca örnek veriler kullanılır. Herhangi bir harcama yapılmaz.';
  state('Ülke seçin');
} else loadTravis();
