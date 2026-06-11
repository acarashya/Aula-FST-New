// =====================================================================
// AULA FST - PWA Registration & Lifecycle
// =====================================================================

// Splash Screen Logic
document.addEventListener('DOMContentLoaded', () => {
  // Splash Screen Element (fallback jika tidak ada di HTML utama)
  let splash = document.getElementById('pwa-splash');
  if (!splash && window.location.pathname.endsWith('index.html') || window.location.pathname === '/') {
    splash = document.createElement('div');
    splash.id = 'pwa-splash';
    splash.innerHTML = `
      <div class="pwa-splash-content">
        <div class="pwa-splash-logo">
          <img src="icons/icon-192x192.png" width="120" height="120" alt="Aula FST Logo">
        </div>
        <div class="pwa-splash-title">Aula FST</div>
        <div class="pwa-splash-sub">Sistem Reservasi Fakultas Sains dan Teknologi</div>
        <div class="pwa-splash-loader"><div class="pwa-splash-loader-bar"></div></div>
      </div>
    `;
    document.body.appendChild(splash);
  }

  // Remove splash after 1.5s
  if (splash) {
    setTimeout(() => {
      splash.classList.add('fade-out');
      setTimeout(() => splash.remove(), 500);
    }, 1500);
  }
});

// Service Worker Registration & Update Flow
let deferredPrompt;
const installBanner = document.getElementById('pwa-install-banner');
const installBtn = document.getElementById('pwa-install');
const dismissBtn = document.getElementById('pwa-dismiss');
const updateBar = document.getElementById('pwa-update-bar');
const updateBtn = document.getElementById('pwa-update-btn');
const iosHint = document.getElementById('ios-install-hint');

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/service-worker.js')
      .then(registration => {
        console.log('[PWA] ServiceWorker registered with scope:', registration.scope);

        // Listen for updates
        registration.addEventListener('updatefound', () => {
          const newWorker = registration.installing;
          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              // Show update bar
              if (updateBar) updateBar.classList.add('show');
            }
          });
        });
      })
      .catch(err => {
        console.error('[PWA] ServiceWorker registration failed:', err);
      });
  });

  // Handle Update Button Click
  if (updateBtn) {
    updateBtn.addEventListener('click', () => {
      updateBar.classList.remove('show');
      window.location.reload(true);
    });
  }
}

// Handle Install Prompt (Android/Desktop)
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  
  // Show banner after 2 seconds
  setTimeout(() => {
    if (installBanner && !localStorage.getItem('pwa_dismissed')) {
      installBanner.classList.add('show');
    }
  }, 2000);
});

if (installBtn) {
  installBtn.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    installBanner.classList.remove('show');
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    console.log(`[PWA] User prompt outcome: ${outcome}`);
    deferredPrompt = null;
  });
}

if (dismissBtn) {
  dismissBtn.addEventListener('click', () => {
    installBanner.classList.remove('show');
    localStorage.setItem('pwa_dismissed', 'true');
  });
}

// Detect iOS & Show Hint
const isIos = () => {
  const userAgent = window.navigator.userAgent.toLowerCase();
  return /iphone|ipad|ipod/.test(userAgent);
};
const isInStandaloneMode = () => ('standalone' in window.navigator) && (window.navigator.standalone);

if (isIos() && !isInStandaloneMode() && !localStorage.getItem('ios_hint_dismissed')) {
  setTimeout(() => {
    if (iosHint) {
      iosHint.classList.add('show');
      setTimeout(() => {
        iosHint.classList.remove('show');
        localStorage.setItem('ios_hint_dismissed', 'true');
      }, 5000); // Hide after 5 seconds
    }
  }, 3000);
}
