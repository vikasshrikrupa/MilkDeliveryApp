/**
 * Authentication & Role Routing (index.html + shared guard helpers)
 */
(function () {
  const ROLE_ROUTES = {
    customer: './customer.html',
    agent: './agent.html',
    admin: './admin.html'
  };

  function requireRole(expectedRole) {
    const session = API.getSession(expectedRole);
    if (!session || !session.user) {
      window.location.replace('./index.html');
      return null;
    }
    if (expectedRole && session.user.role !== expectedRole) {
      window.location.replace(ROLE_ROUTES[session.user.role] || './index.html');
      return null;
    }
    return session;
  }

  function logout() {
    const session = API.getSession();
    API.setSession(null, session?.user?.role);
    window.location.replace('./index.html');
  }

  window.AUTH = { requireRole, logout, ROLE_ROUTES };

  // Register Service Worker for PWA installability
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  // Only run login form logic on index.html
  const form = document.getElementById('login-form');
  if (!form) return;

  const existing = API.getSession();
  // Do not auto-redirect from index.html if user explicitly wants to sign in as another role
  if (existing && existing.user && ROLE_ROUTES[existing.user.role] && !window.location.search.includes('switch=1')) {
    // Keep quick switch link available on portals
  }

  if (window.APP_CONFIG.USE_MOCK_DATA) {
    document.getElementById('demo-badge')?.classList.remove('hidden');
    document.getElementById('demo-card')?.classList.remove('hidden');
  }

  const phoneInput = document.getElementById('phone');
  const pinInput = document.getElementById('pin');
  const loginBtn = document.getElementById('login-btn');

  async function doLogin(phone, pin) {
    const cleanPhone = String(phone || '').replace(/\D/g, '');
    if (cleanPhone.length < 10) {
      API.showToast('Enter a valid 10-digit mobile number', 'error');
      return;
    }
    if (!/^\d{4}$/.test(pin)) {
      API.showToast('Enter your 4-digit numeric PIN', 'error');
      return;
    }

    loginBtn.disabled = true;
    loginBtn.textContent = 'Signing in...';
    try {
      const pinHash = await API.sha256(pin);
      const res = await API.call('login', { phone: cleanPhone, pinHash });
      API.setSession(res);
      API.showToast(`Welcome, ${res.user.name}!`, 'success');
      const target = ROLE_ROUTES[res.user.role] || './customer.html';
      setTimeout(() => window.location.replace(target), 250);
    } catch (err) {
      API.showToast(err.message || 'Sign in failed', 'error');
      loginBtn.disabled = false;
      loginBtn.textContent = 'Sign In';
    }
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    doLogin(phoneInput.value, pinInput.value);
  });

  document.querySelectorAll('.demo-fill').forEach((btn) => {
    btn.addEventListener('click', () => {
      phoneInput.value = btn.dataset.phone;
      pinInput.value = btn.dataset.pin;
      doLogin(btn.dataset.phone, btn.dataset.pin);
    });
  });

  document.getElementById('reset-demo-btn')?.addEventListener('click', () => {
    API.resetMockDB();
    API.showToast('Demo data reset to defaults', 'success');
  });
})();
