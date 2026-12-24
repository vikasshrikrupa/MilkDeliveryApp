/**
 * Customer Portal Logic (customer.html)
 */
(function () {
  const session = AUTH.requireRole('customer');
  if (!session) return;

  if (window.APP_CONFIG.USE_MOCK_DATA) {
    document.getElementById('demo-badge')?.classList.remove('hidden');
  }
  document.getElementById('logout-btn').addEventListener('click', AUTH.logout);

  const state = {
    user: session.user,
    config: {},
    zones: [],
    products: [],
    subscriptions: [],
    orders: [],
    transactions: [],
    cart: {}, // { product_id: qty }
    activeCategory: 'All',
    activeSubProduct: null
  };

  // ---------- Navigation ----------
  const tabs = ['home', 'plans', 'orders', 'wallet'];
  function switchTab(tab) {
    tabs.forEach((t) => {
      document.getElementById(`tab-${t}`).classList.toggle('hidden', t !== tab);
    });
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tab);
    });
    updateCartBar();
  }
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
  document.getElementById('go-add-sub-btn').addEventListener('click', () => switchTab('home'));

  // Modal helpers
  function openModal(id) { document.getElementById(id).classList.add('open'); }
  function closeModal(id) { document.getElementById(id).classList.remove('open'); }
  document.querySelectorAll('.close-modal').forEach((b) => {
    b.addEventListener('click', () => closeModal(b.dataset.close));
  });

  // ---------- Load Data ----------
  async function loadAll(force = false) {
    try {
      const [boot, dash] = await Promise.all([
        API.getBootstrap(force),
        API.call('getCustomerDashboard', { userId: state.user.user_id })
      ]);
      state.config = boot.config || {};
      state.zones = boot.zones || [];
      state.products = (boot.products || []).filter((p) => p.is_active);
      state.user = dash.user;
      state.subscriptions = dash.subscriptions || [];
      state.orders = dash.orders || [];
      state.transactions = dash.transactions || [];

      renderHeaderAndGate();
      renderCategories();
      renderProducts();
      renderPlans();
      renderOrders();
      renderWallet();
      updateCartBar();

      // Background-refresh cached bootstrap so Admin product/zone edits appear right away
      if (!force) {
        API.getBootstrap(true).then((fresh) => {
          state.config = fresh.config || {};
          state.zones = fresh.zones || [];
          state.products = (fresh.products || []).filter((p) => p.is_active);
          renderHeaderAndGate();
          renderCategories();
          renderProducts();
          renderPlans();
        }).catch(() => {});
      }
    } catch (err) {
      API.showToast(err.message || 'Failed to load data', 'error');
    }
  }

  function currentZone() {
    return state.zones.find((z) => z.zone_id === state.user.zone_id);
  }

  function isOrderingAllowed() {
    const z = currentZone();
    return state.config.store_open === 'true' && z && z.is_active;
  }

  // ---------- Header, Store Banner & Cutoff Countdown ----------
  function renderHeaderAndGate() {
    document.getElementById('cust-greeting').textContent = `Hi, ${state.user.name.split(' ')[0]}`;
    const z = currentZone();
    document.getElementById('cust-zone-label').textContent = z ? `${z.area_name} (${z.pincode})` : 'Select Area';
    document.getElementById('slot-pill').textContent = z ? z.morning_slot.split(' - ')[0] : '6:00 AM';

    const storeBanner = document.getElementById('store-banner');
    const isOpen = state.config.store_open === 'true';
    storeBanner.className = `status-banner ${isOpen ? 'open' : 'closed'}`;
    document.getElementById('store-status-text').textContent = isOpen
      ? 'Open for Tomorrow Morning'
      : 'Store Closed for Pre-Orders';

    const oob = document.getElementById('out-of-zone-banner');
    if (!z || !z.is_active) oob.classList.remove('hidden');
    else oob.classList.add('hidden');

    if (!state.user.zone_id && !sessionStorage.getItem('pf_zone_prompted')) {
      sessionStorage.setItem('pf_zone_prompted', '1');
      openZoneModal();
    }
  }

  function updateCutoffCountdown() {
    const cutoff = state.config.cutoff_time || window.APP_CONFIG.DEFAULT_CUTOFF_TIME;
    const [hh, mm] = cutoff.split(':').map(Number);
    const now = new Date();
    const target = new Date();
    target.setHours(hh, mm, 0, 0);
    const el = document.getElementById('cutoff-countdown');
    if (!el) return;
    const diff = target - now;
    if (diff <= 0) {
      el.textContent = `Cutoff (${cutoff}) passed — orders schedule for next cycle`;
    } else {
      const hrs = Math.floor(diff / 3600000);
      const mins = Math.floor((diff % 3600000) / 60000);
      el.textContent = `Order within ${hrs}h ${mins}m (cutoff ${cutoff})`;
    }
  }
  setInterval(updateCutoffCountdown, 30000);

  // ---------- Zone Modal ----------
  function openZoneModal() {
    const sel = document.getElementById('zone-select');
    sel.innerHTML = state.zones.map((z) =>
      `<option value="${z.zone_id}" ${z.zone_id === state.user.zone_id ? 'selected' : ''}>
        ${z.area_name} (${z.pincode}) ${z.is_active ? '' : '— Coming Soon'}
      </option>`
    ).join('');
    document.getElementById('zone-address').value = state.user.address || '';
    openModal('zone-modal');
  }
  document.getElementById('open-zone-btn').addEventListener('click', openZoneModal);

  document.getElementById('gps-check-btn').addEventListener('click', () => {
    if (!navigator.geolocation) {
      API.showToast('GPS not supported in this browser', 'warn');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      () => API.showToast('Location detected! Please confirm your area from the list.', 'success'),
      () => API.showToast('Could not access GPS. Select area manually.', 'warn')
    );
  });

  document.getElementById('save-zone-btn').addEventListener('click', async () => {
    const zoneId = document.getElementById('zone-select').value;
    const address = document.getElementById('zone-address').value.trim();
    try {
      const res = await API.call('updateCustomerZone', {
        userId: state.user.user_id,
        zoneId,
        address
      });
      state.user = res.user;
      closeModal('zone-modal');
      renderHeaderAndGate();
      renderProducts();
      API.showToast('Delivery area updated', 'success');
    } catch (err) {
      API.showToast(err.message, 'error');
    }
  });

  document.getElementById('notify-launch-btn').addEventListener('click', () => {
    API.showToast('Saved! We will notify you on WhatsApp when we launch here.', 'success');
  });

  // ---------- Categories & Products ----------
  function renderCategories() {
    const cats = ['All', ...new Set(state.products.map((p) => p.category))];
    const row = document.getElementById('category-pills');
    row.innerHTML = cats.map((c) =>
      `<button type="button" class="pill ${c === state.activeCategory ? 'active' : ''}" data-cat="${c}">${c}</button>`
    ).join('');
    row.querySelectorAll('.pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeCategory = btn.dataset.cat;
        renderCategories();
        renderProducts();
      });
    });
  }

  function renderProducts() {
    updateCutoffCountdown();
    const list = document.getElementById('product-list');
    const items = state.activeCategory === 'All'
      ? state.products
      : state.products.filter((p) => p.category === state.activeCategory);

    if (!items.length) {
      list.innerHTML = `<div class="empty-state"><div class="empty-icon">🥛</div>No products in this category.</div>`;
      return;
    }

    const canOrder = isOrderingAllowed();
    list.innerHTML = items.map((p) => {
      const qty = state.cart[p.product_id] || 0;
      const isImg = p.image_url && (p.image_url.startsWith('http') || p.image_url.startsWith('./') || p.image_url.startsWith('assets/'));
      return `
        <article class="product-card">
          <div class="product-img">${isImg ? `<img src="${p.image_url}" alt="${p.name}" loading="lazy" />` : (p.image_url || '🥛')}</div>
          <div class="product-info">
            <div class="product-name">${p.name}</div>
            <div class="product-meta">${p.unit} · ${p.stock > 0 ? `${p.stock} left` : 'Out of stock'}</div>
            <div class="product-price-row">
              <span class="product-price num">${API.formatCurrency(p.price)}</span>
              <div style="display:flex;align-items:center;gap:6px;">
                ${p.allow_subscription ? `<button type="button" class="btn btn-soft btn-sm sub-open-btn" data-id="${p.product_id}" ${!canOrder ? 'disabled' : ''}>Subscribe</button>` : ''}
                ${qty > 0 ? `
                  <div class="qty-stepper">
                    <button type="button" class="qty-dec" data-id="${p.product_id}">−</button>
                    <span class="num">${qty}</span>
                    <button type="button" class="qty-inc" data-id="${p.product_id}">+</button>
                  </div>
                ` : `
                  <button type="button" class="btn btn-primary btn-sm qty-inc" data-id="${p.product_id}" ${(!canOrder || p.stock <= 0) ? 'disabled' : ''}>+ Add</button>
                `}
              </div>
            </div>
          </div>
        </article>
      `;
    }).join('');

    list.querySelectorAll('.qty-inc').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.dataset.id;
        state.cart[id] = (state.cart[id] || 0) + 1;
        renderProducts();
        updateCartBar();
      });
    });
    list.querySelectorAll('.qty-dec').forEach((b) => {
      b.addEventListener('click', () => {
        const id = b.dataset.id;
        if ((state.cart[id] || 0) <= 1) delete state.cart[id];
        else state.cart[id] -= 1;
        renderProducts();
        updateCartBar();
      });
    });
    list.querySelectorAll('.sub-open-btn').forEach((b) => {
      b.addEventListener('click', () => openSubModal(b.dataset.id));
    });
  }

  // ---------- Cart & Pre-Order ----------
  function computeCartTotals() {
    let count = 0;
    let subtotal = 0;
    const rows = [];
    Object.entries(state.cart).forEach(([pid, qty]) => {
      const p = state.products.find((x) => x.product_id === pid);
      if (p && qty > 0) {
        count += qty;
        subtotal += p.price * qty;
        rows.push({ product: p, qty });
      }
    });
    const freeAbove = Number(state.config.free_delivery_above || 150);
    const fee = subtotal === 0 || subtotal >= freeAbove ? 0 : Number(state.config.delivery_fee || 15);
    return { count, subtotal, fee, total: subtotal + fee, rows };
  }

  function updateCartBar() {
    const bar = document.getElementById('cart-bar');
    const homeVisible = !document.getElementById('tab-home').classList.contains('hidden');
    const { count, total } = computeCartTotals();
    if (count > 0 && homeVisible) {
      document.getElementById('cart-count').textContent = count;
      document.getElementById('cart-total').textContent = API.formatCurrency(total);
      bar.classList.remove('hidden');
    } else {
      bar.classList.add('hidden');
    }
  }

  document.getElementById('cart-bar').addEventListener('click', () => {
    const { rows, subtotal, fee, total } = computeCartTotals();
    if (!rows.length) return;
    const z = currentZone();
    document.getElementById('cart-slot-label').textContent = z ? `${API.todayISO(1)} · ${z.morning_slot}` : 'Tomorrow Morning';
    document.getElementById('cart-address-label').textContent = state.user.address || 'No address saved';
    document.getElementById('cart-items-list').innerHTML = rows.map((r) => `
      <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid var(--border);">
        <div>
          <div style="font-weight:600;">${r.product.name}</div>
          <div class="xs muted num">${r.qty} × ${API.formatCurrency(r.product.price)}</div>
        </div>
        <strong class="num">${API.formatCurrency(r.qty * r.product.price)}</strong>
      </div>
    `).join('');
    document.getElementById('cart-subtotal').textContent = API.formatCurrency(subtotal);
    document.getElementById('cart-fee').textContent = fee === 0 ? 'FREE' : API.formatCurrency(fee);
    document.getElementById('cart-grand-total').textContent = API.formatCurrency(total);
    openModal('cart-modal');
  });

  document.getElementById('submit-order-btn').addEventListener('click', async () => {
    const { rows } = computeCartTotals();
    if (!rows.length) return;
    const btn = document.getElementById('submit-order-btn');
    btn.disabled = true;
    btn.textContent = 'Submitting...';
    try {
      const res = await API.call('submitPreOrder', {
        userId: state.user.user_id,
        zoneId: state.user.zone_id,
        date: API.todayISO(1),
        note: document.getElementById('order-note').value.trim(),
        items: rows.map((r) => ({ product_id: r.product.product_id, qty: r.qty }))
      });
      state.cart = {};
      closeModal('cart-modal');
      API.showToast(`Pre-order ${res.order.order_id} confirmed!`, 'success');
      await loadAll();
      switchTab('orders');
    } catch (err) {
      API.showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Submit Pre-Order';
    }
  });

  // ---------- Subscriptions ----------
  function openSubModal(productId) {
    const p = state.products.find((x) => x.product_id === productId);
    if (!p) return;
    state.activeSubProduct = p;
    document.getElementById('sub-prod-name').textContent = p.name;
    document.getElementById('sub-start').value = API.todayISO(1);
    openModal('sub-modal');
  }

  document.getElementById('confirm-sub-btn').addEventListener('click', async () => {
    if (!state.activeSubProduct) return;
    const btn = document.getElementById('confirm-sub-btn');
    btn.disabled = true;
    try {
      await API.call('createSubscription', {
        userId: state.user.user_id,
        product_id: state.activeSubProduct.product_id,
        qty: Number(document.getElementById('sub-qty').value),
        plan_days: Number(document.getElementById('sub-days').value),
        frequency: document.getElementById('sub-freq').value,
        start_date: document.getElementById('sub-start').value
      });
      closeModal('sub-modal');
      API.showToast('Subscription started!', 'success');
      await loadAll();
      switchTab('plans');
    } catch (err) {
      API.showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  });

  // Calendar UI state per subscription: { [sub_id]: { year, month, selected: Set<string> } }
  const calState = {};

  function getCalState(sub) {
    if (!calState[sub.sub_id]) {
      const now = new Date();
      calState[sub.sub_id] = { year: now.getFullYear(), month: now.getMonth(), selected: new Set() };
    }
    return calState[sub.sub_id];
  }

  function isScheduledDelivery(sub, iso) {
    const start = String(sub.start_date || '').slice(0, 10);
    const end = String(sub.end_date || '').slice(0, 10);
    if (!start || !end || iso < start || iso > end) return false;
    if (sub.frequency === 'Alternate-Day') {
      const diffDays = Math.round((new Date(iso + 'T00:00:00') - new Date(start + 'T00:00:00')) / 86400000);
      if (diffDays % 2 !== 0) return false;
    }
    return true;
  }

  function buildSubCalendarHTML(sub) {
    const cs = getCalState(sub);
    const pausedSet = new Set(Array.isArray(sub.paused_dates) ? sub.paused_dates : []);
    const today = API.todayISO(0);

    const firstDay = new Date(cs.year, cs.month, 1);
    const monthLabel = firstDay.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    const startDow = firstDay.getDay();
    const daysInMonth = new Date(cs.year, cs.month + 1, 0).getDate();

    const dows = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
      .map((d) => `<div class="cal-dow">${d}</div>`).join('');

    let cells = '';
    for (let i = 0; i < startDow; i++) cells += `<div class="cal-day empty"></div>`;

    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${cs.year}-${String(cs.month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const scheduled = isScheduledDelivery(sub, iso);
      const isCancelled = pausedSet.has(iso);
      const isPast = iso <= today;
      const isSelected = cs.selected.has(iso);

      let cls = 'cal-day num';
      if (scheduled) cls += isCancelled ? ' cancelled' : ' delivery';
      if (isPast && scheduled) cls += ' past';
      if (isSelected) cls += ' selected';

      const interactive = scheduled && !isPast;
      cells += `<button type="button" class="${cls}" ${interactive ? `data-sub="${sub.sub_id}" data-date="${iso}"` : 'disabled'}>${day}</button>`;
    }

    const selArr = Array.from(cs.selected).sort();
    const selHasGreen = selArr.some((d) => !pausedSet.has(d));
    const selHasRed = selArr.some((d) => pausedSet.has(d));

    return `
      <div class="cal-box">
        <div class="cal-header">
          <button type="button" class="btn btn-outline btn-sm cal-nav" data-sub="${sub.sub_id}" data-dir="-1">‹ Prev</button>
          <strong class="small">${monthLabel}</strong>
          <button type="button" class="btn btn-outline btn-sm cal-nav" data-sub="${sub.sub_id}" data-dir="1">Next ›</button>
        </div>
        <div class="cal-legend">
          <span><i class="cal-dot green"></i> Delivery</span>
          <span><i class="cal-dot red"></i> Cancelled</span>
          <span><i class="cal-dot grey"></i> Off / Outside Plan</span>
        </div>
        <div class="cal-grid">${dows}${cells}</div>
        <div class="cal-actions">
          <div class="xs muted num">
            ${selArr.length ? `Selected: <strong>${selArr.length} date(s)</strong>` : 'Tap any upcoming green/red date to select'}
          </div>
          <div style="display:flex;gap:6px;">
            ${selHasGreen ? `<button type="button" class="btn btn-rose btn-sm cal-apply" data-sub="${sub.sub_id}" data-mode="cancel">Cancel Selected</button>` : ''}
            ${selHasRed ? `<button type="button" class="btn btn-primary btn-sm cal-apply" data-sub="${sub.sub_id}" data-mode="restore">Restore Delivery</button>` : ''}
          </div>
        </div>
      </div>
    `;
  }

  function renderPlans() {
    const el = document.getElementById('plans-list');
    if (!state.subscriptions.length) {
      el.innerHTML = `<div class="card empty-state"><div class="empty-icon">📅</div>No active subscriptions yet.<br><span class="xs">Tap Subscribe on any milk product to start.</span></div>`;
      return;
    }
    el.innerHTML = state.subscriptions.map((s) => {
      const prod = state.products.find((p) => p.product_id === s.product_id) || { name: s.product_id, price: 0 };
      const startStr = String(s.start_date || '').slice(0, 10);
      const endStr = String(s.end_date || '').slice(0, 10);
      return `
        <article class="card">
          <div class="section-header" style="margin-bottom:6px;">
            <div>
              <div style="font-weight:700;">${prod.name}</div>
              <div class="xs muted num">${s.qty} unit/drop · ${s.frequency} · ${s.plan_days} days</div>
            </div>
            <span class="badge ${s.status === 'Active' ? 'badge-green' : 'badge-amber'}">${s.status}</span>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="xs muted num">${startStr} → ${endStr}</span>
            <div style="display:flex;gap:6px;align-items:center;">
              ${s.qty > 1 ? `<button type="button" class="btn btn-soft btn-sm plan-qty-btn" data-id="${s.sub_id}" data-delta="-1">−1 Qty</button>` : ''}
              <button type="button" class="btn btn-soft btn-sm plan-qty-btn" data-id="${s.sub_id}" data-delta="1">+1 Qty</button>
            </div>
          </div>
          ${buildSubCalendarHTML(s)}
        </article>
      `;
    }).join('');

    el.querySelectorAll('.cal-nav').forEach((b) => {
      b.addEventListener('click', () => {
        const sub = state.subscriptions.find((x) => x.sub_id === b.dataset.sub);
        const cs = getCalState(sub);
        const d = new Date(cs.year, cs.month + Number(b.dataset.dir), 1);
        cs.year = d.getFullYear();
        cs.month = d.getMonth();
        renderPlans();
      });
    });

    el.querySelectorAll('.cal-day[data-date]').forEach((b) => {
      b.addEventListener('click', () => {
        const sub = state.subscriptions.find((x) => x.sub_id === b.dataset.sub);
        const cs = getCalState(sub);
        const dt = b.dataset.date;
        if (cs.selected.has(dt)) cs.selected.delete(dt);
        else cs.selected.add(dt);
        renderPlans();
      });
    });

    el.querySelectorAll('.cal-apply').forEach((b) => {
      b.addEventListener('click', async () => {
        const sub = state.subscriptions.find((x) => x.sub_id === b.dataset.sub);
        const cs = getCalState(sub);
        const set = new Set(Array.isArray(sub.paused_dates) ? sub.paused_dates : []);
        const isCancel = b.dataset.mode === 'cancel';
        cs.selected.forEach((dt) => {
          if (isCancel) set.add(dt);
          else set.delete(dt);
        });
        b.disabled = true;
        try {
          const nextPaused = Array.from(set).sort();
          await API.call('updateSubscription', { sub_id: sub.sub_id, paused_dates: nextPaused });
          sub.paused_dates = nextPaused;
          cs.selected.clear();
          API.showToast(isCancel ? 'Selected date(s) cancelled' : 'Delivery restored', 'success');
          renderPlans();
        } catch (err) {
          API.showToast(err.message || 'Update failed', 'error');
          b.disabled = false;
        }
      });
    });

    el.querySelectorAll('.plan-qty-btn').forEach((b) => {
      b.addEventListener('click', async () => {
        const sub = state.subscriptions.find((x) => x.sub_id === b.dataset.id);
        const nextQty = Math.max(1, Number(sub.qty) + Number(b.dataset.delta));
        await API.call('updateSubscription', { sub_id: sub.sub_id, qty: nextQty });
        API.showToast(`Quantity updated to ${nextQty}`, 'success');
        loadAll();
      });
    });
  }

  // ---------- Orders (Live Tracking Stepper) ----------
  function renderOrders() {
    const el = document.getElementById('orders-list');
    if (!state.orders.length) {
      el.innerHTML = `<div class="card empty-state"><div class="empty-icon">🚚</div>No orders yet.</div>`;
      return;
    }
    el.innerHTML = state.orders.map((o) => {
      const items = JSON.parse(o.items_json || '[]');
      const isMissed = o.status === 'Missed';
      const stepIdx = o.status === 'Delivered' ? 3 : o.status === 'Out for Delivery' ? 2 : 1;
      const badgeCls = o.status === 'Delivered' ? 'badge-green' : o.status === 'Missed' ? 'badge-rose' : 'badge-amber';
      return `
        <article class="card">
          <div class="section-header" style="margin-bottom:4px;">
            <div>
              <strong class="num">${o.order_id}</strong>
              <span class="xs muted num"> · ${o.date}</span>
            </div>
            <span class="badge ${badgeCls}">${o.status}</span>
          </div>
          <div class="small" style="margin-bottom:6px;">
            ${items.map((i) => `${i.name} × ${i.qty}`).join(', ')}
          </div>
          <div class="stepper">
            <div class="step ${stepIdx >= 1 ? (stepIdx === 1 && !isMissed ? 'active' : 'done') : ''}">
              <div class="step-dot">1</div><div class="step-label">Pending</div>
            </div>
            <div class="step ${isMissed ? 'missed' : stepIdx >= 2 ? (stepIdx === 2 ? 'active' : 'done') : ''}">
              <div class="step-dot">${isMissed ? '!' : '2'}</div><div class="step-label">${isMissed ? 'Missed' : 'Out for Delivery'}</div>
            </div>
            <div class="step ${stepIdx === 3 ? 'done' : ''}">
              <div class="step-dot">✓</div><div class="step-label">Delivered</div>
            </div>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;padding-top:8px;border-top:1px solid var(--border);font-size:13px;">
            <div>
              <span class="muted">Agent:</span> <strong>${o.agent_name || 'Assigned'}</strong>
              ${o.delivered_at ? `<div class="xs muted num">Delivered: ${o.delivered_at}</div>` : ''}
              ${isMissed && o.note ? `<div class="xs" style="color:var(--rose);">Reason: ${o.note} (No charge)</div>` : ''}
            </div>
            <div style="display:flex;align-items:center;gap:8px;">
              ${o.agent_phone ? `<a href="tel:${o.agent_phone}" class="btn btn-soft btn-sm">Call</a>` : ''}
              <strong class="num">${API.formatCurrency(o.total)}</strong>
            </div>
          </div>
        </article>
      `;
    }).join('');
  }
  document.getElementById('refresh-orders-btn').addEventListener('click', () => loadAll(true));

  // ---------- Wallet ----------
  function renderWallet() {
    document.getElementById('wallet-balance').textContent = API.formatCurrency(state.user.wallet_balance);
    document.getElementById('upi-id-display').textContent = state.config.admin_upi_id || window.APP_CONFIG.ADMIN_UPI_ID;

    const el = document.getElementById('wallet-txns');
    if (!state.transactions.length) {
      el.innerHTML = `<div class="card empty-state"><div class="empty-icon">💳</div>No wallet transactions yet.</div>`;
      return;
    }
    el.innerHTML = state.transactions.map((t) => {
      const isCredit = t.type === 'Credit';
      const isPending = t.type === 'Pending_Topup';
      const badge = isCredit ? 'badge-green' : isPending ? 'badge-amber' : 'badge-rose';
      return `
        <div class="card card-compact" style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
          <div>
            <div style="font-weight:600;font-size:14px;">${t.note || t.type}</div>
            <div class="xs muted num">${t.timestamp}</div>
          </div>
          <div style="text-align:right;">
            <div class="num" style="font-weight:800;color:${isCredit ? 'var(--primary)' : isPending ? 'var(--amber)' : 'var(--rose)'};">
              ${isCredit ? '+' : isPending ? '⏳ ' : '−'}${API.formatCurrency(t.amount)}
            </div>
            <span class="badge ${badge} xs">${t.type.replace('_', ' ')}</span>
          </div>
        </div>
      `;
    }).join('');
  }

  document.getElementById('open-topup-btn').addEventListener('click', () => openModal('topup-modal'));
  document.getElementById('submit-topup-btn').addEventListener('click', async () => {
    const amount = Number(document.getElementById('topup-amount').value);
    const utr = document.getElementById('topup-utr').value.trim();
    const note = document.getElementById('topup-note').value.trim();
    if (!amount || amount < 50) {
      API.showToast('Minimum top-up is ₹50', 'error');
      return;
    }
    if (!utr) {
      API.showToast('Please enter the UPI UTR / Reference number', 'error');
      return;
    }
    try {
      await API.call('submitUpiTopup', { userId: state.user.user_id, amount, utr, note });
      closeModal('topup-modal');
      document.getElementById('topup-utr').value = '';
      document.getElementById('topup-note').value = '';
      API.showToast('Top-up submitted for admin verification', 'success');
      loadAll();
    } catch (err) {
      API.showToast(err.message, 'error');
    }
  });

  loadAll();
})();
