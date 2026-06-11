// =====================================================================
// AULA FST - Data Layer v3
// Mode: API (server.js + db.json) dengan fallback ke localStorage
// Features: Upload, Stats, Theme, Notifications
// =====================================================================

const API_BASE = 'http://localhost:3000/api';
const LS_KEY   = 'aula_fst_v3';
const SES_KEY  = 'aula_fst_admin';
const THEME_KEY = 'aula_fst_theme';
const NOTIF_KEY = 'aula_fst_notifications';

// In-memory cache
let _cache = { bookings: [], aula: null, useAPI: false };

// ── Init ──
async function initData() {
  try {
    const r = await fetch(`${API_BASE}/aula`, { signal: AbortSignal.timeout(2000) });
    if (r.ok) {
      _cache.useAPI = true;
      await refreshCache();
      return;
    }
  } catch (_) {}
  // Fallback: localStorage
  _cache.useAPI = false;
  initLocalStorage();
  await refreshCache();
}

function initLocalStorage() {
  if (localStorage.getItem(LS_KEY)) return;
  const today = new Date();
  const fmt = d => d.toISOString().split('T')[0];
  const d1 = new Date(today); d1.setDate(today.getDate() + 2);
  const d2 = new Date(today); d2.setDate(today.getDate() + 4);
  const d3 = new Date(today); d3.setDate(today.getDate() + 6);
  const defaultData = {
    admin: { username: 'admin', password: 'admin123' },
    aula: {
      name: 'Aula FST', capacity: 100,
      location: 'Gedung Utama Fakultas Sains dan Teknologi, Lantai 2',
      facilities: ['AC', 'Proyektor', 'Sound System', 'WiFi', 'Kursi 100', 'Podium', 'Whiteboard'],
      openHour: 7, closeHour: 17
    },
    bookings: [
      { id:'BKG-DEMO001', bookingType:'daily', dates:[fmt(d1)], startTime:7, endTime:17, name:'Himpunan Mahasiswa FST', kegiatan:'Rapat Koordinasi Tahunan', organization:'HIMAFST', penanggung_jawab:'Himpunan Mahasiswa FST', phone:'081234567890', no_hp:'081234567890', email:'hima@fst.ac.id', purpose:'Rapat Koordinasi Tahunan', notes:'', dokumen:null, status:'approved', alasan_penolakan:null, created_at:new Date().toISOString(), createdAt:new Date().toISOString(), updated_at:null },
      { id:'BKG-DEMO002', bookingType:'hourly', dates:[fmt(d2)], startTime:8, endTime:12, name:'Dr. Ahmad Fauzi', kegiatan:'Seminar Nasional IoT', organization:'Prodi TI', penanggung_jawab:'Dr. Ahmad Fauzi', phone:'082345678901', no_hp:'082345678901', email:'ahmad@fst.ac.id', purpose:'Seminar Nasional IoT', notes:'Butuh setup proyektor', dokumen:null, status:'pending', alasan_penolakan:null, created_at:new Date().toISOString(), createdAt:new Date().toISOString(), updated_at:null },
      { id:'BKG-DEMO003', bookingType:'weekly', dates:[fmt(d3)], startTime:7, endTime:15, name:'BEM Fakultas', kegiatan:'Ospek Jurusan', organization:'BEM FST', penanggung_jawab:'BEM Fakultas', phone:'083456789012', no_hp:'083456789012', email:'bem@fst.ac.id', purpose:'Ospek Jurusan', notes:'', dokumen:null, status:'approved', alasan_penolakan:null, created_at:new Date().toISOString(), createdAt:new Date().toISOString(), updated_at:null }
    ]
  };
  localStorage.setItem(LS_KEY, JSON.stringify(defaultData));
}

function getLSData() { return JSON.parse(localStorage.getItem(LS_KEY) || '{}'); }
function setLSData(d) { localStorage.setItem(LS_KEY, JSON.stringify(d)); }

