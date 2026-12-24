/**
 * API Client, LocalStorage Cache (15-min TTL), Retry Logic, & Mock Data Layer
 */
(function () {
  const CFG = window.APP_CONFIG;
  const SESSION_KEY = 'pf_session_v1';
  const BOOTSTRAP_CACHE_KEY = 'pf_bootstrap_v2';
  const MOCK_DB_KEY = 'pf_mock_db_v2';

  // ---------- Utilities ----------
  function todayISO(offsetDays = 0) {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function formatCurrency(val) {
    const n = Number(val || 0);
    const sign = n < 0 ? '-' : '';
    return `${sign}${CFG.CURRENCY}${Math.abs(n).toFixed(0)}`;
  }

  async function sha256(text) {
    const enc = new TextEncoder().encode(String(text));
    const buf = await crypto.subtle.digest('SHA-256', enc);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  function showToast(message, type = 'default') {
    let container = document.getElementById('toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toast-container';
      container.className = 'toast-container';
      document.body.appendChild(container);
    }
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(-8px)';
      toast.style.transition = 'all 0.2s ease';
      setTimeout(() => toast.remove(), 220);
    }, 3200);
  }

  function detectPageRole() {
    const p = window.location.pathname.toLowerCase();
    if (p.includes('agent.html')) return 'agent';
    if (p.includes('admin.html')) return 'admin';
    if (p.includes('customer.html')) return 'customer';
    return null;
  }

  function getSession(role) {
    try {
      const targetRole = role || detectPageRole();
      if (targetRole) {
        const roleRaw = localStorage.getItem(`${SESSION_KEY}_${targetRole}`);
        if (roleRaw) return JSON.parse(roleRaw);
      }
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function setSession(session, role) {
    const targetRole = role || (session && session.user && session.user.role) || detectPageRole();
    if (session) {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      if (targetRole) localStorage.setItem(`${SESSION_KEY}_${targetRole}`, JSON.stringify(session));
    } else {
      if (targetRole) localStorage.removeItem(`${SESSION_KEY}_${targetRole}`);
      else localStorage.removeItem(SESSION_KEY);
    }
  }

  // ---------- Seed Mock Database ----------
  function createSeedDB() {
    const today = todayISO(0);
    const tomorrow = todayISO(1);
    // Precomputed SHA-256 of "1234" = 03ac674216f3e15c761ee1a5e255f067953623c8b388b4459e13f978d7c846f4
    const pin1234 = '03ac674216f3e15c761ee1a5e255f067953623c8b388b4459e13f978d7c846f4';

    return {
      config: {
        store_open: 'true',
        cutoff_time: '21:00',
        delivery_fee: '15',
        free_delivery_above: '150',
        negative_grace_limit: '-100',
        admin_upi_id: 'sangammilk@upi',
        admin_whatsapp: '919876543210'
      },
      zones: [
        { zone_id: 'Z1', area_name: 'Karad City', pincode: '415110', morning_slot: '6:00 AM - 7:30 AM', is_active: true },
        { zone_id: 'Z2', area_name: 'Vidyanagar', pincode: '415124', morning_slot: '6:30 AM - 8:00 AM', is_active: true },
        { zone_id: 'Z3', area_name: 'Malkapur', pincode: '415539', morning_slot: '6:00 AM - 7:30 AM', is_active: true },
        { zone_id: 'Z4', area_name: 'Ogalewadi', pincode: '415105', morning_slot: '7:00 AM - 8:30 AM', is_active: true }
      ],
      products: [
        { product_id: 'P1', name: 'A2 Desi Cow Milk', category: 'Milk', unit: '1 Ltr Pouch', price: 90, stock: 120, allow_subscription: true, image_url: './assets/products/cow-milk.png', is_active: true },
        { product_id: 'P2', name: 'Organic Buffalo Milk', category: 'Milk', unit: '1 Ltr Pouch', price: 82, stock: 85, allow_subscription: true, image_url: './assets/products/buffalo-milk.png', is_active: true },
        { product_id: 'P3', name: 'Toned Fresh Cow Milk', category: 'Milk', unit: '500 ml Pouch', price: 34, stock: 150, allow_subscription: true, image_url: './assets/products/cow-milk.png', is_active: true },
        { product_id: 'P4', name: 'Fresh Set Curd (Dahi)', category: 'Curd & Paneer', unit: '400 g Tub', price: 55, stock: 45, allow_subscription: true, image_url: './assets/products/curd.png', is_active: true },
        { product_id: 'P5', name: 'Malai Fresh Paneer', category: 'Curd & Paneer', unit: '200 g Pack', price: 95, stock: 30, allow_subscription: false, image_url: './assets/products/paneer.png', is_active: true },
        { product_id: 'P6', name: 'Homestyle Cow Ghee', category: 'Ghee & Butter', unit: '500 ml Jar', price: 650, stock: 18, allow_subscription: false, image_url: './assets/products/cow-ghee.png', is_active: true }
      ],
      users: [
        {
          user_id: 'U1', role: 'customer', name: 'Ananya Deshmukh', phone: '9876543210',
          pin_hash: pin1234, zone_id: 'Z1',
          address: 'Flat 302, Krishna Residency, Shaniwar Peth, Karad City — Leave in door bag',
          map_link: 'https://maps.google.com/?q=17.2892,74.1817',
          wallet_balance: 420, status: 'active'
        },
        {
          user_id: 'U2', role: 'customer', name: 'Rohan Patil', phone: '9876543211',
          pin_hash: pin1234, zone_id: 'Z1',
          address: 'House 14, Mangalwar Peth, Karad City — Ring bell once',
          map_link: 'https://maps.google.com/?q=17.2865,74.1840',
          wallet_balance: -45, status: 'active'
        },
        {
          user_id: 'U3', role: 'customer', name: 'Priya Kulkarni', phone: '9876543212',
          pin_hash: pin1234, zone_id: 'Z2',
          address: 'B-404, Koyna Enclave, Vidyanagar — Security gate drop',
          map_link: 'https://maps.google.com/?q=17.3025,74.1852',
          wallet_balance: 180, status: 'active'
        },
        {
          user_id: 'A1', role: 'agent', name: 'Karthik Pawar', phone: '9988776655',
          pin_hash: pin1234, zone_id: 'Z1',
          address: 'Karad City Hub', map_link: '', wallet_balance: 0, status: 'active'
        },
        {
          user_id: 'A2', role: 'agent', name: 'Suresh Jadhav', phone: '9988776656',
          pin_hash: pin1234, zone_id: 'Z2',
          address: 'Vidyanagar Hub', map_link: '', wallet_balance: 0, status: 'active'
        },
        {
          user_id: 'ADM1', role: 'admin', name: 'Vikas (Admin)', phone: '9000000000',
          pin_hash: pin1234, zone_id: '',
          address: 'Dairy HQ', map_link: '', wallet_balance: 0, status: 'active'
        }
      ],
      subscriptions: [
        {
          sub_id: 'SUB-101', user_id: 'U1', product_id: 'P1', qty: 2,
          plan_days: 30, frequency: 'Daily',
          start_date: todayISO(-5), end_date: todayISO(25),
          paused_dates: [todayISO(3)], status: 'Active'
        },
        {
          sub_id: 'SUB-102', user_id: 'U1', product_id: 'P4', qty: 1,
          plan_days: 15, frequency: 'Alternate-Day',
          start_date: todayISO(-2), end_date: todayISO(13),
          paused_dates: [], status: 'Active'
        },
        {
          sub_id: 'SUB-103', user_id: 'U2', product_id: 'P2', qty: 1,
          plan_days: 30, frequency: 'Daily',
          start_date: todayISO(-10), end_date: todayISO(20),
          paused_dates: [], status: 'Active'
        }
      ],
      orders: [
        {
          order_id: 'ORD-501', date: today, user_id: 'U1', agent_id: 'A1', zone_id: 'Z1',
          items_json: JSON.stringify([{ product_id: 'P1', name: 'A2 Desi Cow Milk', qty: 2, price: 90 }]),
          slot: '6:00 AM - 7:30 AM', subtotal: 180, delivery_fee: 0, total: 180,
          order_type: 'Subscription', status: 'Pending', delivered_at: '', billed: false, note: ''
        },
        {
          order_id: 'ORD-502', date: today, user_id: 'U2', agent_id: 'A1', zone_id: 'Z1',
          items_json: JSON.stringify([{ product_id: 'P2', name: 'Farm Buffalo Milk', qty: 1, price: 82 }]),
          slot: '6:00 AM - 7:30 AM', subtotal: 82, delivery_fee: 15, total: 97,
          order_type: 'Subscription', status: 'Out for Delivery', delivered_at: '', billed: false, note: ''
        },
        {
          order_id: 'ORD-503', date: today, user_id: 'U3', agent_id: 'A2', zone_id: 'Z2',
          items_json: JSON.stringify([{ product_id: 'P1', name: 'A2 Desi Cow Milk', qty: 1, price: 90 }, { product_id: 'P5', name: 'Malai Fresh Paneer', qty: 1, price: 95 }]),
          slot: '6:30 AM - 8:00 AM', subtotal: 185, delivery_fee: 0, total: 185,
          order_type: 'One-Time', status: 'Pending', delivered_at: '', billed: false, note: ''
        },
        {
          order_id: 'ORD-490', date: todayISO(-1), user_id: 'U1', agent_id: 'A1', zone_id: 'Z1',
          items_json: JSON.stringify([{ product_id: 'P1', name: 'A2 Desi Cow Milk', qty: 2, price: 90 }]),
          slot: '6:00 AM - 7:30 AM', subtotal: 180, delivery_fee: 0, total: 180,
          order_type: 'Subscription', status: 'Delivered', delivered_at: `${todayISO(-1)} 06:42`, billed: true, note: ''
        },
        {
          order_id: 'ORD-504', date: tomorrow, user_id: 'U1', agent_id: 'A1', zone_id: 'Z1',
          items_json: JSON.stringify([{ product_id: 'P6', name: 'Bilona A2 Cow Ghee', qty: 1, price: 650 }]),
          slot: '6:00 AM - 7:30 AM', subtotal: 650, delivery_fee: 0, total: 650,
          order_type: 'One-Time', status: 'Pending', delivered_at: '', billed: false, note: ''
        }
      ],
      wallet_txns: [
        {
          txn_id: 'TXN-901', timestamp: `${todayISO(-3)} 10:15`, user_id: 'U1',
          type: 'Credit', amount: 600, balance_after: 600, ref_order_id: '', note: 'UPI Top-up Verified (UTR 412987)'
        },
        {
          txn_id: 'TXN-902', timestamp: `${todayISO(-1)} 06:42`, user_id: 'U1',
          type: 'Debit', amount: 180, balance_after: 420, ref_order_id: 'ORD-490', note: 'Post-delivery charge for ORD-490'
        },
        {
          txn_id: 'TXN-903', timestamp: `${todayISO(-1)} 18:20`, user_id: 'U3',
          type: 'Pending_Topup', amount: 500, balance_after: 180, ref_order_id: '', note: 'UTR: 5541092231 (GPay)'
        }
      ]
    };
  }

  function getMockDB() {
    try {
      const raw = localStorage.getItem(MOCK_DB_KEY);
      if (raw) return JSON.parse(raw);
    } catch {}
    const seed = createSeedDB();
    localStorage.setItem(MOCK_DB_KEY, JSON.stringify(seed));
    return seed;
  }

  function saveMockDB(db) {
    localStorage.setItem(MOCK_DB_KEY, JSON.stringify(db));
  }

  function resetMockDB() {
    const seed = createSeedDB();
    saveMockDB(seed);
    localStorage.removeItem(BOOTSTRAP_CACHE_KEY);
    return seed;
  }

  // ---------- Live Fetch with Retry on Lock/Network Errors ----------
  async function liveRequest(action, payload = {}) {
    const session = getSession();
    const body = JSON.stringify({
      action,
      token: session ? session.token : '',
      ...payload
    });

    let lastErr;
    for (let attempt = 0; attempt < CFG.API_MAX_RETRIES; attempt++) {
      try {
        const res = await fetch(CFG.API_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // avoids CORS preflight on Apps Script
          body
        });
        const data = await res.json();
        if (!data.ok) {
          const isLock = String(data.error || '').toLowerCase().includes('lock') ||
                         String(data.error || '').toLowerCase().includes('busy');
          if (isLock && attempt < CFG.API_MAX_RETRIES - 1) {
            await new Promise((r) => setTimeout(r, CFG.API_RETRY_BASE_MS * Math.pow(2, attempt)));
            continue;
          }
          throw new Error(data.error || 'Request failed');
        }
        if (['saveProduct', 'saveZone', 'saveConfig'].includes(action)) {
          localStorage.removeItem(BOOTSTRAP_CACHE_KEY);
        }
        return data.data;
      } catch (err) {
        lastErr = err;
        if (attempt < CFG.API_MAX_RETRIES - 1) {
          await new Promise((r) => setTimeout(r, CFG.API_RETRY_BASE_MS * Math.pow(2, attempt)));
        }
      }
    }
    throw lastErr;
  }

  // ---------- Mock Router ----------
  async function mockRequest(action, payload = {}) {
    await new Promise((r) => setTimeout(r, 120)); // realistic subtle latency
    const db = getMockDB();
    const session = getSession();

    switch (action) {
      case 'login': {
        const phone = String(payload.phone || '').replace(/\D/g, '').slice(-10);
        const user = db.users.find((u) => u.phone.slice(-10) === phone && u.pin_hash === payload.pinHash);
        if (!user) throw new Error('Invalid phone number or PIN.');
        if (user.status !== 'active') throw new Error('Account is inactive. Contact support.');
        const safeUser = { ...user };
        delete safeUser.pin_hash;
        return { token: `mock_${user.user_id}_${Date.now()}`, user: safeUser };
      }

      case 'getBootstrap': {
        return { config: db.config, zones: db.zones, products: db.products };
      }

      case 'getCustomerDashboard': {
        const user = db.users.find((u) => u.user_id === (payload.userId || session?.user?.user_id));
        if (!user) throw new Error('User not found');
        const safeUser = { ...user }; delete safeUser.pin_hash;
        return {
          user: safeUser,
          subscriptions: db.subscriptions.filter((s) => s.user_id === user.user_id),
          orders: db.orders
            .filter((o) => o.user_id === user.user_id)
            .map((o) => {
              const agent = db.users.find((a) => a.user_id === o.agent_id);
              return { ...o, agent_name: agent ? agent.name : 'Assigning...', agent_phone: agent ? agent.phone : '' };
            })
            .sort((a, b) => b.date.localeCompare(a.date)),
          transactions: db.wallet_txns
            .filter((t) => t.user_id === user.user_id)
            .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
        };
      }

      case 'updateCustomerZone': {
        const user = db.users.find((u) => u.user_id === payload.userId);
        if (!user) throw new Error('User not found');
        if (payload.zoneId) user.zone_id = payload.zoneId;
        if (payload.address !== undefined) user.address = payload.address;
        saveMockDB(db);
        const safeUser = { ...user }; delete safeUser.pin_hash;
        return { user: safeUser };
      }

      case 'submitPreOrder': {
        if (db.config.store_open !== 'true') throw new Error('Store is currently closed for pre-orders.');
        const user = db.users.find((u) => u.user_id === payload.userId);
        const zone = db.zones.find((z) => z.zone_id === (payload.zoneId || user.zone_id));
        if (!zone || !zone.is_active) throw new Error('Your selected zone is not active yet.');

        const items = payload.items || [];
        if (!items.length) throw new Error('Cart is empty.');

        let subtotal = 0;
        const enriched = items.map((it) => {
          const prod = db.products.find((p) => p.product_id === it.product_id);
          if (!prod || !prod.is_active) throw new Error(`Product unavailable: ${it.product_id}`);
          subtotal += prod.price * it.qty;
          return { product_id: prod.product_id, name: prod.name, qty: it.qty, price: prod.price };
        });

        const freeAbove = Number(db.config.free_delivery_above || 150);
        const baseFee = Number(db.config.delivery_fee || 15);
        const deliveryFee = subtotal >= freeAbove ? 0 : baseFee;
        const total = subtotal + deliveryFee;
        const defaultAgent = db.users.find((u) => u.role === 'agent' && u.zone_id === zone.zone_id);

        const order = {
          order_id: 'ORD-' + Math.floor(1000 + Math.random() * 9000),
          date: payload.date || todayISO(1),
          user_id: user.user_id,
          agent_id: defaultAgent ? defaultAgent.user_id : '',
          zone_id: zone.zone_id,
          items_json: JSON.stringify(enriched),
          slot: zone.morning_slot,
          subtotal,
          delivery_fee: deliveryFee,
          total,
          order_type: 'One-Time',
          status: 'Pending',
          delivered_at: '',
          billed: false,
          note: payload.note || ''
        };
        db.orders.unshift(order);
        saveMockDB(db);
        return { order };
      }

      case 'createSubscription': {
        const prod = db.products.find((p) => p.product_id === payload.product_id);
        if (!prod || !prod.allow_subscription) throw new Error('Subscription not enabled for this product.');
        const start = new Date(payload.start_date);
        const end = new Date(start);
        end.setDate(end.getDate() + Number(payload.plan_days || 30));
        const sub = {
          sub_id: 'SUB-' + Math.floor(100 + Math.random() * 900),
          user_id: payload.userId,
          product_id: payload.product_id,
          qty: Number(payload.qty || 1),
          plan_days: Number(payload.plan_days || 30),
          frequency: payload.frequency || 'Daily',
          start_date: payload.start_date,
          end_date: end.toISOString().slice(0, 10),
          paused_dates: [],
          status: 'Active'
        };
        db.subscriptions.unshift(sub);
        saveMockDB(db);
        return { subscription: sub };
      }

      case 'updateSubscription': {
        const sub = db.subscriptions.find((s) => s.sub_id === payload.sub_id);
        if (!sub) throw new Error('Subscription not found');
        if (payload.qty !== undefined) sub.qty = Number(payload.qty);
        if (payload.paused_dates !== undefined) sub.paused_dates = payload.paused_dates;
        if (payload.status !== undefined) sub.status = payload.status;
        saveMockDB(db);
        return { subscription: sub };
      }

      case 'cancelOrder': {
        const ord = db.orders.find((o) => o.order_id === payload.order_id);
        if (!ord) throw new Error('Order not found');
        if (ord.status !== 'Pending') throw new Error('Only Pending orders can be cancelled');
        ord.status = 'Cancelled';
        ord.billed = false;
        ord.note = 'Cancelled by customer';
        saveMockDB(db);
        return { order: ord };
      }

      case 'submitUpiTopup': {
        const user = db.users.find((u) => u.user_id === payload.userId);
        if (!user) throw new Error('User not found');
        const txn = {
          txn_id: 'TXN-' + Math.floor(1000 + Math.random() * 9000),
          timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
          user_id: user.user_id,
          type: 'Pending_Topup',
          amount: Number(payload.amount),
          balance_after: user.wallet_balance,
          ref_order_id: '',
          note: `UTR: ${payload.utr || 'N/A'}${payload.note ? ' — ' + payload.note : ''}`
        };
        db.wallet_txns.unshift(txn);
        saveMockDB(db);
        return { transaction: txn };
      }

      case 'getAgentQueue': {
        const date = payload.date || todayISO(0);
        const agent = db.users.find((u) => u.user_id === (payload.agentId || session?.user?.user_id));
        const orders = db.orders
          .filter((o) => o.date === date && (o.agent_id === agent?.user_id || (!o.agent_id && o.zone_id === agent?.zone_id)))
          .map((o) => {
            const cust = db.users.find((u) => u.user_id === o.user_id) || {};
            const zone = db.zones.find((z) => z.zone_id === o.zone_id) || {};
            return {
              ...o,
              customer_name: cust.name || 'Customer',
              customer_phone: cust.phone || '',
              address: cust.address || '',
              map_link: cust.map_link || '',
              area_name: zone.area_name || ''
            };
          });
        return { orders, date };
      }

      case 'startRoute': {
        const ord = db.orders.find((o) => o.order_id === payload.order_id);
        if (!ord) throw new Error('Order not found');
        ord.status = 'Out for Delivery';
        saveMockDB(db);
        return { order: ord };
      }

      case 'markDelivered': {
        const ord = db.orders.find((o) => o.order_id === payload.order_id);
        if (!ord) throw new Error('Order not found');
        if (ord.billed) return { order: ord, alreadyBilled: true };
        const user = db.users.find((u) => u.user_id === ord.user_id);
        if (!user) throw new Error('Customer not found');

        const grace = Number(db.config.negative_grace_limit || -100);
        const newBal = Number(user.wallet_balance) - Number(ord.total);
        // Allow delivery within grace or flag for admin
        user.wallet_balance = newBal;
        ord.status = 'Delivered';
        ord.delivered_at = new Date().toISOString().slice(0, 16).replace('T', ' ');
        ord.billed = true;

        db.wallet_txns.unshift({
          txn_id: 'TXN-' + Math.floor(1000 + Math.random() * 9000),
          timestamp: ord.delivered_at,
          user_id: user.user_id,
          type: 'Debit',
          amount: Number(ord.total),
          balance_after: newBal,
          ref_order_id: ord.order_id,
          note: `Post-delivery charge for ${ord.order_id}` + (newBal < grace ? ' (Exceeds grace limit)' : '')
        });
        saveMockDB(db);
        return { order: ord, wallet_balance: newBal };
      }

      case 'markMissed': {
        const ord = db.orders.find((o) => o.order_id === payload.order_id);
        if (!ord) throw new Error('Order not found');
        ord.status = 'Missed';
        ord.note = payload.reason || 'Skipped';
        ord.billed = false;
        saveMockDB(db);
        return { order: ord };
      }

      case 'getAdminDashboard': {
        return {
          config: db.config,
          zones: db.zones,
          products: db.products,
          users: db.users.map(({ pin_hash, ...rest }) => rest),
          subscriptions: db.subscriptions,
          orders: db.orders,
          wallet_txns: db.wallet_txns
        };
      }

      case 'generateSubscriptionOrders': {
        const targetDate = payload.date || todayISO(0);
        let created = 0;
        const activeSubs = db.subscriptions.filter((s) => s.status === 'Active');
        activeSubs.forEach((sub) => {
          if (targetDate < sub.start_date || targetDate > sub.end_date) return;
          if ((sub.paused_dates || []).includes(targetDate)) return;
          if (sub.frequency === 'Alternate-Day') {
            const diffDays = Math.round((new Date(targetDate) - new Date(sub.start_date)) / 86400000);
            if (diffDays % 2 !== 0) return;
          }
          const exists = db.orders.some(
            (o) => o.date === targetDate && o.user_id === sub.user_id && o.order_type === 'Subscription' &&
                   o.items_json.includes(sub.product_id)
          );
          if (exists) return;

          const prod = db.products.find((p) => p.product_id === sub.product_id);
          const user = db.users.find((u) => u.user_id === sub.user_id);
          if (!prod || !user) return;
          const zone = db.zones.find((z) => z.zone_id === user.zone_id) || {};
          const agent = db.users.find((u) => u.role === 'agent' && u.zone_id === user.zone_id);
          const subtotal = prod.price * sub.qty;
          const fee = subtotal >= Number(db.config.free_delivery_above || 150) ? 0 : Number(db.config.delivery_fee || 15);

          db.orders.unshift({
            order_id: 'ORD-' + Math.floor(1000 + Math.random() * 9000),
            date: targetDate,
            user_id: user.user_id,
            agent_id: agent ? agent.user_id : '',
            zone_id: user.zone_id,
            items_json: JSON.stringify([{ product_id: prod.product_id, name: prod.name, qty: sub.qty, price: prod.price }]),
            slot: zone.morning_slot || '6:00 AM - 7:30 AM',
            subtotal,
            delivery_fee: fee,
            total: subtotal + fee,
            order_type: 'Subscription',
            status: 'Pending',
            delivered_at: '',
            billed: false,
            note: ''
          });
          created++;
        });
        saveMockDB(db);
        return { created, date: targetDate };
      }

      case 'assignOrders': {
        const ids = payload.order_ids || [];
        db.orders.forEach((o) => {
          if (ids.includes(o.order_id)) o.agent_id = payload.agent_id;
        });
        saveMockDB(db);
        return { updated: ids.length };
      }

      case 'saveProduct': {
        const p = payload.product;
        const idx = db.products.findIndex((x) => x.product_id === p.product_id);
        if (idx >= 0) db.products[idx] = { ...db.products[idx], ...p };
        else db.products.push({ ...p, product_id: p.product_id || 'P' + (db.products.length + 1) });
        saveMockDB(db);
        localStorage.removeItem(BOOTSTRAP_CACHE_KEY);
        return { products: db.products };
      }

      case 'saveZone': {
        const z = payload.zone;
        const idx = db.zones.findIndex((x) => x.zone_id === z.zone_id);
        if (idx >= 0) db.zones[idx] = { ...db.zones[idx], ...z };
        else db.zones.push({ ...z, zone_id: z.zone_id || 'Z' + (db.zones.length + 1) });
        saveMockDB(db);
        localStorage.removeItem(BOOTSTRAP_CACHE_KEY);
        return { zones: db.zones };
      }

      case 'saveConfig': {
        db.config = { ...db.config, ...payload.updates };
        saveMockDB(db);
        localStorage.removeItem(BOOTSTRAP_CACHE_KEY);
        return { config: db.config };
      }

      case 'resolveTopup': {
        const txn = db.wallet_txns.find((t) => t.txn_id === payload.txn_id);
        if (!txn || txn.type !== 'Pending_Topup') throw new Error('Pending top-up not found');
        const user = db.users.find((u) => u.user_id === txn.user_id);
        if (payload.approve) {
          user.wallet_balance = Number(user.wallet_balance) + Number(txn.amount);
          txn.type = 'Credit';
          txn.balance_after = user.wallet_balance;
          txn.note = txn.note + ' [Approved]';
        } else {
          txn.type = 'Rejected_Topup';
          txn.note = txn.note + ' [Rejected]';
        }
        saveMockDB(db);
        return { txn, wallet_balance: user.wallet_balance };
      }

      case 'manualWalletAdjust': {
        const user = db.users.find((u) => u.user_id === payload.user_id);
        if (!user) throw new Error('User not found');
        const amt = Number(payload.amount);
        const type = payload.type === 'Debit' ? 'Debit' : 'Credit';
        user.wallet_balance = type === 'Credit'
          ? Number(user.wallet_balance) + amt
          : Number(user.wallet_balance) - amt;
        const txn = {
          txn_id: 'TXN-' + Math.floor(1000 + Math.random() * 9000),
          timestamp: new Date().toISOString().slice(0, 16).replace('T', ' '),
          user_id: user.user_id,
          type,
          amount: amt,
          balance_after: user.wallet_balance,
          ref_order_id: '',
          note: payload.note || 'Admin adjustment'
        };
        db.wallet_txns.unshift(txn);
        saveMockDB(db);
        return { txn, wallet_balance: user.wallet_balance };
      }

      default:
        throw new Error(`Unknown action: ${action}`);
    }
  }

  // ---------- Unified Call + 15-min Bootstrap Cache ----------
  async function call(action, payload = {}) {
    if (CFG.USE_MOCK_DATA) {
      return mockRequest(action, payload);
    }
    return liveRequest(action, payload);
  }

  async function getBootstrap(forceRefresh = false) {
    if (!forceRefresh) {
      try {
        const cached = JSON.parse(localStorage.getItem(BOOTSTRAP_CACHE_KEY) || 'null');
        if (cached && Date.now() - cached.ts < CFG.CACHE_TTL_MS) {
          return cached.data;
        }
      } catch {}
    }
    const data = await call('getBootstrap');
    localStorage.setItem(BOOTSTRAP_CACHE_KEY, JSON.stringify({ ts: Date.now(), data }));
    return data;
  }

  function buildWhatsAppLink(phone, text) {
    const clean = String(phone || '').replace(/\D/g, '');
    const full = clean.length === 10 ? `${CFG.COUNTRY_CODE}${clean}` : clean;
    return `https://wa.me/${full}?text=${encodeURIComponent(text)}`;
  }

  window.API = {
    call,
    getBootstrap,
    getSession,
    setSession,
    sha256,
    showToast,
    formatCurrency,
    todayISO,
    buildWhatsAppLink,
    resetMockDB
  };
})();
