/**
 * PastureFresh Dairy — Google Apps Script Backend API (Code.gs)
 * Deploy as Web App: Execute as "Me", Who has access: "Anyone".
 */

const SESSION_TTL_SEC = 60 * 60 * 12; // 12 hours

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents || '{}');
    const action = body.action;
    if (!action) return jsonErr('Missing action');

    const publicActions = ['login', 'getBootstrap'];
    let session = null;
    if (!publicActions.includes(action)) {
      session = verifySession(body.token);
      if (!session) return jsonErr('Session expired. Please sign in again.');
    }

    const result = routeAction(action, body, session);
    return jsonOk(result);
  } catch (err) {
    return jsonErr(err.message || String(err));
  }
}

function doGet() {
  return ContentService.createTextOutput(
    JSON.stringify({ ok: true, service: 'Sangam Milk Farm, Karad API' })
  ).setMimeType(ContentService.MimeType.JSON);
}

function jsonOk(data) {
  return ContentService.createTextOutput(JSON.stringify({ ok: true, data }))
    .setMimeType(ContentService.MimeType.JSON);
}

function jsonErr(error) {
  return ContentService.createTextOutput(JSON.stringify({ ok: false, error }))
    .setMimeType(ContentService.MimeType.JSON);
}

// ---------- Sheet Helpers ----------
function getSheet(name) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(name);
  if (!sh) throw new Error('Missing sheet tab: ' + name);
  return sh;
}

function readTable(name) {
  const sh = getSheet(name);
  const values = sh.getDataRange().getValues();
  if (values.length < 2) return [];
  const headers = values[0].map(String);
  const dateTimeCols = ['timestamp', 'delivered_at'];
  return values.slice(1).map((row, idx) => {
    const obj = { _row: idx + 2 };
    headers.forEach((h, i) => {
      let val = row[i];
      if (val instanceof Date) {
        val = dateTimeCols.includes(h) ? isoDateTime(val) : isoDate(val);
      }
      obj[h] = val;
    });
    return obj;
  });
}

function getConfigMap() {
  const rows = readTable('Config');
  const map = {};
  rows.forEach((r) => { map[String(r.key)] = String(r.value); });
  return map;
}

function verifySession(token) {
  if (!token) return null;
  const raw = CacheService.getScriptCache().get('sess_' + token);
  return raw ? JSON.parse(raw) : null;
}

function requireRole(session, roles) {
  const r = session && session.role ? String(session.role).trim().toLowerCase() : '';
  if (!r || !roles.includes(r)) {
    throw new Error('Unauthorized: insufficient role permissions (got "' + (r || 'none') + '")');
  }
}

