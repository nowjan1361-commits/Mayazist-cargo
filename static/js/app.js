const API = '';
let allData = [];
let allShenasname = [];
let deleteTarget = null;
let deleteType = null;
let charts = {};
let currentUser = null;
let notifPollInterval = null;

// ── CHART DEFAULTS ──
Chart.defaults.color = '#7B75A0';
Chart.defaults.font.family = 'Vazirmatn';

// ══════════════════════════════════════
// INIT
// ══════════════════════════════════════
async function init() {
  const res = await fetch(API + '/api/me');
  if (!res.ok) { window.location = '/login'; return; }
  currentUser = await res.json();

  document.getElementById('sidebarUsername').textContent = currentUser.username;
  const roleLabels = { admin: 'مدیر سیستم', editor: 'ویرایشگر', viewer: 'بیننده' };
  document.getElementById('sidebarRole').textContent = roleLabels[currentUser.role] || currentUser.role;

  if (currentUser.role === 'admin') {
    document.querySelectorAll('.admin-only').forEach(el => el.style.display = el.classList.contains('nav-group-label') ? 'block' : 'flex');
    document.querySelectorAll('.editor-only').forEach(el => el.style.display = 'flex');
  } else if (currentUser.role === 'editor') {
    document.querySelectorAll('.editor-only').forEach(el => el.style.display = 'flex');
  }

  // close notif dropdown on outside click
  document.addEventListener('click', e => {
    if (!e.target.closest('.notif-wrapper')) {
      document.getElementById('notifDropdown').classList.remove('open');
    }
  });

  loadDashboard();
  pollNotifications();
  notifPollInterval = setInterval(pollNotifications, 30000);
}

// ══════════════════════════════════════
// NAVIGATION
// ══════════════════════════════════════
const PAGE_TITLES = {
  dashboard: 'داشبورد', list: 'لیست کالاها', shenasname: 'شناسنامه کالا',
  reports: 'گزارشات', form: 'ثبت کالای جدید', users: 'مدیریت کاربران'
};

function showPage(name) {
  if (name === 'form' && currentUser.role === 'viewer') { showToast('دسترسی ندارید', 'error'); return; }
  if (name === 'users' && currentUser.role !== 'admin') { showToast('دسترسی ندارید', 'error'); return; }

  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  document.getElementById('page-' + name).classList.add('active');
  document.getElementById('pageTitle').textContent = PAGE_TITLES[name] || name;

  document.querySelectorAll('.nav-item').forEach(item => {
    const oc = item.getAttribute('onclick') || '';
    if (oc.includes(`'${name}'`)) item.classList.add('active');
  });

  if (name === 'dashboard')  loadDashboard();
  if (name === 'list')       loadList();
  if (name === 'shenasname') loadShenasname();
  if (name === 'reports')    loadReports();
  if (name === 'users')      loadUsers();
  if (name === 'form') {
    clearForm();
    document.getElementById('formTitle').textContent = '➕ ثبت کالای جدید';
  }
}

function toggleSidebar() {
  document.getElementById('sidebar').classList.toggle('open');
}

// ══════════════════════════════════════
// DASHBOARD
// ══════════════════════════════════════
async function loadDashboard() {
  const [statsRes, shRes, cargoRes] = await Promise.all([
    fetch(API + '/api/stats'),
    fetch(API + '/api/shenasname/stats'),
    fetch(API + '/api/cargo')
  ]);
  const stats = await statsRes.json();
  const shStats = await shRes.json();
  allData = await cargoRes.json();

  document.getElementById('stat-total').textContent = stats.total;
  const rasid = stats.by_status.find(s => s.vaziat_rasid === 'رسید شده');
  document.getElementById('stat-rasid').textContent = rasid ? rasid.c : 0;
  const pending = stats.by_status.find(s => s.vaziat_rasid === 'در انتظار رسید');
  document.getElementById('stat-pending').textContent = pending ? pending.c : 0;
  document.getElementById('stat-shenasname').textContent = shStats.total;

  renderRecent(stats.recent);
  renderRecentShenasname(shStats.recent);
  renderCharts(stats, shStats);

  // update takhir count badge
  const takhirRows = allData.filter(r =>
    r.fasele_tarikh || r.takhir_sodur_darkhast || r.takhir_tasvib_darkhast ||
    r.takhir_sodur_mojaz_tasvib || r.takhir_sodur_mojaz_vorod);
  document.getElementById('takhir-count').textContent = takhirRows.length + ' مورد';
}