async function refreshCache() {
  if (_cache.useAPI) {
    const [br, ar] = await Promise.all([
      fetch(`${API_BASE}/bookings`).then(r=>r.json()).catch(()=>({success:false})),
      fetch(`${API_BASE}/aula`).then(r=>r.json()).catch(()=>({success:false}))
    ]);
    if (br.success) _cache.bookings = br.data;
    if (ar.success) _cache.aula     = ar.data;
  } else {
    const d = getLSData();
    _cache.bookings = d.bookings || [];
    _cache.aula     = d.aula     || null;
  }
}

// ── Read (sync from cache) ──
function getBookings()      { return _cache.bookings || []; }
function getAulaInfo()      { return _cache.aula; }
function getData()          { return getLSData(); }  // legacy compat
function saveData(d)        { setLSData(d); }        // legacy compat

// ── Write Operations (async) ──
async function addBooking(booking) {
  if (_cache.useAPI) {
    const r = await fetch(`${API_BASE}/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(booking)
    });
    const json = await r.json();
    if (!r.ok) throw new Error(json.message || 'Gagal membuat booking');
    await refreshCache();
    return json.data;
  } else {
    const d = getLSData();
    booking.id        = 'BKG-' + Date.now().toString(36).toUpperCase();
    booking.status    = 'pending';
    booking.alasan_penolakan = null;
    booking.created_at = new Date().toISOString();
    booking.createdAt = new Date().toISOString();
    booking.updated_at = null;
    d.bookings.unshift(booking);
    setLSData(d);
    await refreshCache();
    return booking;
  }
}

// Add booking with file upload (FormData)
async function addBookingWithFile(formData) {
  if (_cache.useAPI) {
    const r = await fetch(`${API_BASE}/bookings`, {
      method: 'POST',
      body: formData // Don't set Content-Type, let browser set multipart boundary
    });
    const json = await r.json();
    if (!r.ok) throw new Error(json.message || 'Gagal membuat booking');
    await refreshCache();
    return json.data;
  } else {
    // For localStorage mode, extract data from FormData (no file support)
    const booking = {};
    for (const [key, value] of formData.entries()) {
      if (key !== 'dokumen') {
        booking[key] = value;
      }
    }
    booking.startTime = parseInt(booking.startTime);
    booking.endTime = parseInt(booking.endTime);
    if (typeof booking.dates === 'string') {
      try { booking.dates = JSON.parse(booking.dates); } catch(e) { booking.dates = [booking.dates]; }
    }
    return await addBooking(booking);
  }
}

async function updateBooking(id, updates) {
  if (_cache.useAPI) {
    const r = await fetch(`${API_BASE}/bookings/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates)
    });
    const json = await r.json();
    if (!r.ok) throw new Error(json.message || 'Gagal update booking');
    await refreshCache();
    return json.data;
  } else {
    const d = getLSData();
    const idx = d.bookings.findIndex(b => b.id === id);
    if (idx !== -1) { 
      Object.assign(d.bookings[idx], updates); 
      d.bookings[idx].updated_at = new Date().toISOString();
      setLSData(d); 
    }
    await refreshCache();
    return d.bookings[idx];
  }
}

async function rejectBooking(id, alasan) {
  return await updateBooking(id, { status: 'rejected', alasan_penolakan: alasan });
}

async function approveBooking(id) {
  return await updateBooking(id, { status: 'approved', alasan_penolakan: null });
}

async function deleteBooking(id) {
  if (_cache.useAPI) {
    const r = await fetch(`${API_BASE}/bookings/${id}`, { method: 'DELETE' });
    const json = await r.json();
    if (!r.ok) throw new Error(json.message || 'Gagal hapus booking');
    await refreshCache();
  } else {
    const d = getLSData();
    d.bookings = d.bookings.filter(b => b.id !== id);
    setLSData(d);
    await refreshCache();
  }
}

// ── Track Booking (public) ──
async function trackBooking(id) {
  if (_cache.useAPI) {
    const r = await fetch(`${API_BASE}/bookings/track/${id}`);
    const json = await r.json();
    if (!r.ok) throw new Error(json.message || 'Reservasi tidak ditemukan');
    return json.data;
  } else {
    const d = getLSData();
    const booking = d.bookings.find(b => b.id === id);
    if (!booking) throw new Error('Reservasi tidak ditemukan. Pastikan ID booking benar.');
    return booking;
  }
}