function withLock(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) {
    throw new Error('Server busy (lock timeout). Please retry.');
  }
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function isoDate(d) {
  return Utilities.formatDate(d || new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

function isoDateTime(d) {
  return Utilities.formatDate(d || new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm');
}

// ---------- Action Router ----------
function routeAction(action, body, session) {
  switch (action) {
    case 'login': {
      const phone = String(body.phone || '').replace(/\D/g, '').slice(-10);
      const users = readTable('Users');
      const u = users.find(
        (x) => String(x.phone).replace(/\D/g, '').slice(-10) === phone &&
               String(x.pin_hash) === String(body.pinHash)
      );
      if (!u) throw new Error('Invalid phone number or PIN.');
      if (String(u.status) !== 'active') throw new Error('Account is inactive.');

      const roleNorm = String(u.role || '').trim().toLowerCase();
      const token = Utilities.getUuid();
      const safeUser = {
        user_id: u.user_id, role: roleNorm, name: u.name, phone: String(u.phone),
        zone_id: u.zone_id, address: u.address, map_link: u.map_link,
        wallet_balance: Number(u.wallet_balance || 0), status: u.status
      };
      CacheService.getScriptCache().put('sess_' + token, JSON.stringify(safeUser), SESSION_TTL_SEC);
      return { token, user: safeUser };
    }

    case 'getBootstrap': {
      return {
        config: getConfigMap(),
        zones: readTable('Zones').map((z) => ({
          ...z, is_active: z.is_active === true || String(z.is_active).toLowerCase() === 'true'
        })),
        products: readTable('Products').map((p) => ({
          ...p,
          price: Number(p.price),
          stock: Number(p.stock),
          allow_subscription: p.allow_subscription === true || String(p.allow_subscription).toLowerCase() === 'true',
          is_active: p.is_active === true || String(p.is_active).toLowerCase() === 'true'
        }))
      };
    }

    case 'getCustomerDashboard': {
      const uid = session.role === 'admin' && body.userId ? body.userId : session.user_id;
      const users = readTable('Users');
      const u = users.find((x) => x.user_id === uid);
      if (!u) throw new Error('User not found');
      const agents = users.filter((x) => x.role === 'agent');

      const subs = readTable('Subscriptions')
        .filter((s) => s.user_id === uid)
        .map((s) => ({
          ...s,
          qty: Number(s.qty),
          plan_days: Number(s.plan_days),
          paused_dates: s.paused_dates ? JSON.parse(s.paused_dates) : []
        }));

      const orders = readTable('Orders')
        .filter((o) => o.user_id === uid)
        .map((o) => {
          const ag = agents.find((a) => a.user_id === o.agent_id);
          return {
            ...o,
            subtotal: Number(o.subtotal),
            delivery_fee: Number(o.delivery_fee),
            total: Number(o.total),
            billed: o.billed === true || String(o.billed).toLowerCase() === 'true',
            agent_name: ag ? ag.name : 'Assigning...',
            agent_phone: ag ? String(ag.phone) : ''
          };
        })
        .sort((a, b) => String(b.date).localeCompare(String(a.date)));

      const txns = readTable('Wallet_Txns')
        .filter((t) => t.user_id === uid)
        .map((t) => ({ ...t, amount: Number(t.amount), balance_after: Number(t.balance_after) }))
        .sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)));

      return {
        user: {
          user_id: u.user_id, role: u.role, name: u.name, phone: String(u.phone),
          zone_id: u.zone_id, address: u.address, map_link: u.map_link,
          wallet_balance: Number(u.wallet_balance || 0), status: u.status
        },
        subscriptions: subs,
        orders,
        transactions: txns
      };
    }

    case 'updateCustomerZone': {
      return withLock(() => {
        const sh = getSheet('Users');
        const users = readTable('Users');
        const u = users.find((x) => x.user_id === session.user_id);
        if (!u) throw new Error('User not found');
        if (body.zoneId) sh.getRange(u._row, 6).setValue(body.zoneId);
        if (body.address !== undefined) sh.getRange(u._row, 7).setValue(body.address);
        u.zone_id = body.zoneId || u.zone_id;
        u.address = body.address !== undefined ? body.address : u.address;
        return { user: u };
      });
    }

    case 'submitPreOrder': {
      return withLock(() => {
        const cfg = getConfigMap();
        if (cfg.store_open !== 'true') throw new Error('Store is currently closed.');
        const zones = readTable('Zones');
        const zone = zones.find((z) => z.zone_id === (body.zoneId || session.zone_id));
        if (!zone || !(zone.is_active === true || String(zone.is_active).toLowerCase() === 'true')) {
          throw new Error('Delivery zone is inactive.');
        }

        const products = readTable('Products');
        let subtotal = 0;
        const enriched = (body.items || []).map((it) => {
          const p = products.find((x) => x.product_id === it.product_id);
          if (!p) throw new Error('Product not found: ' + it.product_id);
          subtotal += Number(p.price) * Number(it.qty);
          return { product_id: p.product_id, name: p.name, qty: Number(it.qty), price: Number(p.price) };
        });
        if (!enriched.length) throw new Error('Cart is empty.');

        const freeAbove = Number(cfg.free_delivery_above || 150);
        const fee = subtotal >= freeAbove ? 0 : Number(cfg.delivery_fee || 15);
        const total = subtotal + fee;
        const agent = readTable('Users').find((u) => u.role === 'agent' && u.zone_id === zone.zone_id);
        const orderId = 'ORD-' + Math.floor(1000 + Math.random() * 9000);

        getSheet('Orders').appendRow([
          orderId, body.date || isoDate(new Date(Date.now() + 86400000)),
          session.user_id, agent ? agent.user_id : '', zone.zone_id,
          JSON.stringify(enriched), zone.morning_slot, subtotal, fee, total,
          'One-Time', 'Pending', '', false, body.note || ''
        ]);
        return { order: { order_id: orderId, total } };
      });
    }

    case 'createSubscription': {
      return withLock(() => {
        const subId = 'SUB-' + Math.floor(100 + Math.random() * 900);
        const start = new Date(body.start_date);
        const end = new Date(start.getTime() + Number(body.plan_days || 30) * 86400000);
        getSheet('Subscriptions').appendRow([
          subId, session.user_id, body.product_id, Number(body.qty || 1),
          Number(body.plan_days || 30), body.frequency || 'Daily',
          body.start_date, isoDate(end), '[]', 'Active'
        ]);
        return { subscription: { sub_id: subId } };
      });
    }

    case 'updateSubscription': {
      return withLock(() => {
        const sh = getSheet('Subscriptions');
        const sub = readTable('Subscriptions').find((s) => s.sub_id === body.sub_id && s.user_id === session.user_id);
        if (!sub) throw new Error('Subscription not found');
        if (body.qty !== undefined) sh.getRange(sub._row, 4).setValue(Number(body.qty));
        if (body.paused_dates !== undefined) sh.getRange(sub._row, 9).setValue(JSON.stringify(body.paused_dates));
        if (body.status !== undefined) sh.getRange(sub._row, 10).setValue(body.status);
        return { updated: true };
      });
    }

    case 'cancelOrder': {
      return withLock(() => {
        const sh = getSheet('Orders');
        const ord = readTable('Orders').find((o) => o.order_id === body.order_id);
        if (!ord) throw new Error('Order not found');
        if (session.role !== 'admin' && ord.user_id !== session.user_id) {
          throw new Error('Unauthorized to cancel this order');
        }
        if (ord.status !== 'Pending') {
          throw new Error('Only Pending orders can be cancelled');
        }
        sh.getRange(ord._row, 12).setValue('Cancelled');
        sh.getRange(ord._row, 14).setValue(false);
        sh.getRange(ord._row, 15).setValue('Cancelled by customer');
        return { order_id: ord.order_id, status: 'Cancelled' };
      });
    }

    case 'submitUpiTopup': {
      return withLock(() => {
        const txnId = 'TXN-' + Math.floor(1000 + Math.random() * 9000);
        getSheet('Wallet_Txns').appendRow([
          txnId, isoDateTime(), session.user_id, 'Pending_Topup',
          Number(body.amount), session.wallet_balance || 0, '',
          'UTR: ' + (body.utr || '') + (body.note ? ' — ' + body.note : '')
        ]);
        return { txn_id: txnId };
      });
    }

    case 'getAgentQueue': {
      requireRole(session, ['agent', 'admin']);
      const targetDate = body.date || isoDate();
      const users = readTable('Users');
      const zones = readTable('Zones');
      const orders = readTable('Orders')
        .filter((o) => String(o.date).slice(0, 10) === targetDate &&
          (o.agent_id === session.user_id || (!o.agent_id && o.zone_id === session.zone_id)))
        .map((o) => {
          const cust = users.find((u) => u.user_id === o.user_id) || {};
          const z = zones.find((zn) => zn.zone_id === o.zone_id) || {};
          return {
            ...o,
            customer_name: cust.name || 'Customer',
            customer_phone: String(cust.phone || ''),
            address: cust.address || '',
            map_link: cust.map_link || '',
            area_name: z.area_name || ''
          };
        });
      return { orders, date: targetDate };
    }

    case 'startRoute': {
      requireRole(session, ['agent', 'admin']);
      return withLock(() => {
        const sh = getSheet('Orders');
        const ord = readTable('Orders').find((o) => o.order_id === body.order_id);
        if (!ord) throw new Error('Order not found');
        sh.getRange(ord._row, 12).setValue('Out for Delivery');
        return { order_id: ord.order_id, status: 'Out for Delivery' };
      });
    }

    case 'markDelivered': {
      requireRole(session, ['agent', 'admin']);
      return withLock(() => {
        const ordSh = getSheet('Orders');
        const usrSh = getSheet('Users');
        const txnSh = getSheet('Wallet_Txns');

        const ord = readTable('Orders').find((o) => o.order_id === body.order_id);
        if (!ord) throw new Error('Order not found');
        const alreadyBilled = ord.billed === true || String(ord.billed).toLowerCase() === 'true';
        if (alreadyBilled) return { order_id: ord.order_id, alreadyBilled: true };

        const user = readTable('Users').find((u) => u.user_id === ord.user_id);
        if (!user) throw new Error('Customer not found');

        const total = Number(ord.total || 0);
        const newBal = Number(user.wallet_balance || 0) - total;
        const nowStr = isoDateTime();

        // Atomic post-delivery billing
        usrSh.getRange(user._row, 9).setValue(newBal);
        ordSh.getRange(ord._row, 12).setValue('Delivered');
        ordSh.getRange(ord._row, 13).setValue(nowStr);
        ordSh.getRange(ord._row, 14).setValue(true);

        txnSh.appendRow([
          'TXN-' + Math.floor(1000 + Math.random() * 9000),
          nowStr, user.user_id, 'Debit', total, newBal, ord.order_id,
          'Post-delivery charge for ' + ord.order_id
        ]);
        return { order_id: ord.order_id, wallet_balance: newBal };
      });
    }

    case 'markMissed': {
      requireRole(session, ['agent', 'admin']);
      return withLock(() => {
        const ordSh = getSheet('Orders');
        const ord = readTable('Orders').find((o) => o.order_id === body.order_id);
        if (!ord) throw new Error('Order not found');
        ordSh.getRange(ord._row, 12).setValue('Missed');
        ordSh.getRange(ord._row, 14).setValue(false);
        ordSh.getRange(ord._row, 15).setValue(body.reason || 'Skipped');
        return { order_id: ord.order_id, status: 'Missed' };
      });
    }

    case 'getAdminDashboard': {
      requireRole(session, ['admin']);
      return {
        config: getConfigMap(),
        zones: readTable('Zones').map((z) => ({
          ...z, is_active: z.is_active === true || String(z.is_active).toLowerCase() === 'true'
        })),
        products: readTable('Products').map((p) => ({
          ...p,
          price: Number(p.price),
          stock: Number(p.stock),
          allow_subscription: p.allow_subscription === true || String(p.allow_subscription).toLowerCase() === 'true',
          is_active: p.is_active === true || String(p.is_active).toLowerCase() === 'true'
        })),
        users: readTable('Users').map(({ pin_hash, ...rest }) => rest),
        subscriptions: readTable('Subscriptions').map((s) => ({
          ...s,
          qty: Number(s.qty),
          plan_days: Number(s.plan_days),
          paused_dates: typeof s.paused_dates === 'string' && s.paused_dates ? JSON.parse(s.paused_dates) : []
        })),
        orders: readTable('Orders').map((o) => ({
          ...o,
          subtotal: Number(o.subtotal),
          delivery_fee: Number(o.delivery_fee),
          total: Number(o.total),
          billed: o.billed === true || String(o.billed).toLowerCase() === 'true'
        })),
        wallet_txns: readTable('Wallet_Txns').map((t) => ({
          ...t, amount: Number(t.amount), balance_after: Number(t.balance_after)
        }))
      };
    }

    case 'generateSubscriptionOrders': {
      requireRole(session, ['admin']);
      return withLock(() => {
        const targetDate = body.date || isoDate();
        const subs = readTable('Subscriptions').filter((s) => s.status === 'Active');
        const orders = readTable('Orders');
        const products = readTable('Products');
        const users = readTable('Users');
        const zones = readTable('Zones');
        const cfg = getConfigMap();
        const newRows = [];

        subs.forEach((sub) => {
          const start = String(sub.start_date).slice(0, 10);
          const end = String(sub.end_date).slice(0, 10);
          if (targetDate < start || targetDate > end) return;
          const paused = sub.paused_dates ? JSON.parse(sub.paused_dates) : [];
          if (paused.includes(targetDate)) return;
          if (sub.frequency === 'Alternate-Day') {
            const diffDays = Math.round((new Date(targetDate + 'T00:00:00') - new Date(start + 'T00:00:00')) / 86400000);
            if (diffDays % 2 !== 0) return;
          }

          const exists = orders.some(
            (o) => String(o.date).slice(0, 10) === targetDate && o.user_id === sub.user_id &&
                   o.order_type === 'Subscription' && String(o.items_json).includes(sub.product_id)
          );
          if (exists) return;

          const prod = products.find((p) => p.product_id === sub.product_id);
          const user = users.find((u) => u.user_id === sub.user_id);
          if (!prod || !user) return;
          const zone = zones.find((z) => z.zone_id === user.zone_id) || {};
          const agent = users.find((u) => u.role === 'agent' && u.zone_id === user.zone_id);
          const subtotal = Number(prod.price) * Number(sub.qty);
          const fee = subtotal >= Number(cfg.free_delivery_above || 150) ? 0 : Number(cfg.delivery_fee || 15);

          newRows.push([
            'ORD-' + Math.floor(1000 + Math.random() * 9000),
            targetDate, user.user_id, agent ? agent.user_id : '', user.zone_id,
            JSON.stringify([{ product_id: prod.product_id, name: prod.name, qty: Number(sub.qty), price: Number(prod.price) }]),
            zone.morning_slot || '6:00 AM - 7:30 AM', subtotal, fee, subtotal + fee,
            'Subscription', 'Pending', '', false, ''
          ]);
        });

        if (newRows.length) {
          const ordSh = getSheet('Orders');
          ordSh.getRange(ordSh.getLastRow() + 1, 1, newRows.length, newRows[0].length).setValues(newRows);
        }
        return { created: newRows.length, date: targetDate };
      });
    }

    case 'assignOrders': {
      requireRole(session, ['admin']);
      return withLock(() => {
        const sh = getSheet('Orders');
        const orders = readTable('Orders');
        const ids = body.order_ids || [];
        orders.forEach((o) => {
          if (ids.includes(o.order_id)) sh.getRange(o._row, 4).setValue(body.agent_id);
        });
        return { updated: ids.length };
      });
    }

    case 'resolveTopup': {
      requireRole(session, ['admin']);
      return withLock(() => {
        const txnSh = getSheet('Wallet_Txns');
        const usrSh = getSheet('Users');
        const txn = readTable('Wallet_Txns').find((t) => t.txn_id === body.txn_id);
        if (!txn || txn.type !== 'Pending_Topup') throw new Error('Pending top-up not found');
        const user = readTable('Users').find((u) => u.user_id === txn.user_id);
        if (body.approve) {
          const newBal = Number(user.wallet_balance || 0) + Number(txn.amount);
          usrSh.getRange(user._row, 9).setValue(newBal);
          txnSh.getRange(txn._row, 4).setValue('Credit');
          txnSh.getRange(txn._row, 6).setValue(newBal);
          txnSh.getRange(txn._row, 8).setValue(txn.note + ' [Approved]');
        } else {
          txnSh.getRange(txn._row, 4).setValue('Rejected_Topup');
          txnSh.getRange(txn._row, 8).setValue(txn.note + ' [Rejected]');
        }
        return { resolved: true };
      });
    }

    case 'manualWalletAdjust': {
      requireRole(session, ['admin']);
      return withLock(() => {
        const usrSh = getSheet('Users');
        const txnSh = getSheet('Wallet_Txns');
        const user = readTable('Users').find((u) => u.user_id === body.user_id);
        if (!user) throw new Error('User not found');
        const amt = Number(body.amount);
        const newBal = body.type === 'Debit'
          ? Number(user.wallet_balance || 0) - amt
          : Number(user.wallet_balance || 0) + amt;
        usrSh.getRange(user._row, 9).setValue(newBal);
        txnSh.appendRow([
          'TXN-' + Math.floor(1000 + Math.random() * 9000),
          isoDateTime(), user.user_id, body.type, amt, newBal, '', body.note || 'Admin adjustment'
        ]);
        return { wallet_balance: newBal };
      });
    }

    case 'saveConfig': {
      requireRole(session, ['admin']);
      return withLock(() => {
        const sh = getSheet('Config');
        const rows = readTable('Config');
        Object.entries(body.updates || {}).forEach(([k, v]) => {
          const existing = rows.find((r) => r.key === k);
          if (existing) sh.getRange(existing._row, 2).setValue(String(v));
          else sh.appendRow([k, String(v)]);
        });
        return { saved: true };
      });
    }

    case 'saveProduct': {
      requireRole(session, ['admin']);
      return withLock(() => {
        const p = body.product;
        const sh = getSheet('Products');
        const rows = readTable('Products');
        const existing = rows.find((r) => r.product_id === p.product_id);
        const rowData = [
          p.product_id || 'P' + (rows.length + 1), p.name, p.category, p.unit,
          Number(p.price), Number(p.stock), !!p.allow_subscription, p.image_url || '🥛', !!p.is_active
        ];
        if (existing) sh.getRange(existing._row, 1, 1, rowData.length).setValues([rowData]);
        else sh.appendRow(rowData);
        return { saved: true };
      });
    }

    case 'saveZone': {
      requireRole(session, ['admin']);
      return withLock(() => {
        const z = body.zone;
        const sh = getSheet('Zones');
        const rows = readTable('Zones');
        const existing = rows.find((r) => r.zone_id === z.zone_id);
        const rowData = [
          z.zone_id || 'Z' + (rows.length + 1), z.area_name, String(z.pincode),
          z.morning_slot, !!z.is_active
        ];
        if (existing) sh.getRange(existing._row, 1, 1, rowData.length).setValues([rowData]);
        else sh.appendRow(rowData);
        return { saved: true };
      });
    }

    default:
      throw new Error('Unknown action: ' + action);
  }
}

