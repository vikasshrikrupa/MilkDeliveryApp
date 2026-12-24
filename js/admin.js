/**
 * Admin Dashboard Logic (admin.html)
 */
(function () {
  const session = AUTH.requireRole('admin');
  if (!session) return;

  if (window.APP_CONFIG.USE_MOCK_DATA) {
    document.getElementById('demo-badge')?.classList.remove('hidden');
  }
  document.getElementById('logout-btn').addEventListener('click', AUTH.logout);

  const state = {
    date: API.todayISO(0),
    data: null
  };

  document.getElementById('dispatch-date').value = state.date;
  document.getElementById('dispatch-date').addEventListener('change', (e) => {
    state.date = e.target.value || API.todayISO(0);
    renderDispatch();
  });
  document.getElementById('disp-today-btn').addEventListener('click', () => {
    state.date = API.todayISO(0);
    document.getElementById('dispatch-date').value = state.date;
    renderDispatch();
  });
  document.getElementById('disp-tomorrow-btn').addEventListener('click', () => {
    state.date = API.todayISO(1);
    document.getElementById('dispatch-date').value = state.date;
    renderDispatch();
  });

  // Navigation
  const panels = ['dispatch', 'catalog', 'wallet', 'reports'];
  document.querySelectorAll('.admin-nav-btn[data-panel]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.admin-nav-btn[data-panel]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      panels.forEach((p) => document.getElementById(`panel-${p}`).classList.toggle('hidden', p !== btn.dataset.panel));
    });
  });

  document.querySelectorAll('.close-modal').forEach((b) => {
    b.addEventListener('click', () => document.getElementById(b.dataset.close).classList.remove('open'));
  });

  async function loadDashboard() {
    try {
      state.data = await API.call('getAdminDashboard', { date: state.date });
      renderDispatch();
      renderCatalog();
      renderWalletDesk();
      renderReports();
    } catch (err) {
      API.showToast(err.message || 'Failed to load admin data', 'error');
    }
  }

  // ---------- 1. Dispatch ----------
  function normDateStr(v) {
    return String(v || '').slice(0, 10);
  }

  function renderDispatch() {
    const d = state.data;
    if (!d) return;
    const dayOrders = d.orders.filter((o) => normDateStr(o.date) === state.date);
    const pending = dayOrders.filter((o) => o.status === 'Pending' || o.status === 'Out for Delivery').length;
    const delivered = dayOrders.filter((o) => o.status === 'Delivered').length;

    // Sum total milk / product volume needed
    const skuTotals = {};
    let totalUnits = 0;
    dayOrders.filter((o) => o.status !== 'Missed').forEach((o) => {
      JSON.parse(o.items_json || '[]').forEach((it) => {
        skuTotals[it.name] = (skuTotals[it.name] || 0) + Number(it.qty);
        totalUnits += Number(it.qty);
      });
    });

    const lowWalletCount = d.users.filter((u) => u.role === 'customer' && Number(u.wallet_balance) <= 50).length;

    document.getElementById('kpi-pending').textContent = pending;
    document.getElementById('kpi-delivered').textContent = delivered;
    document.getElementById('kpi-volume').textContent = totalUnits;
    document.getElementById('kpi-volume-breakdown').textContent = Object.entries(skuTotals)
      .slice(0, 3)
      .map(([k, v]) => `${k}: ${v}`)
      .join(' · ') || 'No items';
    document.getElementById('kpi-low-wallet').textContent = lowWalletCount;

    const agents = d.users.filter((u) => u.role === 'agent');
    document.getElementById('bulk-agent-select').innerHTML = agents
      .map((a) => `<option value="${a.user_id}">${a.name}</option>`)
      .join('');

    const tbody = document.getElementById('dispatch-orders-tbody');
    if (!dayOrders.length) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:24px;">No orders for ${state.date}. Try clicking <strong>Tomorrow (Pre-Orders)</strong> or <strong>Generate Subscription Orders</strong>.</td></tr>`;
    } else {
      tbody.innerHTML = dayOrders.map((o) => {
        const cust = d.users.find((u) => u.user_id === o.user_id) || {};
        const items = JSON.parse(o.items_json || '[]');
        const agentOpts = `<option value="">Unassigned</option>` + agents
          .map((a) => `<option value="${a.user_id}" ${a.user_id === o.agent_id ? 'selected' : ''}>${a.name}</option>`)
          .join('');
        return `
          <tr>
            <td><input type="checkbox" class="ord-chk" value="${o.order_id}" /></td>
            <td class="num"><strong>${o.order_id}</strong></td>
            <td>${cust.name || o.user_id}</td>
            <td>${items.map((i) => `${i.name} × ${i.qty}`).join(', ')}</td>
            <td><span class="badge badge-slate">${o.order_type}</span></td>
            <td>
              <select class="select inline-agent-sel" data-order="${o.order_id}" style="min-height:34px;padding:4px 8px;font-size:13px;">
                ${agentOpts}
              </select>
            </td>
            <td><span class="badge ${o.status === 'Delivered' ? 'badge-green' : o.status === 'Missed' ? 'badge-rose' : 'badge-amber'}">${o.status}</span></td>
            <td class="num"><strong>${API.formatCurrency(o.total)}</strong></td>
          </tr>
        `;
      }).join('');

      tbody.querySelectorAll('.inline-agent-sel').forEach((sel) => {
        sel.addEventListener('change', async () => {
          await API.call('assignOrders', { order_ids: [sel.dataset.order], agent_id: sel.value });
          API.showToast(`Assigned ${sel.dataset.order}`, 'success');
          loadDashboard();
        });
      });
    }

    // Render Subscriptions table
    const subs = d.subscriptions || [];
    document.getElementById('subs-count-label').textContent = `${subs.filter((s) => s.status === 'Active').length} active`;
    const subsTbody = document.getElementById('dispatch-subs-tbody');
    subsTbody.innerHTML = subs.length
      ? subs.map((s) => {
          const cust = d.users.find((u) => u.user_id === s.user_id) || {};
          const prod = d.products.find((p) => p.product_id === s.product_id) || {};
          const paused = Array.isArray(s.paused_dates) ? s.paused_dates : (s.paused_dates ? JSON.parse(s.paused_dates) : []);
          return `
            <tr>
              <td class="num"><strong>${s.sub_id}</strong></td>
              <td>${cust.name || s.user_id}</td>
              <td>${prod.name || s.product_id}</td>
              <td class="num">${s.qty}</td>
              <td>${s.frequency}</td>
              <td class="num xs">${normDateStr(s.start_date)} → ${normDateStr(s.end_date)}</td>
              <td class="num xs">${paused.length ? paused.join(', ') : 'None'}</td>
              <td><span class="badge ${s.status === 'Active' ? 'badge-green' : 'badge-amber'}">${s.status}</span></td>
            </tr>
          `;
        }).join('')
      : `<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:20px;">No subscriptions yet.</td></tr>`;
  }

  document.getElementById('select-all-orders').addEventListener('change', (e) => {
    document.querySelectorAll('.ord-chk').forEach((c) => { c.checked = e.target.checked; });
  });

  document.getElementById('bulk-assign-btn').addEventListener('click', async () => {
    const ids = Array.from(document.querySelectorAll('.ord-chk:checked')).map((c) => c.value);
    const agentId = document.getElementById('bulk-agent-select').value;
    if (!ids.length) return API.showToast('Select at least one order', 'warn');
    await API.call('assignOrders', { order_ids: ids, agent_id: agentId });
    API.showToast(`Assigned ${ids.length} orders`, 'success');
    loadDashboard();
  });

  document.getElementById('gen-subs-btn').addEventListener('click', async () => {
    const res = await API.call('generateSubscriptionOrders', { date: state.date });
    API.showToast(`Generated ${res.created} subscription orders for ${res.date}`, 'success');
    loadDashboard();
  });

  // ---------- 2. Catalog & Zones ----------
  function renderCatalog() {
    const d = state.data;
    document.getElementById('cfg-store-open').value = d.config.store_open || 'true';
    document.getElementById('cfg-cutoff').value = d.config.cutoff_time || '21:00';
    document.getElementById('cfg-fee').value = d.config.delivery_fee || '15';
    document.getElementById('cfg-free-above').value = d.config.free_delivery_above || '150';

    document.getElementById('products-tbody').innerHTML = d.products.map((p) => {
      const isImg = p.image_url && (p.image_url.startsWith('http') || p.image_url.startsWith('./') || p.image_url.startsWith('assets/'));
      const thumb = isImg
        ? `<img src="${p.image_url}" alt="${p.name}" style="width:34px;height:34px;object-fit:contain;border-radius:6px;background:#fff;border:1px solid var(--border);vertical-align:middle;margin-right:8px;" />`
        : `${p.image_url || '🥛'} `;
      return `
      <tr>
        <td><div style="display:flex;align-items:center;">${thumb}<strong>${p.name}</strong></div></td>
        <td>${p.category}</td>
        <td>${p.unit}</td>
        <td class="num">${API.formatCurrency(p.price)}</td>
        <td class="num">${p.stock}</td>
        <td>${p.allow_subscription ? 'Yes' : 'No'}</td>
        <td><span class="badge ${p.is_active ? 'badge-green' : 'badge-rose'}">${p.is_active ? 'Active' : 'Disabled'}</span></td>
        <td><button type="button" class="btn btn-outline btn-sm edit-prod-btn" data-id="${p.product_id}">Edit</button></td>
      </tr>
    `;}).join('');

    document.querySelectorAll('.edit-prod-btn').forEach((b) => {
      b.addEventListener('click', () => {
        const p = d.products.find((x) => x.product_id === b.dataset.id);
        document.getElementById('prod-id').value = p.product_id;
        document.getElementById('prod-name').value = p.name;
        document.getElementById('prod-cat').value = p.category;
        document.getElementById('prod-unit').value = p.unit;
        document.getElementById('prod-price').value = p.price;
        document.getElementById('prod-stock').value = p.stock;
        document.getElementById('prod-img').value = p.image_url || '🥛';
        document.getElementById('prod-sub').checked = !!p.allow_subscription;
        document.getElementById('prod-active').checked = !!p.is_active;
        document.getElementById('product-modal').classList.add('open');
      });
    });

    document.getElementById('zones-tbody').innerHTML = d.zones.map((z) => `
      <tr>
        <td><strong>${z.area_name}</strong></td>
        <td class="num">${z.pincode}</td>
        <td>${z.morning_slot}</td>
        <td><span class="badge ${z.is_active ? 'badge-green' : 'badge-rose'}">${z.is_active ? 'Active' : 'Inactive'}</span></td>
        <td><button type="button" class="btn btn-outline btn-sm edit-zone-btn" data-id="${z.zone_id}">Edit</button></td>
      </tr>
    `).join('');

    document.querySelectorAll('.edit-zone-btn').forEach((b) => {
      b.addEventListener('click', () => {
        const z = d.zones.find((x) => x.zone_id === b.dataset.id);
        document.getElementById('z-id').value = z.zone_id;
        document.getElementById('z-area').value = z.area_name;
        document.getElementById('z-pin').value = z.pincode;
        document.getElementById('z-slot').value = z.morning_slot;
        document.getElementById('z-active').checked = !!z.is_active;
        document.getElementById('zone-edit-modal').classList.add('open');
      });
    });
  }

  document.getElementById('save-config-btn').addEventListener('click', async () => {
    await API.call('saveConfig', {
      updates: {
        store_open: document.getElementById('cfg-store-open').value,
        cutoff_time: document.getElementById('cfg-cutoff').value,
        delivery_fee: document.getElementById('cfg-fee').value,
        free_delivery_above: document.getElementById('cfg-free-above').value
      }
    });
    API.showToast('Store settings saved', 'success');
    loadDashboard();
  });

  document.getElementById('add-product-btn').addEventListener('click', () => {
    document.getElementById('prod-id').value = '';
    document.getElementById('prod-name').value = '';
    document.getElementById('prod-price').value = '';
    document.getElementById('prod-stock').value = '50';
    document.getElementById('product-modal').classList.add('open');
  });

  document.getElementById('save-prod-btn').addEventListener('click', async () => {
    await API.call('saveProduct', {
      product: {
        product_id: document.getElementById('prod-id').value || undefined,
        name: document.getElementById('prod-name').value.trim(),
        category: document.getElementById('prod-cat').value.trim(),
        unit: document.getElementById('prod-unit').value.trim(),
        price: Number(document.getElementById('prod-price').value),
        stock: Number(document.getElementById('prod-stock').value),
        image_url: document.getElementById('prod-img').value.trim(),
        allow_subscription: document.getElementById('prod-sub').checked,
        is_active: document.getElementById('prod-active').checked
      }
    });
    document.getElementById('product-modal').classList.remove('open');
    API.showToast('Product saved', 'success');
    loadDashboard();
  });

  document.getElementById('add-zone-btn').addEventListener('click', () => {
    document.getElementById('z-id').value = '';
    document.getElementById('z-area').value = '';
    document.getElementById('z-pin').value = '';
    document.getElementById('zone-edit-modal').classList.add('open');
  });

  document.getElementById('save-zone-edit-btn').addEventListener('click', async () => {
    await API.call('saveZone', {
      zone: {
        zone_id: document.getElementById('z-id').value || undefined,
        area_name: document.getElementById('z-area').value.trim(),
        pincode: document.getElementById('z-pin').value.trim(),
        morning_slot: document.getElementById('z-slot').value.trim(),
        is_active: document.getElementById('z-active').checked
      }
    });
    document.getElementById('zone-edit-modal').classList.remove('open');
    API.showToast('Zone saved', 'success');
    loadDashboard();
  });

  // ---------- 3. Wallet & Billing Desk ----------
  function renderWalletDesk() {
    const d = state.data;
    const customers = d.users.filter((u) => u.role === 'customer');
    document.getElementById('adj-user').innerHTML = customers
      .map((c) => `<option value="${c.user_id}">${c.name} (${API.formatCurrency(c.wallet_balance)})</option>`)
      .join('');

    const pending = d.wallet_txns.filter((t) => t.type === 'Pending_Topup');
    const pTbody = document.getElementById('pending-topups-tbody');
    pTbody.innerHTML = pending.length
      ? pending.map((t) => {
          const cust = d.users.find((u) => u.user_id === t.user_id) || {};
          return `
            <tr>
              <td class="num">${t.txn_id}</td>
              <td>${cust.name || t.user_id}</td>
              <td class="num"><strong>${API.formatCurrency(t.amount)}</strong></td>
              <td>${t.note}</td>
              <td style="display:flex;gap:6px;">
                <button type="button" class="btn btn-primary btn-sm resolve-topup" data-id="${t.txn_id}" data-ok="true">Approve</button>
                <button type="button" class="btn btn-rose-soft btn-sm resolve-topup" data-id="${t.txn_id}" data-ok="false">Reject</button>
              </td>
            </tr>
          `;
        }).join('')
      : `<tr><td colspan="5" style="text-align:center;color:var(--text-muted);">No pending UPI top-up requests.</td></tr>`;

    pTbody.querySelectorAll('.resolve-topup').forEach((b) => {
      b.addEventListener('click', async () => {
        await API.call('resolveTopup', { txn_id: b.dataset.id, approve: b.dataset.ok === 'true' });
        API.showToast(b.dataset.ok === 'true' ? 'Top-up approved & credited' : 'Top-up rejected', 'success');
        loadDashboard();
      });
    });

    const lowCustomers = customers.filter((c) => Number(c.wallet_balance) <= 50);
    document.getElementById('low-wallet-tbody').innerHTML = lowCustomers.length
      ? lowCustomers.map((c) => {
          const msg = `Hi ${c.name}, your Sangam Milk Farm, Karad wallet balance is ${API.formatCurrency(c.wallet_balance)}. Please top up via UPI (${d.config.admin_upi_id || 'sangammilk@upi'}) to keep morning milk deliveries uninterrupted.`;
          return `
            <tr>
              <td><strong>${c.name}</strong></td>
              <td class="num">${c.phone}</td>
              <td class="num" style="color:var(--rose);font-weight:700;">${API.formatCurrency(c.wallet_balance)}</td>
              <td><a href="${API.buildWhatsAppLink(c.phone, msg)}" target="_blank" rel="noopener" class="btn btn-soft btn-sm">💬 WhatsApp Reminder</a></td>
            </tr>
          `;
        }).join('')
      : `<tr><td colspan="4" style="text-align:center;color:var(--text-muted);">All customers have healthy wallet balances.</td></tr>`;
  }

  document.getElementById('adj-submit-btn').addEventListener('click', async () => {
    const user_id = document.getElementById('adj-user').value;
    const type = document.getElementById('adj-type').value;
    const amount = Number(document.getElementById('adj-amount').value);
    const note = document.getElementById('adj-note').value.trim();
    if (!amount || amount <= 0) return API.showToast('Enter a valid amount', 'warn');
    await API.call('manualWalletAdjust', { user_id, type, amount, note });
    document.getElementById('adj-amount').value = '';
    document.getElementById('adj-note').value = '';
    API.showToast('Wallet adjusted', 'success');
    loadDashboard();
  });

  // ---------- 4. Reports & CSV ----------
  function getFilteredOrders() {
    const d = state.data;
    if (!d) return [];
    const dt = document.getElementById('rep-date').value;
    const zn = document.getElementById('rep-zone').value;
    const ag = document.getElementById('rep-agent').value;
    return d.orders.filter((o) => (!dt || o.date === dt) && (!zn || o.zone_id === zn) && (!ag || o.agent_id === ag));
  }

  function renderReports() {
    const d = state.data;
    const zSel = document.getElementById('rep-zone');
    if (zSel.options.length <= 1) {
      zSel.innerHTML = `<option value="">All Zones</option>` + d.zones.map((z) => `<option value="${z.zone_id}">${z.area_name}</option>`).join('');
    }
    const aSel = document.getElementById('rep-agent');
    if (aSel.options.length <= 1) {
      aSel.innerHTML = `<option value="">All Agents</option>` + d.users.filter((u) => u.role === 'agent').map((a) => `<option value="${a.user_id}">${a.name}</option>`).join('');
    }

    const rows = getFilteredOrders();
    document.getElementById('reports-tbody').innerHTML = rows.map((o) => {
      const cust = d.users.find((u) => u.user_id === o.user_id) || {};
      const zone = d.zones.find((z) => z.zone_id === o.zone_id) || {};
      const items = JSON.parse(o.items_json || '[]');
      return `
        <tr>
          <td class="num">${o.date}</td>
          <td class="num">${o.order_id}</td>
          <td>${cust.name || o.user_id}</td>
          <td>${zone.area_name || o.zone_id}</td>
          <td>${items.map((i) => `${i.name} × ${i.qty}`).join(', ')}</td>
          <td>${o.status}</td>
          <td class="num">${API.formatCurrency(o.total)}</td>
        </tr>
      `;
    }).join('');
  }
  document.getElementById('rep-filter-btn').addEventListener('click', renderReports);

  function downloadCSV(filename, headers, rows) {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  document.getElementById('export-orders-csv').addEventListener('click', () => {
    const rows = getFilteredOrders().map((o) => [o.date, o.order_id, o.user_id, o.zone_id, o.agent_id, o.status, o.total, o.delivered_at]);
    downloadCSV(`orders-${API.todayISO(0)}.csv`, ['Date', 'OrderID', 'UserID', 'ZoneID', 'AgentID', 'Status', 'Total', 'DeliveredAt'], rows);
  });

  document.getElementById('export-txns-csv').addEventListener('click', () => {
    const rows = (state.data?.wallet_txns || []).map((t) => [t.timestamp, t.txn_id, t.user_id, t.type, t.amount, t.balance_after, t.ref_order_id, t.note]);
    downloadCSV(`wallet-txns-${API.todayISO(0)}.csv`, ['Timestamp', 'TxnID', 'UserID', 'Type', 'Amount', 'BalanceAfter', 'OrderRef', 'Note'], rows);
  });

  loadDashboard();
})();