// ── Stats ──
async function getStats() {
  if (_cache.useAPI) {
    try {
      const r = await fetch(`${API_BASE}/stats`);
      const json = await r.json();
      if (json.success) return json.data;
    } catch(e) {}
  }
  // Fallback: compute from cache
  const bookings = getBookings();
  const today = new Date().toISOString().split('T')[0];
  const currentMonth = today.substring(0, 7);
  const monthNames = ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
  
  const monthlyUsage = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date();
    d.setMonth(d.getMonth() - i);
    const ym = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
    const count = bookings.filter(b => b.dates && b.dates.some(date => date.startsWith(ym))).length;
    monthlyUsage.push({ month: monthNames[d.getMonth()], year: d.getFullYear(), label: `${monthNames[d.getMonth()]} ${d.getFullYear()}`, count });
  }

  const dayCount = [0,0,0,0,0,0,0];
  bookings.forEach(b => { if (b.dates) b.dates.forEach(d => { dayCount[new Date(d).getDay()]++; }); });

  return {
    total: bookings.length,
    pending: bookings.filter(b => b.status === 'pending').length,
    approved: bookings.filter(b => b.status === 'approved').length,
    rejected: bookings.filter(b => b.status === 'rejected').length,
    todayBookings: bookings.filter(b => b.dates && b.dates.includes(today)).length,
    monthBookings: bookings.filter(b => { const c = (b.created_at || b.createdAt || '').substring(0,7); return c === currentMonth; }).length,
    monthlyUsage,
    dayCount,
    aulaName: 'Aula FST'
  };
}

// ── Availability (sync from cache) ──
function getActiveBookings() {
  return getBookings().filter(b => b.status !== 'rejected');
}

function getSlotsForDate(dateStr) {
  return getActiveBookings()
    .filter(b => b.dates && b.dates.includes(dateStr))
    .map(b => ({ startTime:b.startTime, endTime:b.endTime, id:b.id, status:b.status, name: b.kegiatan || b.name, purpose: b.kegiatan || b.purpose }));
}

function getDateStatus(dateStr) {
  const slots = getSlotsForDate(dateStr);
  if (!slots.length) return 'free';
  const total = slots.reduce((s, x) => s + (x.endTime - x.startTime), 0);
  return total >= 10 ? 'full' : 'partial';
}

function getAvailableHours(dateStr) {
  const busy = new Array(10).fill(false);
  getActiveBookings().forEach(b => {
    if (b.dates && b.dates.includes(dateStr)) {
      for (let h = b.startTime; h < b.endTime; h++) {
        if (h >= 7 && h < 17) busy[h - 7] = true;
      }
    }
  });
  return busy.map((booked, i) => ({ hour: i + 7, booked }));
}

function checkConflict(dates, startTime, endTime, excludeId = null) {
  const active = getActiveBookings().filter(b => b.id !== excludeId);
  for (const date of dates) {
    for (const b of active) {
      if (b.dates && b.dates.includes(date)) {
        if (startTime < b.endTime && endTime > b.startTime) {
          return { conflict: true, booking: b, date };
        }
      }
    }
  }
  return { conflict: false };
}

// ── Auth ──
async function adminLogin(username, password) {
  if (_cache.useAPI) {
    const r = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    if (r.ok) { sessionStorage.setItem(SES_KEY, '1'); return true; }
    return false;
  } else {
    const d = getLSData();
    if (username === d.admin.username && password === d.admin.password) {
      sessionStorage.setItem(SES_KEY, '1'); return true;
    }
    return false;
  }
}