/**
 * ONE-CLICK SHEET INITIALIZER
 * Run `setupSheets` once from the Apps Script editor to create all 7 tabs,
 * headers, and sample seed rows (PIN for all sample users is 1234).
 */
function setupSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const pin1234 = '03ac674216f3e15c761ee1a5e255f067953623c8b388b4459e13f978d7c846f4';
  const today = isoDate(new Date());
  const nextMonth = isoDate(new Date(Date.now() + 30 * 86400000));

  const schema = {
    Config: [
      ['key', 'value'],
      ['store_open', 'true'],
      ['cutoff_time', '21:00'],
      ['delivery_fee', '15'],
      ['free_delivery_above', '150'],
      ['negative_grace_limit', '-100'],
      ['admin_upi_id', 'sangammilk@upi'],
      ['admin_whatsapp', '919876543210']
    ],
    Zones: [
      ['zone_id', 'area_name', 'pincode', 'morning_slot', 'is_active'],
      ['Z1', 'Karad City', '415110', '6:00 AM - 7:30 AM', true],
      ['Z2', 'Vidyanagar', '415124', '6:30 AM - 8:00 AM', true],
      ['Z3', 'Malkapur', '415539', '6:00 AM - 7:30 AM', true],
      ['Z4', 'Ogalewadi', '415105', '7:00 AM - 8:30 AM', true]
    ],
    Products: [
      ['product_id', 'name', 'category', 'unit', 'price', 'stock', 'allow_subscription', 'image_url', 'is_active'],
      ['P1', 'A2 Desi Cow Milk', 'Milk', '1 Ltr Pouch', 90, 120, true, './assets/products/cow-milk.png', true],
      ['P2', 'Organic Buffalo Milk', 'Milk', '1 Ltr Pouch', 82, 85, true, './assets/products/buffalo-milk.png', true],
      ['P3', 'Toned Fresh Cow Milk', 'Milk', '500 ml Pouch', 34, 150, true, './assets/products/cow-milk.png', true],
      ['P4', 'Fresh Set Curd (Dahi)', 'Curd & Paneer', '400 g Tub', 55, 45, true, './assets/products/curd.png', true],
      ['P5', 'Malai Fresh Paneer', 'Curd & Paneer', '200 g Pack', 95, 30, false, './assets/products/paneer.png', true],
      ['P6', 'Homestyle Cow Ghee', 'Ghee & Butter', '500 ml Jar', 650, 18, false, './assets/products/cow-ghee.png', true]
    ],
    Users: [
      ['user_id', 'role', 'name', 'phone', 'pin_hash', 'zone_id', 'address', 'map_link', 'wallet_balance', 'status'],
      ['U1', 'customer', 'Ananya Deshmukh', '9876543210', pin1234, 'Z1', 'Flat 302, Krishna Residency, Karad City — Leave in door bag', 'https://maps.google.com/?q=17.2892,74.1817', 420, 'active'],
      ['U2', 'customer', 'Rohan Patil', '9876543211', pin1234, 'Z1', 'House 14, Mangalwar Peth, Karad City — Ring bell once', 'https://maps.google.com/?q=17.2865,74.1840', -45, 'active'],
      ['A1', 'agent', 'Karthik Pawar', '9988776655', pin1234, 'Z1', 'Karad City Hub', '', 0, 'active'],
      ['ADM1', 'admin', 'Admin', '9000000000', pin1234, '', 'Sangam Milk Farm, Karad HQ', '', 0, 'active']
    ],
    Subscriptions: [
      ['sub_id', 'user_id', 'product_id', 'qty', 'plan_days', 'frequency', 'start_date', 'end_date', 'paused_dates', 'status'],
      ['SUB-101', 'U1', 'P1', 2, 30, 'Daily', today, nextMonth, '[]', 'Active']
    ],
    Orders: [
      ['order_id', 'date', 'user_id', 'agent_id', 'zone_id', 'items_json', 'slot', 'subtotal', 'delivery_fee', 'total', 'order_type', 'status', 'delivered_at', 'billed', 'note']
    ],
    Wallet_Txns: [
      ['txn_id', 'timestamp', 'user_id', 'type', 'amount', 'balance_after', 'ref_order_id', 'note']
    ]
  };

  Object.entries(schema).forEach(([tabName, rows]) => {
    let sh = ss.getSheetByName(tabName);
    if (!sh) sh = ss.insertSheet(tabName);
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, rows.length, rows[0].length).setValues(rows);
      sh.setFrozenRows(1);
    }
  });
}
