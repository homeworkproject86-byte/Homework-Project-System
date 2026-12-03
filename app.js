const $=s=>document.querySelector(s), root=$('#app'), cfg=window.CONFIG, live=!!(cfg.url&&cfg.key);
const cat=['Publikasi Jurnal','Pendampingan Skripsi','Revisi Minor','Revisi Medium','Revisi Mayor'];
const stages={'Publikasi Jurnal':['Penerimaan dokumen','Pemeriksaan artikel','Pemilihan jurnal','Penyesuaian template','Persetujuan penulis','Submission','Editorial screening','Under review','Revisi reviewer','Resubmission','Accepted / LOA','Proofreading','Published'],'Pendampingan Skripsi':['Konsultasi kebutuhan','Konsultasi topik','Review proposal','Konsultasi metode','Review analisis data','Review naskah','Persiapan sidang','Finalisasi pendampingan'],'Revisi Minor':['Instruksi revisi','Penyuntingan','QA','Siap diserahkan'],'Revisi Medium':['Instruksi revisi','Review struktur','Penyuntingan','QA','Siap diserahkan'],'Revisi Mayor':['Instruksi revisi','Konsultasi substansi','Review struktur','Penyuntingan','QA','Siap diserahkan']};
const status=['Awaiting Payment','In Progress','Internal Review','Ready for Delivery','Completed','On Hold','Cancelled'];
const money=n=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(n||0);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uuid=()=>crypto.randomUUID(), today=()=>new Date().toISOString().slice(0,10);
let session=JSON.parse(sessionStorage.getItem('ak-session')||'null'), me=null, db={}, page='Dashboard', selected=null, tab='Overview';
const icon=(n='grid')=>'<svg class="ico" viewBox="0 0 24 24">'+({grid:'<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',folder:'<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',file:'<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v5h5M9 12h6m-6 4h6"/>',money:'<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18m-14 5h4"/>',user:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v6l4 2"/>',chat:'<path d="M4 4h16v12H9l-5 4z"/><path d="M8 9h8m-8 3h5"/>',check:'<rect x="4" y="4" width="16" height="16" rx="4"/><path d="m8 12 3 3 5-6"/>',plus:'<path d="M12 5v14M5 12h14"/>',menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',exit:'<path d="M10 4H4v16h6m4-13 5 5-5 5m5-5H9"/>',moon:'<path d="M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11z"/>'}[n]||'<circle cx="12" cy="12" r="8"/><path d="M8 12h8"/>')+'</svg>';
function toast(m){const t=$('#toast');t.textContent=m;t.style.display='block';clearTimeout(t.timer);t.timer=setTimeout(()=>t.style.display='none',3500)}
async function req(path, opts = {}) {
  const headers = {
    apikey: cfg.key,
    Authorization: 'Bearer ' + (session?.access_token || cfg.key),
    ...opts.headers
  };
  if (opts.body && !(opts.body instanceof Blob)) {
    headers['Content-Type'] = 'application/json';
  }
  const response = await fetch(cfg.url.replace(/\/$/, '') + path, {
    ...opts,
    headers
  });
  const raw = await response.text();
  let data = null;
  if (raw.trim()) {
    try {
      data = JSON.parse(raw);
    } catch {
      data = raw;
    }
  }
  if (!response.ok) {
    throw Error(data?.message || data?.msg || data?.error_description ||
      data?.error || (typeof data === 'string' && data.trim()) ||
      'Request gagal: HTTP ' + response.status);
  }
  return data;
}
function seed(){const a='demo-admin',c='demo-client',p='demo-p1',q='demo-p2',r='demo-p3';return {profiles:[{id:a,name:'Nestiara',email:'admin@demo.test',role:'admin'},{id:c,name:'Alya Pratama',email:'client@demo.test',role:'client'}],projects:[{id:p,client_id:c,title:'Artikel Sistem Informasi UMKM',category:cat[0],total:3000000,status:'In Progress',progress:65,deadline:'2026-12-18',notes:'Pendampingan submission dan review editorial.'},{id:q,client_id:c,title:'Konsultasi metodologi penelitian',category:cat[1],total:2000000,status:'Awaiting Payment',progress:0,deadline:'2026-12-22',notes:''},{id:r,client_id:c,title:'Penyuntingan artikel ilmiah',category:cat[3],total:850000,status:'Ready for Delivery',progress:100,deadline:'2026-12-08',notes:''}],payments:[{id:'pay1',project_id:p,stage:'initial',amount:3000000,status:'Verified'},{id:'pay2',project_id:q,stage:'initial',amount:1200000,status:'Unpaid'},{id:'pay3',project_id:q,stage:'final',amount:800000,status:'Unpaid'},{id:'pay4',project_id:r,stage:'initial',amount:510000,status:'Verified'},{id:'pay5',project_id:r,stage:'final',amount:340000,status:'Unpaid'}],documents:[],revisions:[],messages:[],tasks:[],activity:[]}}
const tables=['profiles','projects','payments','documents','revisions','messages','tasks','activity'];
async function load(){if(live){const data=await Promise.all(tables.map(t=>req('/rest/v1/'+t+'?select=*',{cache:'no-store'})));db=Object.fromEntries(tables.map((t,i)=>[t,data[i]]));me=db.profiles.find(p=>p.id===session.user.id);if(!me)throw Error('Profil belum tersedia. Jalankan schema.sql dahulu.')}else{db=JSON.parse(localStorage.getItem('ak-demo')||'null')||seed();me=db.profiles.find(p=>p.id===session.id)}}
const admin=()=>me?.role==='admin', projects=()=>db.projects.filter(p=>admin()||p.client_id===me.id), belongs=p=>projects().some(x=>x.id===p), items=(t,p)=>db[t].filter(x=>p?x.project_id===p:belongs(x.project_id)), paid=(p,full=false)=>{const a=items('payments',p);return a.some(x=>x.stage==='initial'&&x.status==='Verified')&&(!full||(a.every(x=>x.status==='Verified')&&a.reduce((sum,x)=>sum+Number(x.amount),0)===Number(db.projects.find(x=>x.id===p)?.total)))}, person=id=>db.profiles.find(p=>p.id===id)?.name||'—';
function save(){localStorage.setItem('ak-demo',JSON.stringify(db))}
async function write(t,row,id,expectedProof){if(!live&&t==='projects'&&id&&row.completed_steps!==undefined){const n=projectSteps(db.projects.find(x=>x.id===id)).length;row.progress=Math.round(row.completed_steps*100/n);row.stage=Math.min(row.completed_steps,n-1,12)}if(live){const result=await req('/rest/v1/'+t+(id?'?id=eq.'+encodeURIComponent(id)+(expectedProof?'&proof_path=eq.'+encodeURIComponent(expectedProof)+'&status=eq.Waiting%20Verification':''):''),{method:id?'PATCH':'POST',headers:{Prefer:'return=representation'},body:JSON.stringify(row)});if(!Array.isArray(result)||!result.length)throw Error('Perubahan tidak tersimpan. Periksa hak akses dan data.')}else{if(id){const target=db[t].find(x=>x.id===id);Object.assign(target,row);if(t==='payments'&&row.status==='Verified'&&target.stage==='initial'){const project=db.projects.find(p=>p.id===target.project_id);if(project?.status==='Awaiting Payment'&&!project.archived_at)project.status='In Progress';}}else{row.id=row.id||uuid();row.created_at=new Date().toISOString();db[t].push(row);if(t==='projects'){const initial=initialInvoiceAmount(row.total,row.payment_mode,row.payment_mode_value);db.payments.push({id:uuid(),project_id:row.id,stage:'initial',amount:initial,status:'Unpaid'});if(initial<row.total)db.payments.push({id:uuid(),project_id:row.id,stage:'final',amount:row.total-initial,status:'Unpaid'})}}db.activity.push({id:uuid(),project_id:row.project_id||id||row.id,description:t+' · '+(id?'UPDATE':'INSERT'),actor:me.id,created_at:new Date().toISOString()});save()}await load()}
function pill(s){return '<span class="pill '+(['Completed','Verified'].includes(s)?'good':/Awaiting|Unpaid|Waiting|Rejected/.test(s)?'warn':'')+'">'+esc(s)+'</span>'}
const bar=p=>'<div class="bar"><i style="width:'+Math.min(100,Math.max(0,Number(p)||0))+'%"></i></div>';
const empty=m=>'<div class="empty">'+esc(m)+'</div>';
const head=(title,desc,action='')=>'<div class="header"><div><h1>'+esc(title)+'</h1><p class="muted">'+esc(desc)+'</p></div>'+action+'</div>';
const button=(label,action,primary=false)=>'<button class="btn '+(primary?'primary':'')+'" data-action="'+esc(action)+'">'+esc(label)+'</button>';
const homeworkLogo = 'assets/homework-project-logo.png';
const brand='<div class="brand"><img class="brand-logo" src="'+homeworkLogo+'" alt="Logo Homework Project" width="64" height="64"><div>HWP System<small>ACADEMIC WORKSPACE</small></div></div>';
function enablePasswordEyes(container){
 const svg=shown=>'<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>'+(shown?'<path d="m3 3 18 18"/>':'')+'</svg>';
 container.querySelectorAll('input[type="password"]').forEach(field=>{
 const wrap=document.createElement('div');wrap.className='password-wrap';field.before(wrap);wrap.append(field);
 const b=document.createElement('button');b.type='button';b.className='password-eye';b.setAttribute('aria-label','Tampilkan password');b.setAttribute('aria-pressed','false');b.innerHTML=svg(false);wrap.append(b);
 b.addEventListener('click',()=>{const shown=field.type==='password';field.type=shown?'text':'password';b.setAttribute('aria-label',shown?'Sembunyikan password':'Tampilkan password');b.setAttribute('aria-pressed',String(shown));b.innerHTML=svg(shown);});
 });
}
function login(){root.innerHTML='<div class="login"><div class="card">'+brand+'<h1>Selamat datang.</h1><p class="muted" style="margin:8px 0 20px">Masuk ke workspace akademik Anda.</p>'+(live?'<form id="login"><label class="field">Username atau email<input name="identifier" type="text" autocomplete="username" required></label><label class="field">Password<input name="password" type="password" autocomplete="current-password" required></label><button class="btn primary" style="width:100%">Masuk</button></form>':'<div class="notice">Mode demo — data contoh tersimpan di browser, bukan Supabase.</div><div class="stack">'+button('Masuk demo Admin','demo-admin',true)+button('Masuk demo Client','demo-client')+'</div>')+'</div></div>';enablePasswordEyes(root);$('#login')?.addEventListener('submit',async e=>{e.preventDefault();try{const d=Object.fromEntries(new FormData(e.target));const identifier=d.identifier.trim();session=identifier.includes('@')?await req('/auth/v1/token?grant_type=password',{method:'POST',body:JSON.stringify({email:identifier,password:d.password})}):await req('/functions/v1/manage-clients',{method:'POST',body:JSON.stringify({action:'login',username:identifier,password:d.password})});sessionStorage.setItem('ak-session',JSON.stringify(session));await load();render()}catch(x){toast(x.message)}})}
const priorities=['Rendah','Normal','Tinggi','Mendesak'];
const menusA=[['Dashboard','grid'],['Proyek','folder',[['Kelola Proyek','check'],['All Projects','folder'],['Publication','file'],['Skripsi','file'],['Arsip Proyek','clock']]],['Operasional','check',[['Revisions','check'],['File Manager','folder'],['Tasks & QA','check'],['Calendar','clock']]],['Bisnis','money',[['Clients','user'],['Finance','money'],['Messages','chat']]],['Administrasi','grid',[['Reports','grid'],['Activity Log','clock'],['Settings','user']]]];
const menusC=[['Dashboard','grid'],['Proyek Saya','folder',[['My Projects','folder'],['Progress Tracking','clock'],['Arsip Saya','clock']]],['Layanan','file',[['My Documents','file'],['Revision Requests','check'],['Messages','chat']]],['Akun','user',[['Payments','money'],['My Profile','user']]]];
const transitions={
 'Awaiting Payment':['In Progress','On Hold','Cancelled'],
 'In Progress':['Internal Review','On Hold','Cancelled'],
 'Internal Review':['In Progress','Ready for Delivery','On Hold','Cancelled'],
 'Ready for Delivery':['Internal Review','Completed','On Hold'],
 'On Hold':['Awaiting Payment','In Progress','Cancelled'],
 'Completed':[], 'Cancelled':[]
};
function nextStatuses(p){
 if(p.archived_at)return [p.status];
 return [p.status,...(transitions[p.status]||[]).filter(x=>paid(p.id)||['Awaiting Payment','On Hold','Cancelled'].includes(x))];
}
function projectSteps(project){
 return project.checklist_tasks ?? stages[project.category] ?? [];
}

function canEditChecklist(project){
 return admin() && project && !project.archived_at && paid(project.id)
   && ['In Progress','Internal Review'].includes(project.status);
}

function stageChecklist(p){
 const steps = projectSteps(p);
 const count = p.completed_steps ?? 0;
 const editable = canEditChecklist(p);
 const add = editable && steps.length < 100 ? button('+ Tambah Task','checklist-add:'+p.id,true) : '';
 const legacy = p.completed_steps==null && p.progress>0
  ? '<p class="notice">Progres tercatat '+p.progress+'%. Riwayat centang belum tersedia.</p>' : '';
 const rows = steps.map((label,i)=>{
  const done = i < count;
  const first = done ? 0 : count;
  const last = done ? count-1 : steps.length-1;
  const controls = editable ? '<div class="checklist-controls">'
   +button('↑','checklist-move:'+p.id+':'+i+':'+(i-1)).replace('<button ','<button aria-label="Pindah ke atas" '+(i===first?'disabled ':''))
   +button('↓','checklist-move:'+p.id+':'+i+':'+(i+1)).replace('<button ','<button aria-label="Pindah ke bawah" '+(i===last?'disabled ':''))
   +'</div>' : '';
  const handle = editable && first<last
   ? '<span class="checklist-drag" draggable="true" title="Seret untuk mengatur urutan" aria-hidden="true">⠿</span>' : '';
  return '<div class="stage-item '+(done?'done':'')+'" data-checklist-row="'+i+'" data-project="'+esc(p.id)+'">'+handle
   +'<label class="checklist-stage-label"><input type="checkbox" data-stage="'+i+'" data-project="'+esc(p.id)+'" '
   +(done?'checked ':'')+(editable&&(i===count||i===count-1)?'':'disabled')+'>'
   +'<span><strong>'+esc(label)+'</strong><small>'+(done?'Selesai':i===count?'Tahapan berikutnya':'Menunggu tahapan sebelumnya')+'</small></span></label>'
   +controls+'</div>';
 }).join('');
 const hint = editable
  ? 'Seret task atau gunakan tombol panah dalam kelompok yang sama. Centang task secara berurutan.'
  : 'Checklist diperbarui oleh Admin saat proyek dikerjakan atau dalam review internal.';
 return '<section class="stage-checklist"><div class="row"><h3>Checklist tahapan pekerjaan</h3><div class="row">'
  +'<strong>'+count+' / '+steps.length+' selesai</strong>'+add+'</div></div>'+legacy
  +'<div class="stage-items">'+rows+'</div><p class="muted">'+hint+'</p></section>';
}

let checklistSaving = false;
async function saveProjectChecklist(project, updatedSteps, updatedCount){
 if(!canEditChecklist(project))throw Error('Checklist terkunci.');
 if(checklistSaving)throw Error('Tunggu hingga perubahan sebelumnya tersimpan.');
 const expectedSteps = projectSteps(project);
 const count = project.completed_steps ?? 0;
 checklistSaving = true;
 try{
  if(live){
   await req('/rest/v1/rpc/edit_project_checklist',{method:'POST',body:JSON.stringify({
    pid:project.id,expected_tasks:expectedSteps,expected_completed:count,
    replacement_tasks:updatedSteps,replacement_completed:updatedCount
   })});
   await load();
  }else{
   Object.assign(project,{checklist_tasks:updatedSteps,completed_steps:updatedCount,
    progress:Math.round(updatedCount*100/updatedSteps.length),stage:Math.min(updatedCount,updatedSteps.length-1,12)});
   save();
  }
 }finally{checklistSaving=false;}
}

async function moveChecklistTask(project, from, to){
 if(!canEditChecklist(project))throw Error('Checklist terkunci.');
 const steps = projectSteps(project);
 const count = project.completed_steps ?? 0;
 if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||to<0||from>=steps.length||to>=steps.length) return;
 if(from===to)return;
 if((from<count)!==(to<count))throw Error('Pindahkan task dalam kelompok yang sama agar centang tetap sesuai.');
 const reordered = [...steps];
 reordered.splice(to,0,reordered.splice(from,1)[0]);
 await saveProjectChecklist(project,reordered,count);
 render();toast('Urutan task disimpan.');
}

function deliveryReady(p){return ['Ready for Delivery','Completed'].includes(p.status)}
function checklistFinished(p){const n=projectSteps(p).length;return n>0&&p.completed_steps===n&&Number(p.progress)===100}
function deliveryRequirements(p){
 const qa = items('tasks',p.id).filter(task=>task.kind==='qa');
 return {
  initialPaid: paid(p.id),
  checklistDone: checklistFinished(p),
  qaDone: qa.length > 0 && qa.every(task=>task.done),
  qaCount: qa.length,
  hasFinalFile: items('documents',p.id).some(doc=>doc.kind==='final')
 };
}
function canMarkReady(p){
 if(!admin() || !p || p.archived_at || !['In Progress','Internal Review'].includes(p.status)) return false;
 const checks = deliveryRequirements(p);
 return checks.initialPaid && checks.checklistDone && (checks.qaDone || checks.qaCount===0) && checks.hasFinalFile;
}
function adminHandoverStatus(p){
 if(p.status==='Completed') return '<p class="notice">Proyek selesai. File final dapat diakses Client.</p>';
 if(deliveryReady(p)){
  const message = paid(p.id,true)
   ? 'File final siap diserahkan. Pelunasan terverifikasi dan akses Client terbuka.'
   : 'File final siap diserahkan. Pengingat pelunasan tampil untuk Client. Akses file terbuka setelah pelunasan terverifikasi.';
  return '<p class="notice">'+esc(message)+'</p>';
 }
 if(p.archived_at || !['In Progress','Internal Review'].includes(p.status)) return '';
 const checks = deliveryRequirements(p);
 if(canMarkReady(p)){
  return '<div class="notice">File final sudah terunggah. Tandai Siap Diserahkan untuk mengaktifkan pengingat pelunasan atau membuka akses jika Client sudah lunas.</div>'
   + '<div class="toolbar">'+button('Tandai Siap Diserahkan','mark-ready:'+p.id,true)+'</div>';
 }
 const missing=[];
 if(!checks.hasFinalFile) missing.push('Unggah file final.');
 if(!checks.checklistDone) missing.push('Selesaikan checklist tahapan hingga 100%.');
 if(!checks.initialPaid) missing.push('Verifikasi pembayaran awal.');
 if(checks.qaCount && !checks.qaDone) missing.push('Selesaikan seluruh item QA.');
 const message = checks.hasFinalFile ? 'File final sudah terunggah. Selesaikan syarat berikut sebelum menandai Siap Diserahkan.' : 'Syarat untuk menandai Siap Diserahkan';
 return '<div class="notice"><strong>'+message+'</strong><ul>'+missing.map(label=>'<li>'+esc(label)+'</li>').join('')+'</ul></div>'
   + (checks.qaCount && !checks.qaDone && checks.initialPaid ? '<div class="toolbar">'+button('Buka Tasks & QA','delivery-qa:'+p.id)+'</div>' : '');
}
function settlementReminder(p){
 if(admin()||p.archived_at||!deliveryReady(p)||paid(p.id,true))return '';
 const bill=items('payments',p.id).find(x=>x.stage==='final'&&x.status!=='Verified');
 if(!bill)return '<div class="notice">File akhir terkunci sampai seluruh pembayaran terverifikasi. Hubungi Admin untuk memeriksa tagihan.</div>';
 const pending=bill.status==='Waiting Verification', rejected=bill.status==='Rejected';
 const title=pending?'Pelunasan sedang diverifikasi':rejected?'Pelunasan perlu diperbaiki':'File final sudah siap diserahkan';
 const msg=pending?'Terima kasih, bukti pelunasan Anda sudah diterima. Mohon tunggu pengecekan Admin agar file akhir dapat diakses.':rejected?'Bukti pelunasan belum valid. Periksa catatan Admin dan unggah kembali bukti yang sesuai.':'Lakukan pelunasan sebesar '+money(bill.amount)+' dan unggah bukti pembayaran. Admin akan memvalidasi pembayaran. Setelah valid, akses untuk membuka dan mengunduh file final akan tersedia.';
 return '<section class="settlement-reminder"><div><strong>'+esc(title)+'</strong><p>'+esc(msg)+'</p>'+(rejected&&bill.reason?'<p>'+esc(bill.reason)+'</p>':'')+'</div>'+(!p.archived_at?button(pending?'Lihat status pembayaran':rejected?'Unggah ulang bukti pelunasan':'Lihat invoice / unggah bukti',pending?'project-pay:'+p.id:rejected?'proof:'+bill.id:'project-pay:'+p.id,true):'')+'</section>';
}
function workflowPanel(p){
 const initial=paid(p.id), full=paid(p.id,true), ready=deliveryReady(p), finished=checklistFinished(p);
 const workDone=initial&&(finished||ready), qaDone=initial&&ready;
 const steps=[['Pembayaran awal',initial],['Pengerjaan & review',workDone],['QA & dokumen final',qaDone],['Pelunasan',full],['Penyerahan',p.status==='Completed']];
 const next=p.archived_at?'Proyek diarsipkan.':p.status==='Cancelled'?'Proyek dibatalkan.':p.status==='Completed'?'Proyek selesai.':p.status==='On Hold'?'Proyek ditunda; hubungi Admin.':!initial?'Pembayaran awal menunggu verifikasi.':p.status==='Awaiting Payment'?'Pembayaran awal valid; menunggu Admin memulai pengerjaan.':ready&&!full?'File akhir siap diserahkan. Menunggu pelunasan terverifikasi.':ready?'Pembayaran lunas; file akhir dapat diakses.':finished?(admin()?'Checklist selesai. Pastikan QA selesai dan file final diunggah, lalu tandai Siap diserahkan.':'Pekerjaan 100%. Menunggu konfirmasi QA dan kesiapan file akhir oleh Admin.'):admin()?'Lanjutkan checklist pengerjaan dan review.':'Tim Homework Project sedang mengerjakan proyek Anda.';
 return '<section class="workflow-panel"><h3>Alur proyek</h3><div class="workflow-steps">'+steps.map(([label,done],i)=>'<div class="workflow-step '+(done?'done':'')+'"><span>'+(done?'✓':i+1)+'</span>'+esc(label)+'</div>').join('')+'</div><p class="notice">'+esc(next)+'</p>'+'</section>';
}
const activeProjects=()=>projects().filter(p=>!p.archived_at);
function listForPage(){const archived=['Arsip Proyek','Arsip Saya'].includes(page);return projects().filter(p=>Boolean(p.archived_at)===archived).filter(p=>page==='Publication'?p.category===cat[0]:page==='Skripsi'?p.category===cat[1]:true)}
function navButton(p,i){return '<button class="nav '+(page===p?'active':'')+'" data-page="'+esc(p)+'" '+(page===p?'aria-current="page"':'')+'>'+icon(i)+esc(p)+'</button>'}
let openGroups={};
function navigation(menu){return menu.map(([p,i,children])=>{if(!children)return navButton(p,i);const opened=openGroups[p]??children.some(([n])=>n===page);return '<div class="nav-group"><button class="nav group-toggle" aria-expanded="'+opened+'" data-group="'+esc(p)+'">'+icon(i)+'<span>'+esc(p)+'</span><span class="chevron">'+(opened?'−':'+')+'</span></button><div class="subnav" '+(opened?'':'hidden')+'>'+children.map(([n,j])=>navButton(n,j)).join('')+'</div></div>'}).join('')}
function render(){if(!me){login();return}const menu=admin()?menusA:menusC;root.innerHTML='<div class="shell"><button class="mobile-overlay" data-action="close-menu" aria-label="Tutup menu"></button><aside class="sidebar">'+brand+'<button class="btn mobile close-menu" data-action="close-menu">Tutup menu</button><div class="nav-label">WORKSPACE</div>'+navigation(menu)+'<div class="foot"><button class="nav" data-action="theme">'+icon('moon')+' Tema</button><button class="nav" data-action="logout">'+icon('exit')+' Keluar</button></div></aside><main class="main"><div class="top"><button class="btn mobile" data-action="menu" aria-label="Buka menu" aria-expanded="false">'+icon('menu')+'</button><div><strong>Workspace / '+esc(page)+'</strong><br><small>'+new Date().toLocaleDateString('id-ID',{dateStyle:'full'})+'</small></div><div class="identity"><span class="avatar">'+esc(me.name[0])+'</span><div><strong>'+esc(me.name)+'</strong><br><small>'+esc(me.role.toUpperCase())+(live?'':' · DEMO')+'</small></div></div></div><div id="content"></div></main></div>';$('#content').innerHTML=selected?detail(projects().find(p=>p.id===selected)):view();document.documentElement.classList.toggle('dark',localStorage.getItem('ak-theme')==='dark')}
function setDrawer(open){$('.sidebar').classList.toggle('open',open);$('.shell').classList.toggle('drawer-open',open);$('[data-action="menu"]').setAttribute('aria-expanded',String(open))}
function projectTable(ps){return ps.length?'<div class="table-wrap"><table><thead><tr><th>Proyek</th><th>Kategori</th><th>Progres</th><th>Status</th><th>Deadline</th></tr></thead><tbody>'+ps.map(p=>'<tr><td><button data-action="project:'+p.id+'">'+esc(p.title)+'</button><br><small class="muted">'+esc(person(p.client_id))+'</small></td><td>'+esc(p.category)+'</td><td>'+p.progress+'% '+bar(p.progress)+'</td><td>'+pill(p.status)+'</td><td>'+esc(p.deadline||'—')+'</td></tr>').join('')+'</tbody></table></div>':empty('Belum ada proyek.')}
function manageTable(ps){return ps.length?'<div class="table-wrap"><table><thead><tr><th>Proyek</th><th>PIC</th><th>Prioritas</th><th>Deadline</th><th>Status</th><th>Aksi</th></tr></thead><tbody>'+ps.map(p=>'<tr><td><button data-action="project:'+esc(p.id)+'">'+esc(p.title)+'</button><br><small>'+esc(p.category)+'</small></td><td>'+esc(person(p.pic_id))+'</td><td>'+pill(p.priority||'Normal')+'</td><td>'+esc(p.deadline||'—')+'</td><td>'+pill(p.archived_at?'Diarsipkan':p.status)+'</td><td><div class="project-actions">'+button('Detail','project:'+p.id)+(admin()?(p.archived_at?button('Pulihkan','restore:'+p.id):button('Edit','project-info:'+p.id)+(canShareReview(p)?button('Kirim dokumen / link','share-review:'+p.id,true):'')+button('Arsipkan','archive:'+p.id)):'')+'</div></td></tr>').join('')+'</tbody></table></div>':empty('Belum ada proyek pada daftar ini.')}
function infoFields(p={}){return input('title','Nama proyek','text',p.title||'')+area('description','Deskripsi',p.description||'')+select('pic_id','PIC',[['','Belum ditetapkan'],...db.profiles.filter(x=>x.role==='admin').map(x=>[x.id,x.name])],p.pic_id||'')+select('priority','Prioritas',priorities,p.priority||'Normal')+input('deadline','Deadline','date',p.deadline||'',false)}
function normalizeInfo(d){d.title=d.title.trim();if(!d.title)throw Error('Nama proyek wajib diisi.');d.pic_id=d.pic_id||null;d.deadline=d.deadline||null;return d}
function metric(label,val,i){return '<div class="card metric"><span class="bubble">'+icon(i)+'</span><strong>'+esc(val)+'</strong><span class="muted">'+esc(label)+'</span></div>'}
function clientProjects(ps=activeProjects()){
 return ps.length?'<div class="client-project-grid">'+ps.map(p=>{
 const steps=projectSteps(p),count=p.completed_steps??0;
 const current=!paid(p.id)?'Menunggu pembayaran awal':p.completed_steps==null&&p.progress>0?'Progres lama — detail checklist belum tersedia':count===steps.length?'Semua tahapan pekerjaan selesai':steps[count]||'Belum ada tahapan';
 const bills=items('payments',p.id), verified=bills.filter(x=>x.status==='Verified').reduce((a,x)=>a+Number(x.amount),0);
 const due=bills.find(x=>x.status!=='Verified'&&(x.stage==='initial'||['Ready for Delivery','Completed'].includes(p.status)));
 return '<article class="card client-project"><div class="row"><span class="bubble">'+icon('folder')+'</span>'+pill(p.status)+'</div><small class="muted">'+esc(p.category)+'</small><h3>'+esc(p.title)+'</h3><div class="row"><span>Progres pekerjaan</span><strong>'+Number(p.progress||0)+'%</strong></div>'+bar(p.progress)+'<div class="client-stage"><small>Tahapan saat ini</small><strong>'+esc(current)+'</strong><small>'+count+' dari '+steps.length+' tahap dicentang</small></div><div class="client-meta"><span>Deadline <b>'+esc(p.deadline||'—')+'</b></span><span>Total layanan <b>'+money(p.total)+'</b></span><span>Terbayar <b>'+money(verified)+'</b></span><span>Sisa pembayaran <b>'+money(Math.max(0,Number(p.total)-verified))+'</b></span></div><div class="toolbar">'+button('Lihat tracking','project:'+p.id,true)+(due&&!p.archived_at&&p.status!=='Cancelled'?button(due.status==='Waiting Verification'?'Lihat status verifikasi':'Bayar / upload bukti','project-pay:'+p.id):'')+'</div></article>';
 }).join('')+'</div>':empty('Belum ada proyek yang terdaftar atas akun Anda.');
}
function dashboardSettlementNotices(ps){
 const notices=ps.map(p=>{
  const reminder=settlementReminder(p);
  return reminder?'<div class="client-reminder-project"><h3>'+esc(p.title)+'</h3>'+reminder+'</div>':'';
 }).join('');
 return notices?'<section aria-label="Pemberitahuan pelunasan">'+notices+'</section>':'';
}

function clientDashboard(){
 const ps=activeProjects(), bills=items('payments').filter(x=>ps.some(p=>p.id===x.project_id));
 const pending=bills.filter(x=>x.status==='Waiting Verification');
 const due=bills.filter(x=>['Unpaid','Rejected'].includes(x.status)&&ps.some(p=>p.id===x.project_id&&p.status!=='Cancelled'&&(x.stage==='initial'||['Ready for Delivery','Completed'].includes(p.status))));
 return head('Dashboard Client','Pantau layanan Homework Project, pembayaran dan progres Anda.',button('Muat ulang','refresh'))+'<div class="hero client-hero"><h2>Halo, '+esc(me.name.split(' ')[0])+'! 👋</h2><p>Semua proyek yang Anda pesan, dalam satu tempat.</p></div>'+dashboardSettlementNotices(ps)+'<div class="grid client-metrics">'+metric('Proyek saya',ps.length,'folder')+metric('Dalam pengerjaan',ps.filter(p=>['In Progress','Internal Review','Ready for Delivery'].includes(p.status)).length,'clock')+metric('Menunggu verifikasi',pending.length,'check')+metric('Tagihan aktif',money(due.reduce((a,x)=>a+Number(x.amount),0)),'money')+'</div>'+(pending.length?'<div class="notice">Bukti pembayaran sedang diperiksa manual oleh Admin melalui rekening bank. Proyek dimulai setelah pembayaran awal valid.</div>':'')+'<div class="row section"><h2>Proyek yang saya beli</h2></div>'+clientProjects(ps)+'<div class="row section"><h2>Invoice & pembayaran</h2></div><div class="card">'+payments()+'</div>';
}
function dashboard(){let ps=activeProjects(), pays=items('payments');return head('Dashboard','Ringkasan proyek dan aktivitas Anda.')+'<div class="hero"><h2>Halo, '+esc(me.name.split(' ')[0])+'! 👋</h2><p>Kelola dokumen, pembayaran, dan progres dalam satu workspace.</p></div><div class="grid">'+metric('Total proyek',ps.length,'folder')+metric('Dalam proses',ps.filter(p=>p.status==='In Progress').length,'clock')+metric('Selesai',ps.filter(p=>p.status==='Completed').length,'check')+metric('Pembayaran terverifikasi',money(pays.filter(p=>p.status==='Verified').reduce((a,b)=>a+b.amount,0)),'money')+'</div><div class="split"><div class="card"><div class="row"><h3>Proyek terbaru</h3>'+ (admin()?button('+ Proyek','new-project',true):'')+'</div>'+projectTable(ps.slice(0,5))+'</div><div class="card"><h3>Distribusi layanan</h3>'+cat.map(c=>'<div class="line"><div class="row"><span>'+c+'</span><strong>'+ps.filter(p=>p.category===c).length+'</strong></div>'+bar(ps.length?ps.filter(p=>p.category===c).length/ps.length*100:0)+'</div>').join('')+'</div></div>'}
function clientList(q=''){
 return db.profiles.filter(x=>x.role==='client'&&[x.name,x.username,x.email].join(' ').toLowerCase().includes(q.toLowerCase())).map(x=>'<div class="line client-row"><div class="client-summary"><span class="avatar">'+esc(x.name[0]||'C')+'</span><div><strong>'+esc(x.name)+'</strong><br><small>'+esc(x.username?'@'+x.username:'Login dengan email')+'</small><br>'+esc(x.email)+'<br><small class="muted">'+projects().filter(p=>p.client_id===x.id).length+' proyek</small></div></div><div class="toolbar">'+button('Edit client','client-edit:'+x.id)+button('Reset password','client-password:'+x.id)+button('Lihat proyek','client-projects:'+x.id)+'</div></div>').join('')||empty('Tidak ada client.');
}
const paymentOptions = [
 ['dp','DP 60% + pelunasan 40%'], ['dp50','DP 50% + pelunasan 50%'],
 ['dp_percent','DP persentase (isi sendiri)'], ['dp_nominal','DP nominal (rupiah)'],
 ['full','Bayar penuh 100%']
];

function initialInvoiceAmount(total, mode, enteredValue){
 total=Number(total);
 if(!Number.isSafeInteger(total)||total<1)throw Error('Total biaya harus berupa rupiah bulat.');
 if(mode==='full')return total;
 if(mode==='dp_nominal'){
  const amount=Number(enteredValue);
  if(!Number.isSafeInteger(amount)||amount<1||amount>=total)throw Error('Nominal DP harus berupa rupiah bulat dan kurang dari total biaya.');
  return amount;
 }
 const percent=mode==='dp_percent'?String(enteredValue):mode==='dp50'?'50':'60';
 if(!/^\d+(?:\.\d{1,2})?$/.test(percent)||Number(percent)<=0||Number(percent)>=100){
  throw Error('Isi persentase DP antara 0,01 dan 99,99 dengan maksimal dua desimal.');
 }
 const points=Math.round(Number(percent)*100);
 const amount=Number((BigInt(total)*BigInt(points)+9999n)/10000n);
 if(mode==='dp_percent'&&amount>=total)throw Error('Hasil pembulatan DP harus menyisakan tagihan pelunasan.');
 return amount;
}

function paymentLabel(x,p){
 if(x.stage==='initial'&&Number(x.amount)===Number(p.total))return 'Pembayaran penuh';
 if(p.payment_mode==='dp_nominal')return x.stage==='initial'?'DP nominal':'Pelunasan';
 if(p.payment_mode==='dp_percent'){
  const percent=x.stage==='initial'?Number(p.payment_mode_value):100-Number(p.payment_mode_value);
  return (x.stage==='initial'?'DP ':'Pelunasan ')+percent.toLocaleString('id-ID',{maximumFractionDigits:2})+'%';
 }
 const isHalf=p.payment_mode==='dp50'||(!p.payment_mode&&Number(x.amount)===Math.ceil(Number(p.total)*.5));
 return x.stage==='initial'?'DP '+(isHalf?'50%':'60%'):'Pelunasan '+(isHalf?'50%':'40%');
}

function paymentFields(mode='dp', value=''){
 return select('payment_mode','Skema pembayaran awal',paymentOptions,mode)
  +'<label class="field" data-dp-field hidden><span data-dp-label></span>'
  +'<input name="payment_mode_value" type="number" inputmode="decimal" value="'+esc(value??'')+'" disabled></label>'
  +'<p class="notice" data-dp-preview aria-live="polite"></p>';
}

function bindPaymentFields(dialog, fixedTotal){
 const form=dialog.querySelector('form');
 const mode=form.elements.payment_mode;
 const value=form.elements.payment_mode_value;
 const totalField=form.elements.total;
 const field=form.querySelector('[data-dp-field]');
 const label=form.querySelector('[data-dp-label]');
 const preview=form.querySelector('[data-dp-preview]');
 function update(){
  const nominal=mode.value==='dp_nominal';
  const custom=nominal||mode.value==='dp_percent';
  field.hidden=!custom;
  field.style.display=custom?'':'none';
  value.disabled=!custom;
  value.required=custom;
  label.textContent=nominal?'Nominal DP (Rp)':'Persentase DP (%)';
  value.step=nominal?'1':'0.01';
  value.min=nominal?'1':'0.01';
  if(nominal)value.removeAttribute('max');else value.max='99.99';
  const total=fixedTotal??totalField.value;
  if(!Number(total)){preview.textContent='Isi total biaya untuk melihat DP dan pelunasan.';return;}
  if(custom&&!value.value){preview.textContent='Isi nilai DP untuk melihat pelunasan.';return;}
  try{
   const initial=initialInvoiceAmount(total,mode.value,value.value);
   preview.textContent='Pembayaran awal '+money(initial)+' · Pelunasan '+money(Number(total)-initial);
  }catch(error){preview.textContent=error.message;}
 }
 mode.addEventListener('change',()=>{value.value='';update();});
 value.addEventListener('input',update);
 totalField?.addEventListener('input',update);
 update();
}

function receiptQr(x, project){
 const active = x.stage === 'initial' || deliveryReady(project);
 const payable = x.status === 'Unpaid' || x.status === 'Rejected';
 if(!active || !payable || project.archived_at || project.status === 'Cancelled') return '';
 return '<section class="receipt-qris" aria-label="Pembayaran QRIS">'
  + '<strong>Bayar dengan QRIS</strong>'
  + '<img src="assets/qris-homework-project.jpeg" alt="QRIS GoPay Merchant Homework Project" width="1130" height="1600">'
  + '<p>Pindai QRIS, periksa nama merchant, dan masukkan nominal tagihan <strong>'+money(x.amount)
  + '</strong>. Setelah membayar, unggah bukti di menu Pembayaran.</p></section>';
}

function receipt(x,p){
 const paidTotal=items('payments',p.id).filter(y=>y.status==='Verified').reduce((a,y)=>a+Number(y.amount),0);
 const remaining=Math.max(0,Number(p.total)-paidTotal);
 const verified=x.status==='Verified', settled=verified&&remaining===0;
 const label=paymentLabel(x,p);
 const statusLabel=settled?'LUNAS':verified?'TERVERIFIKASI — DP':x.status==='Waiting Verification'?'MENUNGGU VERIFIKASI':x.status==='Rejected'?'PEMBAYARAN DITOLAK':'BELUM DIBAYAR';
 const date=v=>v?esc(new Date(v).toLocaleDateString('id-ID')):'—';
 return '<article class="receipt '+(settled?'receipt-settled':verified?'receipt-verified':'')+'"><header><img class="receipt-brand-logo" src="'+homeworkLogo+'" alt="Logo Homework Project" width="100" height="100"><h2>HWP SYSTEM</h2><small>ACADEMIC WORKSPACE</small><h3>'+(settled?'KUITANSI LUNAS':verified?'KUITANSI PEMBAYARAN':'INVOICE')+'</h3><span class="receipt-number">INV-'+esc(x.id.slice(0,8).toUpperCase())+'</span></header><div class="receipt-status"><strong class="receipt-badge '+(verified?'is-verified':'')+'">'+(verified?'✓ ':'')+statusLabel+'</strong></div><div class="receipt-info"><span>Tanggal invoice</span><b>'+date(x.created_at)+'</b>'+(verified&&x.reviewed_at?'<span>Validasi pembayaran</span><b>'+date(x.reviewed_at)+'</b>':'')+'<span>Client</span><b>'+esc(person(p.client_id))+'</b><span>Layanan</span><b>'+esc(p.category)+'</b></div><div class="receipt-item"><strong>'+esc(p.title)+'</strong><small>'+esc(label)+'</small><b>'+money(x.amount)+'</b></div><div class="receipt-info"><span>Total biaya proyek</span><b>'+money(p.total)+'</b><span>Total terbayar</span><b>'+money(paidTotal)+'</b><span>Sisa tagihan</span><b>'+money(remaining)+'</b></div><div class="receipt-total"><span>'+(settled?'Total pembayaran proyek':verified?'Pembayaran diterima':'Nominal yang ditagihkan')+'</span><strong>'+money(settled?paidTotal:x.amount)+'</strong></div>'+(settled?'<p class="receipt-confirm">Pembayaran telah diterima dan proyek telah lunas.</p>':verified?'<p class="receipt-confirm">Pembayaran ini telah diterima dan diverifikasi. '+(remaining?'Sisa pembayaran: '+money(remaining)+'.':'')+'</p>':'<p>'+esc(cfg.paymentInfo||'Hubungi Admin untuk informasi pembayaran.')+'</p>')+receiptQr(x,p)+'<footer>Terima kasih telah menggunakan HWP System.'+(verified?'<br>Kuitansi ini merupakan bukti pembayaran yang telah diverifikasi.':'<br>Invoice ini bukan bukti pembayaran.')+'</footer></article>';
}
function view(){const ps=activeProjects();if(['Kelola Proyek','Arsip Proyek'].includes(page)){const archive=page!=='Kelola Proyek';return head(page,archive?'Proyek yang diarsipkan. Riwayat tetap tersedia.':'Edit identitas proyek, PIC, prioritas dan deadline.',admin()&&!archive?button('+ Proyek baru','new-project',true):'')+'<div class="card"><input id="search" placeholder="Cari proyek, PIC atau prioritas..."><div id="results">'+manageTable(listForPage())+'</div></div>'} if(page==='Dashboard')return admin()?dashboard():clientDashboard();if(!admin()&&['My Projects','Progress Tracking','Arsip Saya'].includes(page))return head(page==='Arsip Saya'?'Arsip proyek':page==='Progress Tracking'?'Tracking proyek':'Proyek saya','Pantau detail setiap layanan yang Anda beli.',button('Muat ulang','refresh'))+clientProjects(page==='Arsip Saya'?projects().filter(p=>p.archived_at):activeProjects());if(['All Projects','My Projects','Progress Tracking','Publication','Skripsi'].includes(page)){const list=page==='Publication'?ps.filter(p=>p.category===cat[0]):page==='Skripsi'?ps.filter(p=>p.category===cat[1]):ps;return head(page,'Kelola dan pantau tahapan layanan.',admin()?button('+ Proyek baru','new-project',true):'')+'<div class="card"><input id="search" placeholder="Cari proyek..." aria-label="Cari proyek"><div id="results">'+projectTable(list)+'</div></div>'}if(['Finance','Payments'].includes(page))return head(page,'Invoice dan verifikasi pembayaran.')+'<div class="card">'+payments()+'</div>';if(['File Manager','My Documents'].includes(page))return head(page,'Dokumen dan riwayat versi.')+'<div class="card">'+docs()+'</div>';if(['Revisions','Revision Requests'].includes(page))return head(page,'Pantau permintaan revisi.')+'<div class="card">'+revisions()+'</div>';if(page==='Messages')return head(page,'Komunikasi per proyek.')+'<div class="card">'+projectTable(ps)+'</div>';if(page==='Tasks & QA')return head(page,'Checklist tugas dan pemeriksaan kualitas.')+'<div class="card">'+tasks()+'</div>';if(page==='Calendar')return head(page,'Agenda dan deadline proyek.')+'<div class="card">'+projectTable([...ps].sort((a,b)=>(a.deadline||'9999').localeCompare(b.deadline||'9999')))+'</div>';if(page==='Clients'&&admin())return head('Manajemen Client','Kelola profil, akun, dan proyek client.',button('+ Tambah Client','new-client',true))+'<div class="card"><input id="client-search" placeholder="Cari nama, username atau email"><div id="client-results" class="client-list">'+clientList()+'</div></div>';if(page==='Reports')return head(page,'Ringkasan operasional.')+dashboard();if(page==='Activity Log')return head(page,'Riwayat perubahan data.')+'<div class="card">'+(db.activity.length?db.activity.slice().reverse().map(x=>'<div class="line">'+esc(x.description)+' · '+esc(person(x.actor))+'<br><small class="muted">'+esc(x.created_at)+'</small></div>').join(''):empty('Belum ada aktivitas.'))+'</div>';return head(page,'Identitas akun dan preferensi.')+'<div class="card"><h3>'+esc(me.name)+'</h3><p>'+esc(me.email)+'</p><p class="muted">'+esc(me.role)+'</p><div class="toolbar">'+button('Ganti tema','theme')+'</div><p class="muted">Akun produksi dikelola melalui Supabase Authentication.</p></div>'}
function detail(p){if(!p){selected=null;return view()}let ts=['Overview','Payments','Documents','Revisions','Messages',...(admin()?['Tasks & QA']:[])];return button('← Kembali','back')+'<div class="header section"><div><h1>'+esc(p.title)+'</h1><p class="muted">'+esc(p.category)+' · '+esc(person(p.client_id))+'</p></div>'+pill(p.archived_at?'Diarsipkan':p.status)+'</div><div class="tabs">'+ts.map(t=>'<button class="'+(tab===t?'active':'')+'" data-tab="'+t+'">'+t+'</button>').join('')+'</div><div class="card">'+(tab==='Overview'?workflowPanel(p)+reviewPanel(p)+finalDeliveryPanel(p)+'<div class="project-meta"><div><small>PIC</small><strong>'+esc(person(p.pic_id))+'</strong></div><div><small>Prioritas</small>'+pill(p.priority||'Normal')+'</div><div><small>Deskripsi</small><p>'+esc(p.description||'—')+'</p></div></div>'+(p.archived_at?'<div class="notice">Proyek diarsipkan; riwayat dan pembayaran tetap tersedia.</div>':'')+'<div class="row"><h3>Progres layanan</h3><strong>'+p.progress+'%</strong></div><div class="section">'+bar(p.progress)+'</div><p class="muted">'+esc(p.notes||'Belum ada catatan.')+'</p>'+stageChecklist(p)+'<div class="line">Deadline: '+esc(p.deadline||'—')+'</div><div class="line">Nilai layanan: '+money(p.total)+'</div>'+(!paid(p.id)?'<div class="notice">Pembayaran awal belum terverifikasi. Proses terkunci.</div>':'<div class="timeline"><div class="line">Pembayaran awal terverifikasi ✓</div><div class="line">'+esc(p.status)+'</div><div class="line">'+(paid(p.id,true)?'Pembayaran lunas ✓':'Menunggu pelunasan')+'</div></div>')+(admin()?'<div class="toolbar">'+(!p.archived_at&&!['Completed','Cancelled'].includes(p.status)?button('Update progres','edit-project:'+p.id,true):'')+(p.archived_at?button('Pulihkan','restore:'+p.id):button('Edit informasi','project-info:'+p.id)+button('Arsipkan','archive:'+p.id))+'</div>':''):tab==='Payments'?payments(p.id):tab==='Documents'?docs(p.id):tab==='Revisions'?revisions(p.id):tab==='Messages'?messages(p.id):tasks(p.id))+'</div>'}
function payments(pid){
  const rows=items('payments',pid);
  if(!rows.length)return empty('Belum ada tagihan.');
  return '<div class="payment-list">'+rows.map(x=>{
    const p=projects().find(p=>p.id===x.project_id);
    if(!p)return '';
    const active=x.stage==='initial'||['Ready for Delivery','Completed'].includes(p.status);
    const editable=active&&x.status!=='Verified'&&!p.archived_at&&p.status!=='Cancelled';
    const uploadAction=editable?button(x.proof_path?'Ganti bukti transaksi':'Upload bukti transaksi','proof:'+x.id,true):'';
    const planAction=admin()&&p.status==='Awaiting Payment'&&!p.archived_at&&x.stage==='initial'&&items('payments',p.id).every(y=>y.status==='Unpaid'&&!y.proof_path)?button('Ubah skema','payment-plan:'+p.id):'';
    const verifyAction=admin()&&editable&&x.status==='Waiting Verification'&&x.proof_path
      ?button('Validasi pembayaran','verify:'+x.id,true)+button('Tolak / tidak valid','reject:'+x.id):'';
    return '<article class="payment-card"><div class="payment-heading"><div><small class="muted">'+paymentLabel(x,p)+'</small><h3>'+esc(p.title)+'</h3></div>'+pill(active?x.status:'Belum ditagihkan')+'</div><div class="payment-amount">'+money(x.amount)+'</div><p class="muted">'+(!active?'Tagihan aktif saat proyek siap diserahkan.':x.status==='Verified'?'✓ Pembayaran terverifikasi.':x.status==='Waiting Verification'?'Bukti diterima, menunggu pengecekan manual rekening bank.':x.status==='Rejected'?'Bukti belum valid. Periksa catatan Admin dan kirim ulang.':'Belum ada bukti transaksi. Unggah bukti terlebih dahulu.')+'</p>'+(x.reported_amount!=null?'<p class="muted">Nominal yang dilaporkan: '+money(x.reported_amount)+'</p>':'')+(x.status==='Verified'&&x.received_amount!=null?'<p class="muted">Nominal diterima bank: '+money(x.received_amount)+'</p>':'')+'<div class="toolbar payment-actions">'+button(x.status==='Verified'?'Kuitansi':'Invoice','invoice:'+x.id)+(x.proof_path?button('Lihat bukti','download:'+x.proof_path):'')+planAction+uploadAction+verifyAction+'</div>'+(x.reason?'<p class="payment-note">'+esc(x.reason)+'</p>':'')+'</article>';
  }).join('')+'</div>';
}
function canShareReview(p){return admin()&&p&&!p.archived_at&&!['Completed','Cancelled'].includes(p.status)&&paid(p.id)}
function validReviewUrl(raw){try{const u=new URL(raw);return u.protocol==='https:'&&!u.username&&!u.password&&u.href.length<=4096?u.href:null}catch{return null}}
function documentRow(d){
 const link=d.link_url?validReviewUrl(d.link_url):null;
 return '<article class="review-item"><div class="review-item-body"><strong>'+icon('file')+' '+esc(d.name)+'</strong><small class="muted">'+esc(d.kind==='shared'?'Untuk ditinjau':d.kind)+' · versi '+Number(d.version||1)+(d.created_at?' · '+esc(new Date(d.created_at).toLocaleDateString('id-ID')):'')+'</small>'+(d.review_note?'<p>'+esc(d.review_note)+'</p>':'')+'</div><div class="toolbar">'+(link?'<a class="btn" href="'+esc(link)+'" target="_blank" rel="noopener noreferrer">Buka link ↗</a>':d.path?button('Buka / unduh dokumen','download:'+d.path):'')+'</div></article>';
}
function reviewPanel(p){
 const ds=items('documents',p.id).filter(d=>d.kind==='shared').sort((a,b)=>String(b.created_at||'').localeCompare(String(a.created_at||'')));
 return '<section class="review-panel"><div class="row"><div><h3>Dokumen untuk ditinjau</h3><p class="muted">Dokumen atau tautan yang dibagikan oleh tim Homework Project.</p></div>'+(canShareReview(p)?button('+ Kirim dokumen / link','share-review:'+p.id,true):'')+'</div><div class="review-list">'+(ds.map(documentRow).join('')||empty('Belum ada dokumen atau link untuk ditinjau.'))+'</div></section>';
}
function finalDeliveryPanel(p){
 const ready = deliveryReady(p);
 const unlocked = ready && paid(p.id,true);
 const files = items('documents',p.id).filter(d=>d.kind==='final');
 const refresh = p.archived_at ? '' : '<div class="toolbar">'+button('Cek status terbaru','refresh')+'</div>';
 let content;
 if(admin()){
  content = (files.map(documentRow).join('')||empty('Belum ada file final.'))
   + adminHandoverStatus(p)
   + '<p class="muted">File final disimpan privat. Client dapat mengaksesnya setelah status siap diserahkan dan pembayaran lunas terverifikasi.</p>';
 }else if(unlocked){
  content = files.map(documentRow).join('')||empty('File final belum tersedia.');
 }else if(ready){
  content = settlementReminder(p) || '<p class="muted">File akhir terkunci sampai pelunasan diverifikasi.</p>';
 }else if(p.status==='Cancelled'){
  content = '<p class="muted">Proyek dibatalkan.</p>';
 }else{
  content = '<p class="muted">'+(Number(p.progress)===100
   ? 'Progres pekerjaan 100%. Status proyek saat ini: '+esc(p.status)+'. Menunggu status Siap Diserahkan dari Admin.'
   : 'File final tersedia setelah pekerjaan selesai dan Admin menetapkan siap diserahkan.')+'</p>'+refresh;
 }
 return '<section class="review-panel final-delivery"><div class="row"><h3>File akhir / final</h3>'
  +(canShareReview(p)?button('+ Upload file final','upload-final:'+p.id,true):'')+'</div>'+content+'</section>';
}
function docs(pid){
 let ds=items('documents',pid).filter(d=>admin()||['source','shared'].includes(d.kind)||(d.kind==='final'&&paid(d.project_id,true)&&['Ready for Delivery','Completed'].includes(projects().find(p=>p.id===d.project_id).status)));
 const project=pid&&projects().find(p=>p.id===pid);
 if(project)ds=ds.filter(d=>d.kind!=='final');
 return (pid?'<div class="toolbar">'+button('+ Upload dokumen','upload:'+pid,true)+(canShareReview(project)?button('+ Kirim dokumen / link','share-review:'+pid,true):'')+'</div>':'')+(ds.map(documentRow).join('')||empty('Belum ada dokumen yang dapat diakses.'))+(project?finalDeliveryPanel(project):'');
}
function revisions(pid){return (pid&&paid(pid)?'<div class="toolbar">'+button('+ Ajukan revisi','revision:'+pid,true)+'</div>':'')+(items('revisions',pid).map(r=>'<div class="line row"><div><strong>'+esc(r.title)+'</strong><br><small>'+esc(r.category)+'</small></div>'+pill(r.status)+(admin()?button('Update','rev-edit:'+r.id):'')+'</div>').join('')||empty('Belum ada revisi.'))}
function messages(pid){return (items('messages',pid).map(m=>'<div class="line"><strong>'+esc(person(m.sender))+'</strong><p style="white-space:pre-wrap">'+esc(m.body)+'</p></div>').join('')||empty('Belum ada pesan.'))+button('+ Kirim pesan','message:'+pid,true)}
function tasks(pid){return (pid&&paid(pid)?button('+ Tambah checklist','task:'+pid,true):'')+(items('tasks',pid).map(t=>'<div class="line row"><span>'+esc(t.kind.toUpperCase())+' · '+esc(t.title)+' · '+esc(person(t.assignee))+' · '+esc(t.deadline||'—')+'</span>'+button(t.done?'Selesai ✓':'Tandai selesai','task-toggle:'+t.id)+'</div>').join('')||empty('Belum ada checklist.'))}
function modal(title,fields,fn){const el=document.createElement('div');el.className='modal';el.innerHTML='<div class="card"><div class="row"><h2>'+esc(title)+'</h2><button class="btn" type="button" data-close>×</button></div><form>'+fields+'<div class="toolbar"><button class="btn primary">Simpan</button></div></form></div>';document.body.append(el);enablePasswordEyes(el);el.querySelector('[data-close]').onclick=()=>el.remove();el.querySelector('form').onsubmit=async e=>{e.preventDefault();const b=e.target.querySelector('button[type=submit],button:not([type])');b.disabled=true;try{await fn(Object.fromEntries(new FormData(e.target)));el.remove();render();toast('Berhasil disimpan.')}catch(x){toast(x.message);b.disabled=false}};return el}
const input=(n,l,type='text',v='',reqd=true)=>'<label class="field">'+l+'<input name="'+n+'" type="'+type+'" value="'+esc(v)+'" '+(reqd?'required':'')+(type==='number'?' min="1"':'')+'></label>';
const select=(n,l,opts,v='')=>'<label class="field">'+l+'<select name="'+n+'">'+opts.map(o=>{let [a,b]=Array.isArray(o)?o:[o,o];return '<option value="'+esc(a)+'" '+(a===v?'selected':'')+'>'+esc(b)+'</option>'}).join('')+'</select></label>';
const area=(n,l,v='')=>'<label class="field">'+l+'<textarea name="'+n+'">'+esc(v)+'</textarea></label>';
async function upload(file,pid,kind){if(!file?.size)throw Error('Pilih file terlebih dahulu.');if(file.size>25*1024*1024)throw Error('Maksimum 25 MB.');const path=pid+'/'+kind+'/'+uuid()+'-'+file.name.replace(/[^a-zA-Z0-9._-]/g,'_');if(live)await req('/storage/v1/object/academic-private/'+path,{method:'POST',headers:{'Content-Type':file.type||'application/octet-stream'},body:file});return path}
async function action(a){let [k,...rest]=a.split(':'),id=rest.join(':'),p=projects().find(p=>p.id===id);if(k==='refresh'){await load();render();toast('Data diperbarui.');return}if(k==='project-pay'){if(!p)throw Error('Proyek tidak ditemukan.');selected=id;tab='Payments';render();return}if(k==='logout'){sessionStorage.removeItem('ak-session');session=null;me=null;selected=null;page='Dashboard';login();return}if(k==='theme'){localStorage.setItem('ak-theme',localStorage.getItem('ak-theme')==='dark'?'light':'dark');render();return}if(k==='menu'){setDrawer(!$('.sidebar').classList.contains('open'));return}if(k==='close-menu'){setDrawer(false);return}if(['project-info','archive','restore','new-project','edit-project'].includes(k)&&!admin())throw Error('Hanya Admin yang berwenang.');if(['client-edit','client-password','client-projects'].includes(k)){
 if(!admin())throw Error('Hanya Admin yang berwenang.');
 const client=db.profiles.find(x=>x.id===id&&x.role==='client');if(!client)throw Error('Client tidak ditemukan.');
 if(k==='client-projects'){modal('Proyek '+client.name,projects().filter(x=>x.client_id===id).map(p=>'<div class="line"><strong>'+esc(p.title)+'</strong><br>'+pill(p.status)+' '+p.progress+'% '+bar(p.progress)+'</div>').join('')||empty('Belum ada proyek.'),async()=>{});return;}
 if(k==='client-edit'){modal('Edit client',input('name','Nama lengkap','text',client.name)+input('username','Username (opsional)','text',client.username||'',false)+input('email','Email','email',client.email),async d=>{
   d.name=d.name.trim();d.username=d.username.trim().toLowerCase();d.email=d.email.trim().toLowerCase();
   if(!d.name||d.name.length>120||d.username&&!/^[a-z0-9][a-z0-9_.-]{2,39}$/.test(d.username))throw Error('Nama atau username tidak valid.');
   if(live){await req('/functions/v1/manage-clients',{method:'POST',body:JSON.stringify({action:'update',id,...d})});await load()}else{Object.assign(client,d);save();await load()}
 });return;}
 modal('Reset password client',input('password','Password baru','password').replace('required','required minlength="8" maxlength="128" autocomplete="new-password"')+input('confirm','Konfirmasi password','password')+'<p class="muted">Berikan password baru secara pribadi kepada client.</p>',async d=>{
   if(d.password.length<8||d.password.length>128||d.password!==d.confirm)throw Error('Password minimal 8 karakter dan konfirmasi harus sama.');
   if(live)await req('/functions/v1/manage-clients',{method:'POST',body:JSON.stringify({action:'reset_password',id,password:d.password})});
   else toast('Mode demo tidak menyimpan password.');
 });return;
}if(k==='new-client'){if(!admin())throw Error('Hanya Admin yang berwenang.');modal('Tambah Client',input('name','Nama lengkap')+input('username','Username').replace('required','required pattern="[a-zA-Z0-9][a-zA-Z0-9_.-]{2,39}" autocomplete="off"')+input('email','Email','email')+input('password','Password awal','password').replace('required','required minlength="8" maxlength="128" autocomplete="new-password"')+input('confirm','Konfirmasi password','password').replace('required','required minlength="8" maxlength="128" autocomplete="new-password"')+'<p class="muted">Username 3–40 karakter. Password minimal 8 karakter. Role otomatis Client.</p>',async d=>{const name=d.name.trim(),username=d.username.trim().toLowerCase(),email=d.email.trim().toLowerCase();if(!name||! /^[a-z0-9][a-z0-9_.-]{2,39}$/.test(username))throw Error('Nama dan username valid wajib diisi.');if(d.password.length<8||d.password.length>128||d.password!==d.confirm)throw Error('Password minimal 8 karakter dan konfirmasi harus sama.');if(db.profiles.some(x=>x.username===username||x.email.toLowerCase()===email))throw Error('Username atau email sudah digunakan.');if(live){await req('/functions/v1/manage-clients',{method:'POST',body:JSON.stringify({action:'create',name,username,email,password:d.password})});await load()}else{db.profiles.push({id:uuid(),name,username,email,role:'client'});save();await load()}});return}if(k==='project-info'){if(!p||p.archived_at)throw Error('Pulihkan proyek terlebih dahulu.');modal('Edit informasi proyek',infoFields(p),async d=>write('projects',normalizeInfo(d),id));return}if(k==='archive'||k==='restore'){if(!p)throw Error('Proyek tidak ditemukan.');modal(k==='archive'?'Arsipkan proyek?':'Pulihkan proyek?', '<p class="section">'+esc(p.title)+' — '+(k==='archive'?'Proyek disembunyikan dari daftar aktif. Pembayaran, dokumen, dan riwayat tidak dihapus.':'Proyek kembali ke daftar aktif.')+'</p>',async()=>write('projects',{archived_at:k==='archive'?new Date().toISOString():null},id));return}if(k==='project'){selected=id;tab='Overview';render();void refreshClientDelivery();return}if(k==='back'){selected=null;render();return}if(k==='new-project'){
 const dialog=modal('Proyek baru',infoFields()+select('client_id','Client',db.profiles.filter(x=>x.role==='client').map(x=>[x.id,x.name]))+select('category','Jenis layanan',cat)+input('total','Nilai layanan (Rp)','number')+paymentFields()+area('notes','Catatan'),async d=>{
  initialInvoiceAmount(d.total,d.payment_mode,d.payment_mode_value);
  await write('projects',{...normalizeInfo(d),total:Number(d.total),
   payment_mode_value:d.payment_mode_value??null,status:'Awaiting Payment',progress:0,completed_steps:0});
 });
 bindPaymentFields(dialog);
 return;
}if(k==='checklist-add'){
 if(!canEditChecklist(p))throw Error('Checklist terkunci.');
 modal('Tambah Task','<label class="field">Nama task<input name="title" maxlength="150" required></label>',async d=>{
  const current=projects().find(project=>project.id===id);
  if(!canEditChecklist(current))throw Error('Checklist terkunci.');
  const steps=projectSteps(current);
  const title=d.title.trim();
  if(!title||Array.from(title).length>150)throw Error('Nama task harus berisi 1 sampai 150 karakter.');
  if(steps.length>=100)throw Error('Maksimal 100 task per proyek.');
  if(steps.includes(title))throw Error('Nama task sudah digunakan.');
  await saveProjectChecklist(current,[...steps,title],current.completed_steps??0);
 });
 return;
}if(k==='checklist-move'){
 const [projectId,from,to]=rest;
 await moveChecklistTask(projects().find(project=>project.id===projectId),Number(from),Number(to));
 return;
}if(k==='delivery-qa'){
 if(!admin()||!p)throw Error('Aksi ini hanya untuk Admin.');
 selected=id;tab='Tasks & QA';render();return;
}if(k==='mark-ready'){
 if(!canMarkReady(p))throw Error('Periksa syarat serah terima di panel File akhir / final.');
 const needsQaRecord = deliveryRequirements(p).qaCount===0;
 const qaNote = needsQaRecord ? '<p class="muted">Konfirmasi ini juga mencatat pemeriksaan QA pada proyek.</p>' : '';
 modal('Tandai Siap Diserahkan','<p class="section">Setelah disimpan, Client dapat melihat tagihan pelunasan atau mengakses file jika pembayaran sudah lunas.</p>'+qaNote+'<label class="payment-check"><input type="checkbox" name="confirmed" value="yes" required> Saya sudah memeriksa file final dan menyetujuinya untuk diserahkan.</label>',async d=>{
  if(d.confirmed!=='yes')throw Error('Konfirmasi pemeriksaan file final wajib diisi.');
  if(live){
   let result;
   try{
    result = await req('/rest/v1/rpc/confirm_final_delivery',{
     method:'POST',
     body:JSON.stringify({project_id:id,qa_confirmed:true})
    });
   }catch(error){
    if(/confirm_final_delivery|PGRST202/.test(error.message))throw Error('Fungsi serah terima belum terpasang. Jalankan migration_atomic_handover.sql di Supabase, lalu coba lagi.');
    throw error;
   }
   if(!['Ready for Delivery','Completed'].includes(result))throw Error('Supabase belum mengonfirmasi perubahan status.');
   await load();
  }else{
   const project = projects().find(row=>row.id===id);
   if(!canMarkReady(project))throw Error('Syarat serah terima berubah. Periksa kembali panel File akhir / final.');
   if(deliveryRequirements(project).qaCount===0){
    db.tasks.push({id:uuid(),project_id:id,title:'Pemeriksaan file final dikonfirmasi saat serah terima',assignee:me.id,done:true,kind:'qa'});
   }
   project.status='Ready for Delivery';
   save();
  }
  selected=id;tab='Overview';
 });return;
}if(k==='edit-project'){if(!p||p.archived_at||['Completed','Cancelled'].includes(p.status))throw Error('Proyek tidak dapat diubah.');modal('Update progres',select('status','Status berikutnya',nextStatuses(p),p.status)+input('deadline','Deadline','date',p.deadline||'',false)+area('notes','Catatan',p.notes),async d=>{d.progress=p.progress;d.stage=p.stage||0;d.deadline=d.deadline||null;if(!nextStatuses(p).includes(d.status))throw Error('Perubahan status tidak sesuai alur.');if(!paid(id)&&(d.progress>0||d.stage>0))throw Error('Pembayaran awal belum terverifikasi.');if(['Ready for Delivery','Completed'].includes(d.status)){const qa=items('tasks',id).filter(t=>t.kind==='qa');if(p.completed_steps!==projectSteps(p).length||d.progress!==100||!qa.length||qa.some(t=>!t.done)||!items('documents',id).some(x=>x.kind==='final'))throw Error('Progres 100%, checklist QA selesai dan dokumen final diperlukan.');}if(d.status==='Completed'&&(!paid(id,true)||d.progress!==100||!items('documents',id).some(x=>x.kind==='final')))throw Error('Pelunasan, dokumen final, dan progres 100% diperlukan.');await write('projects',d,id)});return}if(k==='payment-plan'){
 if(!admin()||!p||p.archived_at||p.status!=='Awaiting Payment'||!items('payments',id).every(y=>y.status==='Unpaid'&&!y.proof_path))throw Error('Skema hanya dapat diubah sebelum bukti pembayaran masuk.');
 const dialog=modal('Kelola skema invoice',paymentFields(p.payment_mode||'full',p.payment_mode_value),async d=>{
  const initial=initialInvoiceAmount(p.total,d.payment_mode,d.payment_mode_value);
  const value=d.payment_mode_value??null;
  if(live){
   await req('/rest/v1/rpc/set_payment_plan_value',{method:'POST',body:JSON.stringify({pid:id,mode:d.payment_mode,entered_value:value})});
  }else if(p.payment_mode!==d.payment_mode||Number(p.payment_mode_value)!==Number(value)){
   Object.assign(p,{payment_mode:d.payment_mode,payment_mode_value:value});
   db.payments=db.payments.filter(y=>y.project_id!==id);
   const invoice={project_id:id,status:'Unpaid',created_at:new Date().toISOString()};
   db.payments.push({...invoice,id:uuid(),stage:'initial',amount:initial});
   if(initial<p.total)db.payments.push({...invoice,id:uuid(),stage:'final',amount:p.total-initial});
   save();
  }
  await load();
 });
 bindPaymentFields(dialog,p.total);
 return;
}if(k==='invoice'){
 const x=db.payments.find(x=>x.id===id),project=x&&projects().find(p=>p.id===x.project_id);
 if(!x||!project)throw Error('Invoice tidak ditemukan.');
 const el=document.createElement('div');el.className='modal invoice-modal';
 el.innerHTML='<div class="card"><div class="row invoice-controls"><h2>'+(x.status==='Verified'?'Kuitansi':'Invoice')+'</h2><button type="button" class="btn" data-close>×</button></div>'+receipt(x,project)+'<div class="toolbar invoice-controls"><button type="button" class="btn primary" data-print>Cetak nota / PDF</button></div></div>';
 document.body.append(el);el.querySelector('[data-close]').onclick=()=>el.remove();el.querySelector('[data-print]').onclick=async ()=>{
  const images = Array.from(el.querySelectorAll('.receipt img'));
  try { await Promise.all(images.map(img=>img.decode())); }
  catch { toast('Gambar pada nota gagal dimuat. Buka kembali nota untuk mencoba lagi.'); return; }
  if(el.isConnected) window.print();
 };return;
}if(k==='proof'){
  const x=db.payments.find(x=>x.id===id),project=x&&projects().find(p=>p.id===x.project_id);
  if(!x||!project||project.archived_at||project.status==='Cancelled'||x.status==='Verified'||(x.stage==='final'&&!['Ready for Delivery','Completed'].includes(project.status)))throw Error('Tagihan tidak dapat diubah.');
  modal('Upload bukti transaksi', '<p class="section">'+esc(project.title)+' · '+money(x.amount)+'</p><p class="muted">Transfer sesuai nominal invoice. Bukti akan diperiksa manual oleh Admin.</p>'+input('reported_amount','Nominal yang Anda transfer (Rp)','number',x.reported_amount??x.amount).replace('min="1"','min="1" step="1"')+input('file','Pilih bukti transaksi (maks. 25 MB)','file').replace('type="file"','type="file" accept="image/jpeg,image/png,image/webp,application/pdf"'),async d=>{
    if(!['image/jpeg','image/png','image/webp','application/pdf'].includes(d.file?.type))throw Error('Gunakan JPG, PNG, WEBP atau PDF.');
    const amount=Number(d.reported_amount);if(!Number.isSafeInteger(amount)||amount<1)throw Error('Nominal transfer tidak valid.');
    const path=await upload(d.file,x.project_id,'proof');
    await write('payments',{proof_path:path,reported_amount:amount,status:'Waiting Verification'},id);
  });return;
}if(k==='verify'||k==='reject'){
  const x=db.payments.find(x=>x.id===id);
  if(!admin()||!x||!belongs(x.project_id)||x.status!=='Waiting Verification'||!x.proof_path)throw Error('Hanya admin dapat memverifikasi bukti yang sudah diunggah.');
  modal(k==='verify'?'Validasi transaksi bank':'Tolak pembayaran', '<div class="notice">Nominal invoice: '+money(x.amount)+'<br>Nominal dilaporkan: '+(x.reported_amount==null?'Belum tercatat':money(x.reported_amount))+'</div>'+input('received_amount','Nominal aktual yang masuk di rekening (Rp)','number',k==='verify'?'':0,k==='verify').replace('min="1"','min="0" step="1"')+(k==='verify'?'<label class="payment-check"><input type="checkbox" name="confirmed" value="yes" required> Saya sudah memeriksa mutasi rekening bank secara manual dan memastikan transaksi ini benar serta belum digunakan untuk invoice lain.</label>':'<p class="muted">Tolak apabila transaksi tidak ditemukan atau nominal berbeda.</p>')+area('reason','Catatan verifikasi'),async d=>{
    const received=d.received_amount===''?null:Number(d.received_amount);
    if(received!==null&&(!Number.isSafeInteger(received)||received<0))throw Error('Nominal aktual tidak valid.');
    if(k==='verify'&&(d.confirmed!=='yes'||received!==Number(x.amount)))throw Error('Konfirmasi bank wajib dan nominal aktual harus sama dengan invoice. Jika berbeda, gunakan Tolak pembayaran.');
    if(k==='reject'&&!d.reason.trim())throw Error('Masukkan alasan penolakan.');
    await write('payments',{status:k==='verify'?'Verified':'Rejected',reason:d.reason,received_amount:received},id,x.proof_path);
  });return;
}if(k==='share-review'){
 if(!canShareReview(p))throw Error('Hanya Admin dapat membagikan dokumen setelah pembayaran awal terverifikasi pada proyek aktif.');
 modal('Kirim dokumen / link untuk ditinjau', '<p class="section">'+esc(p.title)+'</p>'+input('name','Judul dokumen')+area('review_note','Catatan untuk Client')+'<p class="muted">Pilih satu: upload file atau link HTTPS yang telah diberikan akses kepada client.</p>'+input('file','Upload dokumen (maks. 25 MB)','file','',false)+input('link_url','Link dokumen (HTTPS)','url','',false),async d=>{
 const name=d.name.trim(),raw=d.link_url.trim(),hasFile=!!d.file?.size;
 if(!name||name.length>200)throw Error('Judul dokumen wajib diisi (maks. 200 karakter).');
 if(hasFile===!!raw)throw Error('Pilih tepat satu: file atau link.');
 const link=raw?validReviewUrl(raw):null;
 if(raw&&!link)throw Error('Gunakan link HTTPS yang valid.');
 const path=hasFile?await upload(d.file,id,'shared'):null;
 const version=1+Math.max(0,...items('documents',id).filter(x=>x.kind==='shared'&&x.name===name).map(x=>Number(x.version)||0));
 await write('documents',{project_id:id,name,path,link_url:link,review_note:d.review_note.trim(),kind:'shared',version,uploader:me.id});
 selected=id;tab='Overview';
 });return;
}if(k==='upload-final'){
 if(!canShareReview(p))throw Error('Upload final hanya untuk Admin pada proyek aktif dengan pembayaran awal terverifikasi.');
 modal('Upload file akhir', '<p class="notice">File ini terkunci untuk Client sampai seluruh pembayaran valid dan proyek siap diserahkan. Gunakan dokumen review untuk revisi bertahap.</p>'+input('file','File akhir (maks. 25 MB)','file'),async d=>{
 const path=await upload(d.file,id,'final');
 const version=1+Math.max(0,...items('documents',id).filter(x=>x.kind==='final'&&x.name===d.file.name).map(x=>Number(x.version)||0));
 await write('documents',{project_id:id,name:d.file.name,path,kind:'final',version,uploader:me.id});
 selected=id;tab='Overview';
 });return;
}if(k==='upload'){modal('Upload dokumen',select('kind','Visibilitas',admin()?(paid(id)?[['source','Dokumen sumber'],['internal','Internal'],['shared','Dibagikan'],['final','Final — terkunci']]:[['source','Dokumen sumber']]):[['source','Dokumen sumber']])+input('file','File','file'),async d=>{let path=await upload(d.file,id,d.kind),version=1+Math.max(0,...items('documents',id).filter(x=>x.name===d.file.name&&x.kind===d.kind).map(x=>x.version));await write('documents',{project_id:id,name:d.file.name,path,kind:d.kind,version,uploader:me.id})});return}if(k==='download'){if(!live){toast('Mode demo tidak menyimpan isi file.');return}let d=await req('/storage/v1/object/sign/academic-private/'+id,{method:'POST',body:JSON.stringify({expiresIn:60})});const link=document.createElement('a');link.href=cfg.url.replace(/\/$/,'')+(d.signedURL.startsWith('/storage/v1')?'':'/storage/v1')+d.signedURL;link.target='_blank';link.rel='noopener';link.click();return}if(k==='revision'){modal('Permintaan revisi',input('title','Detail revisi')+(admin()?select('category','Kategori',['Minor','Medium','Mayor']):''),async d=>write('revisions',{project_id:id,title:d.title,category:d.category||'Pending',status:'Pending'}));return}if(k==='rev-edit'){let r=db.revisions.find(x=>x.id===id);modal('Update revisi',select('category','Kategori',['Minor','Medium','Mayor'],r.category)+select('status','Status',['Pending','In Progress','Review','Completed'],r.status),async d=>write('revisions',d,id));return}if(k==='message'){modal('Kirim pesan',area('body','Pesan'),async d=>{if(!d.body.trim())throw Error('Pesan wajib diisi.');await write('messages',{project_id:id,sender:me.id,body:d.body})});return}if(k==='task'){modal('Checklist baru',input('title','Judul')+select('kind','Jenis',['task','qa'])+select('assignee','PIC',db.profiles.filter(x=>x.role==='admin').map(x=>[x.id,x.name]))+input('deadline','Deadline','date','',false),async d=>write('tasks',{project_id:id,...d,deadline:d.deadline||null,done:false}));return}if(k==='task-toggle'){let t=db.tasks.find(x=>x.id===id);await write('tasks',{done:!t.done},id);render()}}
root.addEventListener('click',async e=>{let b=e.target.closest('button');if(!b)return;try{if(b.dataset.group){const group=b.dataset.group;const opened=b.getAttribute('aria-expanded')!=='true';openGroups[group]=opened;b.setAttribute('aria-expanded',String(opened));b.querySelector('.chevron').textContent=opened?'−':'+';b.nextElementSibling.hidden=!opened;return}if(b.dataset.page){page=b.dataset.page;selected=null;render();void refreshClientDelivery()}else if(b.dataset.tab){tab=b.dataset.tab;render()}else if(b.dataset.action?.startsWith('demo-')){session={id:b.dataset.action};sessionStorage.setItem('ak-session',JSON.stringify(session));await load();render()}else if(b.dataset.action)await action(b.dataset.action)}catch(x){toast(x.message)}});
let checklistDrag = null;
root.addEventListener('dragstart',event=>{
 const handle=event.target.closest('.checklist-drag');
 const row=handle?.closest('[data-checklist-row]');
 if(!row||checklistSaving){if(handle)event.preventDefault();return;}
 checklistDrag={project:row.dataset.project,from:Number(row.dataset.checklistRow)};
 event.dataTransfer.effectAllowed='move';
 event.dataTransfer.setData('text/plain',row.dataset.checklistRow);
});
function checklistDropRow(event){
 const row=event.target.closest('[data-checklist-row]');
 if(!row||!checklistDrag||row.dataset.project!==checklistDrag.project)return null;
 const project=projects().find(p=>p.id===checklistDrag.project);
 const count=project?.completed_steps??0;
 return (checklistDrag.from<count)===(Number(row.dataset.checklistRow)<count)?row:null;
}
function clearChecklistDrag(){
 checklistDrag=null;
 root.querySelector('.checklist-drop-target')?.classList.remove('checklist-drop-target');
}
root.addEventListener('dragover',event=>{
 const row=checklistDropRow(event);
 root.querySelector('.checklist-drop-target')?.classList.remove('checklist-drop-target');
 if(!row)return;
 event.preventDefault();
 event.dataTransfer.dropEffect='move';
 row.classList.add('checklist-drop-target');
});
root.addEventListener('drop',async event=>{
 const row=checklistDropRow(event);
 if(!row)return;
 event.preventDefault();
 const {project,from}=checklistDrag;
 clearChecklistDrag();
 try{await moveChecklistTask(projects().find(p=>p.id===project),from,Number(row.dataset.checklistRow));}
 catch(error){toast(error.message);}
});
root.addEventListener('dragend',clearChecklistDrag);

root.addEventListener('change',async e=>{
 const box=e.target.closest('input[data-stage]');
 if(!box)return;
 const p=projects().find(x=>x.id===box.dataset.project);
 const count=p?.completed_steps??0, i=Number(box.dataset.stage);
 try{
  if(!p||!admin()||!paid(p.id)||p.archived_at||!['In Progress','Internal Review'].includes(p.status))throw Error('Checklist terkunci.');
  if((box.checked&&i!==count)||(!box.checked&&i!==count-1))throw Error('Centang tahapan secara berurutan.');
  document.querySelectorAll('input[data-stage]').forEach(x=>x.disabled=true);
  await saveProjectChecklist(p,projectSteps(p),count+(box.checked?1:-1));
  render();toast('Progres diperbarui.');
 }catch(err){render();toast(err.message);}
});
root.addEventListener('input',e=>{if(e.target.id==='client-search'){$('#client-results').innerHTML=clientList(e.target.value);return}if(e.target.id==='search'){let ps=listForPage().filter(p=>[p.title,p.category,p.status,p.description,p.priority,person(p.pic_id)].join(' ').toLowerCase().includes(e.target.value.toLowerCase()));$('#results').innerHTML=['Kelola Proyek','Arsip Proyek','Arsip Saya'].includes(page)?manageTable(ps):projectTable(ps)}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('.sidebar.open'))setDrawer(false)});
let refreshingClientDelivery = false;