async function changePassword(oldPassword, newPassword) {
  if (_cache.useAPI) {
    const r = await fetch(`${API_BASE}/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ oldPassword, newPassword })
    });
    const json = await r.json();
    if (!r.ok) throw new Error(json.message);
    return true;
  } else {
    const d = getLSData();
    if (oldPassword !== d.admin.password) throw new Error('Password lama salah');
    d.admin.password = newPassword;
    setLSData(d);
    return true;
  }
}

function isAdminLoggedIn() { return sessionStorage.getItem(SES_KEY) === '1'; }
function adminLogout()      { sessionStorage.removeItem(SES_KEY); }

// ── Weekly Dates ──
function generateWeeklyDates(startDate, weeks, selectedDays) {
  const dates = [], start = new Date(startDate), total = weeks * 7;
  for (let i = 0; i < total; i++) {
    const cur = new Date(start); cur.setDate(start.getDate() + i);
    if (selectedDays.includes(cur.getDay())) dates.push(cur.toISOString().split('T')[0]);
  }
  return dates;
}

// ── Helpers ──
function formatDate(str) {
  if (!str) return ''; const [y,m,d] = str.split('-'); return `${d}/${m}/${y}`;
}
function formatDateTime(iso) {
  return new Date(iso).toLocaleDateString('id-ID', { day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' });
}
function formatTime(h) { return String(h).padStart(2,'0') + ':00'; }
function getBookingTypeLabel(t) { return { hourly:'Per Jam', daily:'Per Hari', weekly:'Per Minggu' }[t] || t; }
function getStatusBadge(status) {
  const m = { pending:['badge-warning','⏳','Menunggu'], approved:['badge-success','✅','Disetujui'], rejected:['badge-danger','❌','Ditolak'] };
  const [cls,ic,lbl] = m[status]||['badge-primary','?',status];
  return `<span class="badge ${cls}">${ic} ${lbl}</span>`;
}

function getStatusLabel(status) {
  const m = { pending: 'Menunggu Verifikasi', approved: 'Disetujui', rejected: 'Ditolak' };
  return m[status] || status;
}

// ── Toast ──
function showToast(message, type = 'info') {
  let c = document.getElementById('toast-container');
  if (!c) { c = document.createElement('div'); c.id='toast-container'; c.className='toast-container'; document.body.appendChild(c); }
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.innerHTML = `<span>${{success:'✅',error:'❌',warning:'⚠️',info:'ℹ️'}[type]||'ℹ️'}</span><span>${message}</span>`;
  c.appendChild(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => { t.classList.remove('show'); setTimeout(()=>t.remove(),400); }, 3500);
}

// ── Calendar Render ──
function renderCalendar(containerId, year, month, onSelect, selectedDate) {
  const container = document.getElementById(containerId);
  if (!container) return;
  const names = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
  const today = new Date(); today.setHours(0,0,0,0);
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month+1, 0).getDate();
  let days = '';
  for (let i=0;i<firstDay;i++) days+=`<div class="cal-day empty"></div>`;
  for (let d=1;d<=daysInMonth;d++) {
    const ds = `${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const dt = new Date(year,month,d);
    const isPast = dt < today;
    const status = getDateStatus(ds);
    const isSelected = ds === selectedDate;
    const isToday = dt.getTime()===today.getTime();
    let cls='cal-day';
    if (isPast) cls+=' past';
    else if(status==='full') cls+=' full';
    else if(status==='partial') cls+=' partial';
    else cls+=' available';
    if(isSelected) cls+=' selected';
    if(isToday) cls+=' today';
    const click = (!isPast&&status!=='full')?`onclick="calDayClick('${ds}')"` : '';
    days+=`<div class="${cls}" ${click}>${d}</div>`;
  }
  container.innerHTML=`
    <div class="calendar-wrap">
      <div class="calendar-header">
        <button class="cal-btn" onclick="calNav(-1)">‹</button>
        <span class="calendar-title">${names[month]} ${year}</span>
        <button class="cal-btn" onclick="calNav(1)">›</button>
      </div>
      <div class="calendar-grid">
        <div class="calendar-days-header">
          <span>Min</span><span>Sen</span><span>Sel</span><span>Rab</span><span>Kam</span><span>Jum</span><span>Sab</span>
        </div>
        <div class="calendar-days">${days}</div>
      </div>
      <div style="padding:0 1rem 1rem;">
        <div class="legend">
          <div class="legend-item"><div class="legend-dot" style="background:rgba(16,185,129,0.5)"></div>Tersedia</div>
          <div class="legend-item"><div class="legend-dot" style="background:rgba(245,158,11,0.5)"></div>Sebagian</div>
          <div class="legend-item"><div class="legend-dot" style="background:rgba(239,68,68,0.5)"></div>Penuh</div>
        </div>
      </div>
    </div>`;
}

// ── Theme ──
function initTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  if (saved) {
    document.documentElement.setAttribute('data-theme', saved);
  } else {
    // Default dark
    document.documentElement.setAttribute('data-theme', 'dark');
  }
  updateThemeIcon();
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') || 'dark';
  const next = current === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem(THEME_KEY, next);
  updateThemeIcon();
}

function updateThemeIcon() {
  const btn = document.getElementById('themeToggle');
  if (!btn) return;
  const theme = document.documentElement.getAttribute('data-theme') || 'dark';
  btn.innerHTML = theme === 'dark' ? '☀️' : '🌙';
  btn.title = theme === 'dark' ? 'Mode Terang' : 'Mode Gelap';
}

// ── In-App Notifications ──
function getNotifications() {
  try { return JSON.parse(localStorage.getItem(NOTIF_KEY) || '[]'); } catch(e) { return []; }
}

function addNotification(title, body, type = 'info') {
  const notifs = getNotifications();
  notifs.unshift({
    id: Date.now(),
    title,
    body,
    type,
    read: false,
    timestamp: new Date().toISOString()
  });
  // Keep only last 50
  if (notifs.length > 50) notifs.length = 50;
  localStorage.setItem(NOTIF_KEY, JSON.stringify(notifs));
  updateNotificationBadge();
  
  // Also try browser notification
  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification(title, { body, icon: 'icons/icon-192x192.png', badge: 'icons/icon-72x72.png' });
    } catch(e) {}
  }
}