function renderRecent(rows) {
  document.getElementById('recentBody').innerHTML = rows.length
    ? rows.map(r => `<tr>
        <td><strong style="color:var(--amber)">${r.kod_kala||'-'}</strong></td>
        <td>${r.sharh_kala||'-'}</td><td>${r.tedad_varede||'-'}</td>
        <td>${badge(r.vaziat_rasid)}</td><td>${badge(r.marhale_farayand)}</td>
        <td>${r.tarikh_vorod_anbar||'-'}</td></tr>`).join('')
    : emptyRow(6, 'کالایی ثبت نشده');
}

function renderRecentShenasname(rows) {
  document.getElementById('recentShenasname').innerHTML = rows.length
    ? rows.map(r => `<tr>
        <td><strong style="color:var(--amber)">${r.kod_kala||'-'}</strong></td>
        <td>${r.onvan_kala||'-'}</td><td>${r.gorooh_kala||'-'}</td>
        <td>${r.noe_kala||'-'}</td><td>${shBadge(r.vaziat)}</td>
        <td style="color:var(--text3);font-size:.78rem">${r.updated_at||'-'}</td></tr>`).join('')
    : emptyRow(6, 'شناسنامه‌ای ثبت نشده');
}

function renderCharts(stats, shStats) {
  const pal = ['#F59E0B','#34D399','#60A5FA','#F87171','#A78BFA','#FBBF24','#6EE7B7','#FCA5A5'];

  const mkDoughnut = (id, labels, values) => {
    if (charts[id]) charts[id].destroy();
    charts[id] = new Chart(document.getElementById(id), {
      type: 'doughnut',
      data: { labels, datasets: [{ data: values, backgroundColor: pal, borderWidth: 2, borderColor: '#1D1B2E', hoverOffset: 6 }] },
      options: {
        plugins: { legend: { display: true, position: 'bottom', labels: { color: '#7B75A0', padding: 14, font: { size: 11, weight: '600' }, boxWidth: 12, boxHeight: 12, borderRadius: 4 } } },
        responsive: true, maintainAspectRatio: true, cutout: '62%'
      }
    });
  };

  const mkBar = (id, labels, values) => {
    if (charts[id]) charts[id].destroy();
    charts[id] = new Chart(document.getElementById(id), {
      type: 'bar',
      data: { labels, datasets: [{ data: values, backgroundColor: pal.map(c => c + 'BB'), borderColor: pal, borderWidth: 0, borderRadius: 8, borderSkipped: false }] },
      options: {
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { color: '#7B75A0', font: { size: 11 } }, grid: { color: 'rgba(255,255,255,0.04)', drawBorder: false } },
          y: { ticks: { color: '#7B75A0', font: { size: 11 } }, grid: { color: 'rgba(255,255,255,0.04)', drawBorder: false }, beginAtZero: true }
        },
        responsive: true, maintainAspectRatio: true
      }
    });
  };

  mkDoughnut('chartStatus', stats.by_status.map(s => s.vaziat_rasid||'نامشخص'), stats.by_status.map(s => s.c));
  mkBar('chartCategory', stats.by_category.map(s => s.tabaghe_kala||'نامشخص'), stats.by_category.map(s => s.c));
  mkDoughnut('chartType', stats.by_type.map(s => s.noe_vorod||'نامشخص'), stats.by_type.map(s => s.c));
  mkDoughnut('chartShenasname', shStats.by_vaziat.map(s => s.vaziat||'نامشخص'), shStats.by_vaziat.map(s => s.c));
}

// ══════════════════════════════════════
// ACCORDION
// ══════════════════════════════════════
function toggleAccordion(id) {
  const body = document.getElementById(id);
  const arrow = document.getElementById('arrow-' + id);
  const isOpen = body.style.display !== 'none';
  body.style.display = isOpen ? 'none' : 'block';
  if (arrow) arrow.classList.toggle('open', !isOpen);
  if (!isOpen) {
    if (id === 'acc-takhir')    renderTakhir();
    if (id === 'acc-no-mojaz')  loadReport('no-mojaz');
    if (id === 'acc-no-elam')   loadReport('no-elam');
    if (id === 'acc-kasri')     loadReport('kasri');
  }
}