function clientDeliveryVisible(){
 return live && session && me?.role === 'client' && (selected || page === 'Dashboard')
    && !document.hidden && !$('.modal') && !$('.sidebar.open');
}

async function refreshClientDelivery(){
 if(refreshingClientDelivery || !clientDeliveryVisible()) return;
 const previousSession = session;
 const previousData = db;
 refreshingClientDelivery = true;
 try {
  const [updatedProjects, updatedPayments, updatedDocuments] = await Promise.all([
   req('/rest/v1/projects?select=*', {cache:'no-store'}),
   req('/rest/v1/payments?select=*', {cache:'no-store'}),
   req('/rest/v1/documents?select=*', {cache:'no-store'})
  ]);
  if(!clientDeliveryVisible() || session !== previousSession || db !== previousData) return;
  const next = {projects: updatedProjects, payments: updatedPayments, documents: updatedDocuments};
  if(Object.keys(next).every(key => JSON.stringify(next[key]) === JSON.stringify(db[key]))) return;
  db = {...db, ...next};
  render();
 } catch (error) {
  console.debug('Pembaruan status Client gagal.', error.message);
 } finally {
  refreshingClientDelivery = false;
 }
}

window.addEventListener('focus', refreshClientDelivery);
document.addEventListener('visibilitychange', refreshClientDelivery);
if(live) window.setInterval(refreshClientDelivery, 30000);

(async()=>{try{if(session){await load();render()}else login()}catch(e){sessionStorage.removeItem('ak-session');session=null;login();toast(e.message)}})();