function markNotificationRead(id) {
  const notifs = getNotifications();
  const n = notifs.find(n => n.id === id);
  if (n) n.read = true;
  localStorage.setItem(NOTIF_KEY, JSON.stringify(notifs));
  updateNotificationBadge();
}

function markAllNotificationsRead() {
  const notifs = getNotifications();
  notifs.forEach(n => n.read = true);
  localStorage.setItem(NOTIF_KEY, JSON.stringify(notifs));
  updateNotificationBadge();
}

function getUnreadCount() {
  return getNotifications().filter(n => !n.read).length;
}

function updateNotificationBadge() {
  const badge = document.getElementById('notifBadge');
  if (!badge) return;
  const count = getUnreadCount();
  badge.textContent = count;
  badge.style.display = count > 0 ? 'flex' : 'none';
}

function requestNotificationPermission() {
  if ('Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission();
  }
}

// ── Mode Indicator ──
function showModeIndicator() {
  const el = document.createElement('div');
  el.style.cssText = `position:fixed;bottom:1rem;left:1rem;z-index:999;font-size:0.75rem;padding:0.35rem 0.75rem;border-radius:100px;font-weight:600;`;
  if (_cache.useAPI) {
    el.style.background = 'rgba(16,185,129,0.15)';
    el.style.color = '#10b981';
    el.style.border = '1px solid rgba(16,185,129,0.3)';
    el.textContent = '🟢 Terhubung ke Server';
  } else {
    el.style.background = 'rgba(245,158,11,0.15)';
    el.style.color = '#f59e0b';
    el.style.border = '1px solid rgba(245,158,11,0.3)';
    el.textContent = '🟡 Mode Offline (localStorage)';
  }
  document.body.appendChild(el);
}

