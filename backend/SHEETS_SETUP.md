# Google Sheets & Apps Script Setup Guide

Follow these steps to connect the **PastureFresh Dairy PWA** to a live Google Sheets database and deploy on **GitHub Pages**.

---

## 1. Create the Google Sheet (Auto-Setup)

1. Go to [Google Sheets](https://sheets.google.com) and create a new blank spreadsheet (e.g. `PastureFresh_DB`).
2. Open **Extensions → Apps Script**.
3. Delete any default code in `Code.gs` and paste the entire contents of `backend/Code.gs`.
4. Click **Save** (`Ctrl+S`).
5. In the Apps Script toolbar, select **`setupSheets`** from the function dropdown and click **Run** (grant permissions when prompted).
   - This automatically creates all 7 tabs (`Config`, `Zones`, `Products`, `Users`, `Subscriptions`, `Orders`, `Wallet_Txns`) with headers and sample seed data (PIN `1234` for all sample accounts).

---

### Tab 1: `Config`
| key | value |
| :--- | :--- |
| `store_open` | `true` |
| `cutoff_time` | `21:00` |
| `delivery_fee` | `15` |
| `free_delivery_above` | `150` |
| `negative_grace_limit` | `-100` |
| `admin_upi_id` | `pasturefresh@upi` |
| `admin_whatsapp` | `919876543210` |

### Tab 2: `Zones`
| zone_id | area_name | pincode | morning_slot | is_active |
| :--- | :--- | :--- | :--- | :--- |
| `Z1` | `Indiranagar` | `560038` | `6:00 AM - 7:30 AM` | `TRUE` |
| `Z2` | `Koramangala` | `560034` | `6:30 AM - 8:00 AM` | `TRUE` |

### Tab 3: `Products`
| product_id | name | category | unit | price | stock | allow_subscription | image_url | is_active |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `P1` | `A2 Desi Cow Milk` | `Milk` | `1 Ltr Glass Bottle` | `90` | `120` | `TRUE` | `🥛` | `TRUE` |
| `P2` | `Farm Buffalo Milk` | `Milk` | `1 Ltr Pouch` | `82` | `85` | `TRUE` | `🐄` | `TRUE` |

### Tab 4: `Users`
> **Note:** `pin_hash` is the SHA-256 hex digest of the 4-digit PIN.  
> For PIN `1234`, `pin_hash` is `03ac674216f3e15c761ee1a5e255f067953623c8b388b4459e13f978d7c846f4`.

| user_id | role | name | phone | pin_hash | zone_id | address | map_link | wallet_balance | status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `U1` | `customer` | `Ananya Sharma` | `9876543210` | `03ac6742...46f4` | `Z1` | `Flat 302, Greenview Apts — Leave in door bag` | `https://maps.google.com/?q=12.9784,77.6408` | `420` | `active` |
| `A1` | `agent` | `Karthik Gowda` | `9988776655` | `03ac6742...46f4` | `Z1` | `Indiranagar Hub` | | `0` | `active` |
| `ADM1` | `admin` | `Admin` | `9000000000` | `03ac6742...46f4` | | `Dairy HQ` | | `0` | `active` |

### Tab 5: `Subscriptions`
Headers: `sub_id`, `user_id`, `product_id`, `qty`, `plan_days`, `frequency`, `start_date`, `end_date`, `paused_dates`, `status`

### Tab 6: `Orders`
Headers: `order_id`, `date`, `user_id`, `agent_id`, `zone_id`, `items_json`, `slot`, `subtotal`, `delivery_fee`, `total`, `order_type`, `status`, `delivered_at`, `billed`, `note`

### Tab 7: `Wallet_Txns`
Headers: `txn_id`, `timestamp`, `user_id`, `type`, `amount`, `balance_after`, `ref_order_id`, `note`

---

## 2. Deploy Google Apps Script (`Code.gs`)

1. Open your Google Sheet → **Extensions → Apps Script**.
2. Delete any default code in `Code.gs` and paste the entire contents of `backend/Code.gs`.
3. Click **Save** (Ctrl+S).
4. Click **Deploy → New deployment**.
5. Select type **Web app**:
   - **Execute as:** `Me`
   - **Who has access:** `Anyone`
6. Click **Deploy**, authorize the script permissions, and copy the **Web App URL** (`https://script.google.com/macros/s/.../exec`).

---

## 3. Connect Frontend & Publish on GitHub Pages

1. Open `js/config.js` and update:
   ```js
   USE_MOCK_DATA: false,
   API_URL: 'https://script.google.com/macros/s/YOUR_ACTUAL_DEPLOYMENT_ID/exec'
   ```
2. Push the repository to GitHub.
3. In GitHub: **Settings → Pages → Build and deployment → Deploy from a branch** (`main` / `/ (root)`).
4. Open your GitHub Pages URL on mobile and tap **Add to Home Screen** to install as a PWA!