function renderTakhir() {
  const rows = allData.filter(r =>
    r.fasele_tarikh || r.takhir_sodur_darkhast || r.takhir_tasvib_darkhast ||
    r.takhir_sodur_mojaz_tasvib || r.takhir_sodur_mojaz_vorod);
  const tbody = document.getElementById('takhirBody');
  if (!tbody) return;
  tbody.innerHTML = rows.length
    ? rows.map(r => `<tr>
        <td><strong style="color:var(--amber)">${r.kod_kala||'-'}</strong></td>
        <td>${r.sharh_kala||'-'}</td>
        <td>${takhirCell(r.fasele_tarikh)}</td>
        <td>${takhirCell(r.takhir_sodur_darkhast)}</td>
        <td>${takhirCell(r.takhir_tasvib_darkhast)}</td>
        <td>${takhirCell(r.takhir_sodur_mojaz_tasvib)}</td>
        <td>${takhirCell(r.takhir_sodur_mojaz_vorod)}</td></tr>`).join('')
    : emptyRow(7, 'داده تاخیری ثبت نشده');
}

function takhirCell(val) {
  if (!val || val === '-') return `<span style="color:var(--text4)">—</span>`;
  const n = parseFloat(val);
  if (!isNaN(n)) {
    const cls = n > 10 ? 'badge-red' : n > 5 ? 'badge-amber' : 'badge-green';
    return `<span class="badge ${cls}">${val}</span>`;
  }
  return `<span style="color:var(--text2)">${val}</span>`;
}

// ══════════════════════════════════════
// REPORTS
// ══════════════════════════════════════
async function loadReports() {
  // Load counts for all sections
  const [r1, r2, r3] = await Promise.all([
    fetch(API + '/api/reports/no-mojaz'),
    fetch(API + '/api/reports/no-elam'),
    fetch(API + '/api/reports/kasri')
  ]);
  const [d1, d2, d3] = await Promise.all([r1.json(), r2.json(), r3.json()]);
  document.getElementById('count-no-mojaz').textContent = d1.length + ' مورد';
  document.getElementById('count-no-elam').textContent  = d2.length + ' مورد';
  document.getElementById('count-kasri').textContent    = d3.length + ' مورد';
  // cache
  window._reportCache = { 'no-mojaz': d1, 'no-elam': d2, kasri: d3 };
}

async function loadReport(type) {
  let data = window._reportCache && window._reportCache[type];
  if (!data) {
    const res = await fetch(API + '/api/reports/' + type);
    data = await res.json();
  }
  const tbody = document.getElementById('body-' + type);
  if (!tbody) return;

  if (type === 'no-mojaz') {
    tbody.innerHTML = data.length
      ? data.map(r => `<tr>
          <td><strong style="color:var(--amber)">${r.kod_kala||'-'}</strong></td>
          <td>${r.sharh_kala||'-'}</td><td>${r.tabaghe_kala||'-'}</td>
          <td>${r.darkhast_konande||'-'}</td><td>${r.tarikh_vorod_anbar||'-'}</td>
          <td>${badge(r.vaziat_rasid)}</td></tr>`).join('')
      : emptyRow(6, 'همه کالاها مجوز دارند ✅');
  }
  if (type === 'no-elam') {
    tbody.innerHTML = data.length
      ? data.map(r => `<tr>
          <td><strong style="color:var(--amber)">${r.kod_kala||'-'}</strong></td>
          <td>${r.sharh_kala||'-'}</td><td>${r.tabaghe_kala||'-'}</td>
          <td>${r.darkhast_konande||'-'}</td>
          <td>${r.shomare_darkhast_kharid||'<span style="color:var(--text4)">—</span>'}</td>
          <td>${r.tarikh_vorod_anbar||'-'}</td><td>${badge(r.vaziat_rasid)}</td></tr>`).join('')
      : emptyRow(7, 'همه کالاها اعلام نیاز دارند ✅');
  }
  if (type === 'kasri') {
    tbody.innerHTML = data.length
      ? data.map(r => `<tr>
          <td><strong style="color:var(--amber)">${r.kod_kala||'-'}</strong></td>
          <td>${r.sharh_kala||'-'}</td><td>${r.tabaghe_kala||'-'}</td>
          <td>${r.darkhast_konande||'-'}</td><td>${r.tedad_varede||'-'}</td>
          <td><span class="badge badge-red">${r.kasri_tedadi}</span></td>
          <td>${r.tarikh_vorod_anbar||'-'}</td><td>${badge(r.vaziat_rasid)}</td></tr>`).join('')
      : emptyRow(8, 'کسری یا سرک خریدی ثبت نشده ✅');
  }
}

