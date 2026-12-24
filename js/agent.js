/**
 * Delivery Agent Portal Logic (agent.html)
 */
(function () {
  const session = AUTH.requireRole('agent');
  if (!session) return;

  if (window.APP_CONFIG.USE_MOCK_DATA) {
    document.getElementById('demo-badge')?.classList.remove('hidden');
  }
  document.getElementById('logout-btn').addEventListener('click', AUTH.logout);

  const state = {
    agent: session.user,
    orders: [],
    filter: 'active',
    dateOffset: 0,
    skipTargetOrderId: null
  };

  document.getElementById('agent-name').textContent = state.agent.name;
  document.getElementById('agent-date').textContent = `Morning Shift · ${API.todayISO(0)}`;

  document.querySelectorAll('.pill[data-date]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.pill[data-date]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.dateOffset = btn.dataset.date === 'tomorrow' ? 1 : 0;
      document.getElementById('agent-date').textContent = `Morning Shift · ${API.todayISO(state.dateOffset)}`;
      loadQueue();
    });
  });

  document.querySelectorAll('.pill[data-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.pill[data-filter]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.filter = btn.dataset.filter;
      renderQueue();
    });
  });

  document.getElementById('refresh-btn').addEventListener('click', loadQueue);
  document.getElementById('cancel-skip-btn').addEventListener('click', () => {
    document.getElementById('skip-modal').classList.remove('open');
  });

  document.querySelectorAll('.skip-reason-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!state.skipTargetOrderId) return;
      const reason = btn.dataset.reason;
      try {
        await API.call('markMissed', { order_id: state.skipTargetOrderId, reason });
        document.getElementById('skip-modal').classList.remove('open');
        API.showToast(`Marked missed (${reason}) — No charge`, 'warn');
        loadQueue();
      } catch (err) {
        API.showToast(err.message, 'error');
      }
    });
  });

  async function loadQueue() {
    try {
      const res = await API.call('getAgentQueue', { agentId: state.agent.user_id, date: API.todayISO(state.dateOffset) });
      state.orders = res.orders || [];
      renderStats();
      renderQueue();
    } catch (err) {
      API.showToast(err.message || 'Failed to load queue', 'error');
    }
  }

  function renderStats() {
    const total = state.orders.length;
    const delivered = state.orders.filter((o) => o.status === 'Delivered').length;
    const missed = state.orders.filter((o) => o.status === 'Missed').length;
    const pending = total - delivered - missed;
    document.getElementById('stat-total').textContent = total;
    document.getElementById('stat-pending').textContent = pending;
    document.getElementById('stat-delivered').textContent = delivered;
    document.getElementById('stat-missed').textContent = missed;
  }

  function renderQueue() {
    const el = document.getElementById('agent-queue');
    let list = state.orders;
    if (state.filter === 'active') {
      list = list.filter((o) => o.status === 'Pending' || o.status === 'Out for Delivery');
    } else if (state.filter === 'done') {
      list = list.filter((o) => o.status === 'Delivered' || o.status === 'Missed');
    }

    if (!list.length) {
      el.innerHTML = `<div class="card empty-state"><div class="empty-icon">✅</div>All caught up in this view!</div>`;
      return;
    }

    // Group by area_name + slot
    const groups = {};
    list.forEach((o) => {
      const key = `${o.area_name || 'Zone'} · ${o.slot || ''}`;
      if (!groups[key]) groups[key] = [];
      groups[key].push(o);
    });

    el.innerHTML = Object.entries(groups).map(([groupLabel, orders]) => `
      <div class="xs muted" style="font-weight:700;text-transform:uppercase;letter-spacing:0.05em;margin-top:4px;">
        ${groupLabel} (${orders.length})
      </div>
      ${orders.map(renderOrderCard).join('')}
    `).join('');

    el.querySelectorAll('.btn-start').forEach((b) => {
      b.addEventListener('click', async () => {
        b.disabled = true;
        try {
          await API.call('startRoute', { order_id: b.dataset.id });
          API.showToast('Out for delivery!', 'success');
          loadQueue();
        } catch (err) {
          API.showToast(err.message, 'error');
          b.disabled = false;
        }
      });
    });

    el.querySelectorAll('.btn-deliver').forEach((b) => {
      b.addEventListener('click', async () => {
        b.disabled = true;
        try {
          const res = await API.call('markDelivered', { order_id: b.dataset.id });
          API.showToast(`Delivered! Wallet billed (${API.formatCurrency(res.wallet_balance)} bal)`, 'success');
          loadQueue();
        } catch (err) {
          API.showToast(err.message, 'error');
          b.disabled = false;
        }
      });
    });

    el.querySelectorAll('.btn-skip').forEach((b) => {
      b.addEventListener('click', () => {
        state.skipTargetOrderId = b.dataset.id;
        document.getElementById('skip-modal').classList.add('open');
      });
    });
  }

  function renderOrderCard(o) {
    const items = JSON.parse(o.items_json || '[]');
    const addrParts = String(o.address || '').split('—');
    const mainAddr = addrParts[0].trim();
    const dropInstr = addrParts[1] ? addrParts[1].trim() : (o.note || '');
    const statusCls = o.status === 'Out for Delivery' ? 'out' : o.status === 'Delivered' ? 'delivered' : o.status === 'Missed' ? 'missed' : '';
    const isDone = o.status === 'Delivered' || o.status === 'Missed';

    return `
      <article class="card agent-order-card ${statusCls}">
        <div class="section-header" style="margin-bottom:6px;">
          <div>
            <div style="font-weight:800;font-size:16px;">${o.customer_name}</div>
            <div class="xs muted num">${o.order_id} · ${o.order_type}</div>
          </div>
          <span class="badge ${o.status === 'Delivered' ? 'badge-green' : o.status === 'Missed' ? 'badge-rose' : 'badge-amber'}">
            ${o.status}
          </span>
        </div>

        <div class="small" style="margin-bottom:8px;">${mainAddr}</div>
        ${dropInstr ? `<div style="margin-bottom:10px;"><span class="badge badge-amber">📝 ${dropInstr}</span></div>` : ''}

        <div style="background:var(--surface-subtle);border-radius:var(--radius-sm);padding:10px 12px;margin-bottom:12px;">
          ${items.map((i) => `<div style="font-weight:800;font-size:15px;">${i.name} × ${i.qty}</div>`).join('')}
        </div>

        <div style="display:flex;gap:8px;margin-bottom:${isDone ? '0' : '10px'};">
          ${o.customer_phone ? `<a href="tel:${o.customer_phone}" class="btn btn-outline btn-sm" style="flex:1;">📞 Call</a>` : ''}
          ${o.map_link ? `<a href="${o.map_link}" target="_blank" rel="noopener" class="btn btn-outline btn-sm" style="flex:1;">📍 Maps</a>` : ''}
        </div>

        ${!isDone ? `
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            ${o.status === 'Pending' ? `
              <button type="button" class="btn btn-amber btn-start" data-id="${o.order_id}">Start Route</button>
            ` : `
              <button type="button" class="btn btn-primary btn-deliver" data-id="${o.order_id}">✓ Mark Delivered</button>
            `}
            <button type="button" class="btn btn-rose-soft btn-skip" data-id="${o.order_id}">Skip / Not Home</button>
          </div>
          ${o.status === 'Pending' ? `
            <button type="button" class="btn btn-primary btn-block btn-deliver" data-id="${o.order_id}" style="margin-top:8px;">
              ✓ Mark Delivered Now
            </button>
          ` : ''}
        ` : `
          <div class="xs muted num" style="margin-top:8px;">
            ${o.status === 'Delivered' ? `Delivered at ${o.delivered_at} · Billed` : `Missed (${o.note}) · No charge`}
          </div>
        `}
      </article>
    `;
  }

  loadQueue();
})();
