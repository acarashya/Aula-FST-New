// =====================================================================
// AULA FST - In-App Notification System
// =====================================================================

function initNotificationUI() {
  const panel = document.getElementById('notifPanel');
  if (!panel) return;
  
  // Close panel when clicking outside
  document.addEventListener('click', (e) => {
    const btn = document.querySelector('button[onclick*="notifPanel"]');
    if (!panel.contains(e.target) && btn && !btn.contains(e.target)) {
      panel.classList.remove('show');
    }
  });

  // Render initial list
  renderNotifications();
  
  // Setup interval to periodically check for changes
  setInterval(() => {
    updateNotificationBadge();
    if (panel.classList.contains('show')) renderNotifications();
  }, 2000);

  // Ask for browser push permissions after a short delay
  setTimeout(requestNotificationPermission, 3000);
}

function renderNotifications() {
  const body = document.getElementById('notifBody');
  if (!body) return;
  
  const notifs = getNotifications();
  
  if (notifs.length === 0) {
    body.innerHTML = '<div class="notif-empty">Tidak ada notifikasi</div>';
    return;
  }
  
  let html = '';
  notifs.forEach(n => {
    const timeStr = formatNotifTime(n.timestamp);
    const unreadCls = n.read ? '' : 'unread';
    html += `
      <div class="notif-item ${unreadCls}" onclick="handleNotifClick(${n.id})">
        <div style="display:flex;gap:0.75rem;align-items:flex-start;">
          <div style="font-size:1.2rem;margin-top:0.2rem;">${getNotifIcon(n.type)}</div>
          <div style="flex:1;">
            <div class="notif-item-title" style="color:var(--text-primary);">${n.title}</div>
            <div class="notif-item-body">${n.body}</div>
            <div class="notif-item-time">${timeStr}</div>
          </div>
          ${!n.read ? '<div style="width:8px;height:8px;background:var(--primary);border-radius:50%;margin-top:0.3rem;"></div>' : ''}
        </div>
      </div>
    `;
  });
  
  body.innerHTML = html;
  updateNotificationBadge();
}

function handleNotifClick(id) {
  markNotificationRead(id);
  renderNotifications();
  // Optional: redirect logic based on type if needed
  // window.location.href = 'status.html';
}

function getNotifIcon(type) {
  const icons = { info: '💡', success: '✅', warning: '⚠️', error: '❌' };
  return icons[type] || '🔔';
}

function formatNotifTime(iso) {
  const d = new Date(iso);
  const now = new Date();
  const diff = now - d;
  
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Baru saja';
  if (mins < 60) return `${mins} mnt lalu`;
  
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} jam lalu`;
  
  const days = Math.floor(hours / 24);
  if (days === 1) return 'Kemarin';
  if (days < 7) return `${days} hari lalu`;
  
  return d.toLocaleDateString('id-ID', { day:'numeric', month:'short' });
}

// Ensure globally available
window.initNotificationUI = initNotificationUI;
window.renderNotifications = renderNotifications;
window.handleNotifClick = handleNotifClick;