// ══════════════════════════════════════
// LIST
// ══════════════════════════════════════
async function loadList() {
  const res = await fetch(API + '/api/cargo');
  allData = await res.json();
  renderTable(allData);
}

function renderTable(rows) {
  const canEdit = currentUser && currentUser.role !== 'viewer';
  const canDelete = currentUser && currentUser.role === 'admin';
  document.getElementById('mainBody').innerHTML = rows.length
    ? rows.map(r => `<tr>
        <td style="color:var(--text3)">${r.radif||r.id}</td>
        <td><strong style="color:var(--amber)">${r.kod_kala||'-'}</strong></td>
        <td>${r.sharh_kala||'-'}</td>
        <td>${r.tabaghe_kala||'-'}</td><td>${r.noe_vorod||'-'}</td>
        <td>${r.tedad_varede||'-'}</td>
        <td>${r.darkhast_konande||'-'}</td>
        <td>${r.tamin_konande||'-'}</td>
        <td>${r.tarikh_vorod_anbar||'-'}</td>
        <td>${badge(r.vaziat_rasid)}</td><td>${badge(r.marhale_farayand)}</td>
        <td>
          <div style="display:flex;gap:4px;justify-content:center">
            ${canEdit   ? `<button class="btn btn-sm btn-outline btn-icon" onclick="editItem(${r.id})" title="ویرایش">✏️</button>` : ''}
            ${canDelete ? `<button class="btn btn-sm btn-danger  btn-icon" onclick="confirmDelete(${r.id},'cargo')" title="حذف">🗑️</button>` : ''}
            ${!canEdit && !canDelete ? `<span style="color:var(--text4)">—</span>` : ''}
          </div>
        </td></tr>`).join('')
    : emptyRow(12, 'هیچ کالایی ثبت نشده');
}

function filterTable() {
  const q = document.getElementById('searchInput').value.toLowerCase();
  const status = document.getElementById('filterStatus').value;
  const stage  = document.getElementById('filterStage').value;
  renderTable(allData.filter(r =>
    (!q      || JSON.stringify(r).toLowerCase().includes(q)) &&
    (!status || r.vaziat_rasid    === status) &&
    (!stage  || r.marhale_farayand === stage)
  ));
}

// ══════════════════════════════════════
// CARGO FORM
// ══════════════════════════════════════
const FIELDS = ['radif','kod_kala','tarikh_faalsazi','shomare_elam_niaz','shomare_darkhast_kharid',
  'tarikh_sodur_darkhast','tarikh_tasvib_darkhast','kasri_tedadi','sabt_gozaresh_kharid',
  'tarikh_sodur_mojaz','shomare_rasid_anbar','tabaghe_kala','noe_vorod','sharh_kala',
  'vahed_sanjesh','tedad_varede','darkhast_konande','tamin_konande','tarikh_vorod_anbar',
  'vaziat_rasid','tarikh_odat','marhale_farayand','tozihaat'];

function clearForm() {
  document.getElementById('editId').value = '';
  FIELDS.forEach(f => { const el = document.getElementById('f-'+f); if (el) el.value = ''; });
}

function editItem(id) {
  if (currentUser.role === 'viewer') { showToast('دسترسی ندارید', 'error'); return; }
  const item = allData.find(r => r.id === id);
  if (!item) return;
  document.getElementById('editId').value = id;
  FIELDS.forEach(f => { const el = document.getElementById('f-'+f); if (el) el.value = item[f]||''; });
  document.getElementById('formTitle').textContent = '✏️ ویرایش کالا';
  showPage('form');
}