// ── Chart Drawing (Canvas) ──
function drawBarChart(canvasId, labels, data, color = '#4f9cf9') {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  ctx.scale(dpr, dpr);
  const W = rect.width, H = rect.height;
  const padding = { top: 20, right: 20, bottom: 40, left: 40 };
  const chartW = W - padding.left - padding.right;
  const chartH = H - padding.top - padding.bottom;
  const maxVal = Math.max(...data, 1);
  const barW = chartW / labels.length * 0.6;
  const gap = chartW / labels.length;

  ctx.clearRect(0, 0, W, H);
  
  // Get theme colors
  const isDark = document.documentElement.getAttribute('data-theme') !== 'light';
  const textColor = isDark ? '#94a3b8' : '#64748b';
  const gridColor = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)';

  // Grid lines
  ctx.strokeStyle = gridColor;
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = padding.top + chartH - (chartH / 4) * i;
    ctx.beginPath();
    ctx.moveTo(padding.left, y);
    ctx.lineTo(W - padding.right, y);
    ctx.stroke();
    ctx.fillStyle = textColor;
    ctx.font = '11px Inter, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(Math.round(maxVal / 4 * i), padding.left - 8, y + 4);
  }

  // Bars
  data.forEach((val, i) => {
    const x = padding.left + gap * i + (gap - barW) / 2;
    const barH = (val / maxVal) * chartH;
    const y = padding.top + chartH - barH;

    // Gradient bar
    const grad = ctx.createLinearGradient(x, y, x, y + barH);
    grad.addColorStop(0, color);
    grad.addColorStop(1, color + '60');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(x, y, barW, barH, [4, 4, 0, 0]);
    ctx.fill();

    // Label
    ctx.fillStyle = textColor;
    ctx.font = '11px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(labels[i], x + barW / 2, H - padding.bottom + 16);
    
    // Value on top
    if (val > 0) {
      ctx.fillStyle = isDark ? '#f1f5f9' : '#1e293b';
      ctx.font = 'bold 12px Inter, sans-serif';
      ctx.fillText(val, x + barW / 2, y - 6);
    }
  });
}

function drawDonutChart(canvasId, values, colors, labels) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  ctx.scale(dpr, dpr);
  const W = rect.width, H = rect.height;
  const cx = W / 2, cy = H / 2 - 10;
  const radius = Math.min(W, H) / 2 - 30;
  const innerRadius = radius * 0.6;
  const total = values.reduce((a, b) => a + b, 0);
  
  const isDark = document.documentElement.getAttribute('data-theme') !== 'light';
  
  if (total === 0) {
    ctx.fillStyle = isDark ? '#1e293b' : '#e2e8f0';
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.arc(cx, cy, innerRadius, 0, Math.PI * 2, true);
    ctx.fill();
    ctx.fillStyle = isDark ? '#64748b' : '#94a3b8';
    ctx.font = '14px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Tidak ada data', cx, cy + 5);
    return;
  }

  let startAngle = -Math.PI / 2;
  values.forEach((val, i) => {
    const sliceAngle = (val / total) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, startAngle, startAngle + sliceAngle);
    ctx.arc(cx, cy, innerRadius, startAngle + sliceAngle, startAngle, true);
    ctx.closePath();
    ctx.fillStyle = colors[i];
    ctx.fill();
    startAngle += sliceAngle;
  });

  // Center text
  ctx.fillStyle = isDark ? '#f1f5f9' : '#1e293b';
  ctx.font = 'bold 24px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(total, cx, cy + 2);
  ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
  ctx.font = '11px Inter, sans-serif';
  ctx.fillText('Total', cx, cy + 18);

  // Legend below
  const legendY = cy + radius + 20;
  const legendItemWidth = W / labels.length;
  labels.forEach((label, i) => {
    const x = legendItemWidth * i + legendItemWidth / 2;
    ctx.fillStyle = colors[i];
    ctx.beginPath();
    ctx.arc(x - 20, legendY, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = isDark ? '#94a3b8' : '#64748b';
    ctx.font = '11px Inter, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`${label} (${val(values[i], total)})`, x - 12, legendY + 4);
  });

  function val(v, t) { return t > 0 ? Math.round(v/t*100) + '%' : '0%'; }
}

// Init theme on load
initTheme();