async function submitForm() {
  const kod  = document.getElementById('f-kod_kala').value.trim();
  const sharh = document.getElementById('f-sharh_kala').value.trim();
  if (!kod || !sharh) { showToast('کد کالا و شرح کالا الزامی است', 'error'); return; }

  const payload = {};
  FIELDS.forEach(f => { const el = document.getElementById('f-'+f); if (el) payload[f] = el.value||null; });

  const editId = document.getElementById('editId').value;
  const res = await fetch(API + (editId ? `/api/cargo/${editId}` : '/api/cargo'), {
    method: editId ? 'PUT' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const result = await res.json();
  if (result.success) {
    showToast(editId ? 'کالا ویرایش شد ✅' : 'کالا با موفقیت ثبت شد ✅', 'success');
    if (!editId) {
      sendBrowserNotif('ثبت کالای جدید', `${sharh} (${kod}) ثبت شد`);
    }
    clearForm();
    showPage('list');
  } else {
    showToast(result.error||'خطا در ذخیره‌سازی', 'error');
  }
}

// ══════════════════════════════════════
// SHENASNAME
// ══════════════════════════════════════
const SH_FIELDS = ['kod_kala','onvan_kala','vahed_sanjesh','gorooh_kala','noe_kala',
  'tarikh_ersal','vahed_darkhast','tarikh_faalsazi_kod','vaziat','tozihaat'];

async function loadShenasname() {
  const [res, statsRes] = await Promise.all([
    fetch(API + '/api/shenasname'),
    fetch(API + '/api/shenasname/stats')
  ]);
  allShenasname = await res.json();
  const stats = await statsRes.json();
  document.getElementById('sh-total').textContent = stats.total;
  const nahai = stats.by_vaziat.find(s => s.vaziat === 'نهایی');
  const pish  = stats.by_vaziat.find(s => s.vaziat === 'پیش‌نویس');
  document.getElementById('sh-nahai').textContent = nahai ? nahai.c : 0;
  document.getElementById('sh-pish').textContent  = pish  ? pish.c  : 0;
  renderShenasname(allShenasname);
}

function renderShenasname(rows) {
  const canEdit = currentUser && currentUser.role !== 'viewer';
  const canDelete = currentUser && currentUser.role === 'admin';
  document.getElementById('shenasname-body').innerHTML = rows.length
    ? rows.map(r => `<tr>
        <td style="color:var(--text3)">${r.id}</td>
        <td><strong style="color:var(--amber)">${r.kod_kala||'-'}</strong></td>
        <td>${r.onvan_kala||'-'}</td><td>${r.gorooh_kala||'-'}</td><td>${r.noe_kala||'-'}</td>
        <td>${r.vahed_sanjesh||'-'}</td><td>${r.vahed_darkhast||'-'}</td>
        <td>${r.tarikh_ersal||'-'}</td><td>${r.tarikh_faalsazi_kod||'-'}</td>
        <td>${shBadge(r.vaziat)}</td>
        <td style="color:var(--text3);font-size:.78rem">${r.updated_at||'-'}</td>
        <td>
          <div style="display:flex;gap:4px;justify-content:center">
            ${canEdit   ? `<button class="btn btn-sm btn-outline btn-icon" onclick="editShenasname(${r.id})" title="ویرایش">✏️</button>` : ''}
            ${canDelete ? `<button class="btn btn-sm btn-danger  btn-icon" onclick="confirmDelete(${r.id},'shenasname')" title="حذف">🗑️</button>` : ''}
            ${!canEdit && !canDelete ? `<span style="color:var(--text4)">—</span>` : ''}
          </div>
        </td></tr>`).join('')
    : emptyRow(12, 'شناسنامه‌ای ثبت نشده');
}

function filterShenasname() {
  const q = document.getElementById('shSearchInput').value.toLowerCase();
  const v = document.getElementById('shFilterVaziat').value;
  renderShenasname(allShenasname.filter(r =>
    (!q || JSON.stringify(r).toLowerCase().includes(q)) && (!v || r.vaziat === v)
  ));
}

function switchShTab(tab, btn) {
  document.getElementById('sh-tab-list').style.display = tab === 'list' ? 'block' : 'none';
  document.getElementById('sh-tab-form').style.display = tab === 'form' ? 'block' : 'none';
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  const idx = tab === 'list' ? 0 : 1;
  const btns = document.querySelectorAll('.tab-btn');
  if (btns[idx]) btns[idx].classList.add('active');
}

function clearShenasname() {
  document.getElementById('sh-editId').value = '';
  SH_FIELDS.forEach(f => { const el = document.getElementById('sh-'+f); if (el) el.value = f === 'vaziat' ? 'پیش‌نویس' : ''; });
  document.getElementById('shFormTitle').textContent = '🗂️ ثبت شناسنامه کالای جدید';
}

function editShenasname(id) {
  if (currentUser.role === 'viewer') { showToast('دسترسی ندارید', 'error'); return; }
  const item = allShenasname.find(r => r.id === id);
  if (!item) return;
  document.getElementById('sh-editId').value = id;
  SH_FIELDS.forEach(f => { const el = document.getElementById('sh-'+f); if (el) el.value = item[f]||''; });
  document.getElementById('shFormTitle').textContent = '✏️ ویرایش شناسنامه';
  switchShTab('form', null);
}

async function submitShenasname() {
  const onvan = document.getElementById('sh-onvan_kala').value.trim();
  if (!onvan) { showToast('عنوان کالا الزامی است', 'error'); return; }
  const payload = {};
  SH_FIELDS.forEach(f => { const el = document.getElementById('sh-'+f); if (el) payload[f] = el.value||null; });
  const editId = document.getElementById('sh-editId').value;
  const res = await fetch(API + (editId ? `/api/shenasname/${editId}` : '/api/shenasname'), {
    method: editId ? 'PUT' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const result = await res.json();
  if (result.success) {
    showToast(editId ? 'شناسنامه ویرایش شد ✅' : 'شناسنامه ثبت شد ✅', 'success');
    clearShenasname();
    switchShTab('list', null);
    loadShenasname();
  } else {
    showToast(result.error||'خطا در ذخیره‌سازی', 'error');
  }
}

// ══════════════════════════════════════
// NOTIFICATIONS
// ══════════════════════════════════════
async function pollNotifications() {
  const res = await fetch(API + '/api/notifications');
  const data = await res.json();
  const badge = document.getElementById('notifBadge');
  if (data.unread > 0) {
    badge.textContent = data.unread > 99 ? '99+' : data.unread;
    badge.style.display = 'flex';
  } else {
    badge.style.display = 'none';
  }
  renderNotifList(data.items);
}

function renderNotifList(items) {
  const list = document.getElementById('notifList');
  if (!items.length) {
    list.innerHTML = '<div class="notif-empty">📭 اعلانی وجود ندارد</div>';
    return;
  }
  list.innerHTML = items.map(n => `
    <div class="notif-item ${n.is_read ? '' : 'unread'}" onclick="readNotif(${n.id}, this)">
      <div class="notif-item-title">${n.title||''}</div>
      <div class="notif-item-body">${n.body||''}</div>
      <div class="notif-item-time">${n.created_at||''}</div>
    </div>`).join('');
}

async function readNotif(id, el) {
  await fetch(API + `/api/notifications/${id}/read`, { method: 'PUT' });
  el.classList.remove('unread');
  await pollNotifications();
}

async function markAllRead() {
  await fetch(API + '/api/notifications/read', { method: 'POST' });
  await pollNotifications();
}

function toggleNotifDropdown() {
  const dd = document.getElementById('notifDropdown');
  dd.classList.toggle('open');
  if (dd.classList.contains('open')) pollNotifications();
}

function sendBrowserNotif(title, body) {
  if (Notification.permission === 'granted') new Notification(title, { body });
  else if (Notification.permission !== 'denied') {
    Notification.requestPermission().then(p => {
      if (p === 'granted') new Notification(title, { body });
    });
  }
}

// ══════════════════════════════════════
// DELETE
// ══════════════════════════════════════
function confirmDelete(id, type) {
  deleteTarget = id; deleteType = type;
  document.getElementById('modal').style.display = 'flex';
  document.getElementById('confirmDelete').onclick = async () => {
    const url = type === 'shenasname' ? `/api/shenasname/${id}` : `/api/cargo/${id}`;
    await fetch(API + url, { method: 'DELETE' });
    closeModal();
    showToast('حذف شد ✅', 'success');
    if (type === 'shenasname') loadShenasname(); else loadList();
  };
}
function closeModal() { document.getElementById('modal').style.display = 'none'; }

// ══════════════════════════════════════
// USERS
// ══════════════════════════════════════
async function loadUsers() {
  const res = await fetch(API + '/api/users');
  const users = await res.json();
  const rLabel = { admin:'مدیر', editor:'ویرایشگر', viewer:'بیننده' };
  const rClass = { admin:'role-admin', editor:'role-editor', viewer:'role-viewer' };
  document.getElementById('usersBody').innerHTML = users.map(u => `<tr>
    <td style="color:var(--text3)">${u.id}</td>
    <td><strong>${u.username}</strong></td>
    <td><span class="role-badge ${rClass[u.role]}">${rLabel[u.role]||u.role}</span></td>
    <td>${u.vahed ? `<span class="badge badge-blue">${u.vahed}</span>` : '<span style="color:var(--text4)">—</span>'}</td>
    <td style="color:var(--text3);font-size:.8rem">${u.created_at||'-'}</td>
    <td>${u.username !== 'admin' ? `<button class="btn btn-sm btn-danger" onclick="deleteUser(${u.id},'${u.username}')">🗑️ حذف</button>` : '<span style="color:var(--text4)">—</span>'}</td>
  </tr>`).join('');
}

async function addUser() {
  const username = document.getElementById('u-username').value.trim();
  const password = document.getElementById('u-password').value;
  const role  = document.getElementById('u-role').value;
  const vahed = document.getElementById('u-vahed').value;
  if (!username || !password) { showToast('نام کاربری و رمز الزامی است', 'error'); return; }
  const res = await fetch(API + '/api/users', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, role, vahed })
  });
  const data = await res.json();
  if (data.success) {
    showToast('کاربر اضافه شد ✅', 'success');
    document.getElementById('u-username').value = '';
    document.getElementById('u-password').value = '';
    loadUsers();
  } else showToast(data.error||'خطا', 'error');
}

async function deleteUser(id, username) {
  if (!confirm(`آیا از حذف کاربر "${username}" مطمئن هستید؟`)) return;
  const res = await fetch(API + '/api/users/' + id, { method: 'DELETE' });
  const data = await res.json();
  if (data.success) { showToast('کاربر حذف شد', 'success'); loadUsers(); }
  else showToast(data.error||'خطا', 'error');
}

// ══════════════════════════════════════
// EXPORT
// ══════════════════════════════════════
function exportExcel() { window.location = API + '/api/export'; showToast('در حال دانلود فایل اکسل...', 'success'); }

// ══════════════════════════════════════
// TOAST
// ══════════════════════════════════════
function showToast(msg, type = '') {
  const t = document.getElementById('toast');
  t.textContent = msg; t.className = 'toast show ' + type;
  setTimeout(() => t.classList.remove('show'), 3200);
}

// ══════════════════════════════════════
// HELPERS
// ══════════════════════════════════════
function badge(val) {
  if (!val) return `<span class="badge badge-gray">—</span>`;
  const map = {
    'رسید شده':'badge-green','در انتظار رسید':'badge-amber','مرجوعی':'badge-red',
    'ناقص':'badge-amber','بسته':'badge-blue','باز':'badge-amber','در جریان':'badge-green'
  };
  return `<span class="badge ${map[val]||'badge-gray'}">${val}</span>`;
}

function shBadge(val) {
  if (!val) return `<span class="badge badge-gray">—</span>`;
  if (val === 'نهایی')    return `<span class="badge badge-green">✅ نهایی</span>`;
  if (val === 'پیش‌نویس') return `<span class="badge badge-yellow">📝 پیش‌نویس</span>`;
  return `<span class="badge badge-gray">${val}</span>`;
}

function emptyRow(cols, msg) {
  return `<tr><td colspan="${cols}" style="padding:28px;color:var(--text3);text-align:center;font-size:.88rem">${msg}</td></tr>`;
}

// ══════════════════════════════════════
// START
// ══════════════════════════════════════
init();
