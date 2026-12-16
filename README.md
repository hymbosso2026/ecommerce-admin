# E-Commerce Admin Management System

A professional web-based **e-commerce admin console** built with **Vue 3** and **ECharts 5** — no build step, no dependencies to install: open it and it runs.

> Lab project: *Design and Implementation of a Web-Based E-Commerce Admin Management System*

<p align="center">
  <img src="https://img.shields.io/badge/version-3.3.0-0e9f6e" alt="version">
  <img src="https://img.shields.io/badge/node-%E2%89%A522.13-43853d" alt="node">
  <img src="https://github.com/hymbosso2026/ecommerce-admin/actions/workflows/ci.yml/badge.svg" alt="CI">
  <img src="https://img.shields.io/badge/tests-62%2F62-brightgreen" alt="tests">
  <img src="https://img.shields.io/badge/database-SQLite-003b57" alt="sqlite">
  <img src="https://img.shields.io/badge/runtime%20dependencies-0-lightgrey" alt="zero-deps">
  <img src="https://img.shields.io/badge/languages-EN%20%C2%B7%20zh%20%C2%B7%20FR-blue" alt="i18n">
</p>

<p align="center">
  <img src="screenshots/02-dashboard.png" alt="E-Commerce Admin dashboard" width="80%">
</p>

## ✨ Highlights

- **Feature 1 — Login** : cinematic glassmorphism page, Enter-key quick login, wrong-credential shake + toast, `sessionStorage` persistence across refreshes, logout in the top-right corner.
  - Demo account: **admin** / **123456**
  - **Security layer**: password stored as **salted SHA-256 hash** (never plaintext), **5-failure lockout (5 min)**, **30-minute session timeout**, immutable **audit trail**.
- **Feature 2 — Main frame** : top bar (system name, live date & clock, administrator chip, logout), **smart global search** (categories + products + orders with fuzzy matching, jump + highlight), collapsible sidebar with three expandable groups (*Management* / *Statistics* / *Intelligence*), simulated routing with **hash deep links** (`index.html#analytics`), active menu highlighting.
- **Feature 3 — Categories** : full CRUD in a shared dialog, auto-generated IDs, simple pagination, delete confirmation, `localStorage` persistence.
- **Feature 4 — Products** : category filter dropdown, add / edit dialog with validation (discount ≤ original price, stock ≥ 0, unit cost, lead time), details dialog with a **dynamic SVG placeholder artwork**, delete confirmation.
- **Feature 5 — Orders** : search by order number **on button click only** (not while typing), status filter, order details dialog with line-item table and total, delete confirmation.
- **Feature 6 — Statistics** : ECharts **bar chart** of monthly sales and **donut pie chart** of orders by category — both initialized only **after the DOM has rendered** (`nextTick` + `requestAnimationFrame`), and computed **live from the order data**.
- **Feature 7 — Business Intelligence** : hot-product ranking (ECharts horizontal bar), **low-rotation detection** (inventory turnover), **profit & margin per product** (Revenue − COGS), **replenishment forecasting** — Safety Stock `SS = z·σd·√L`, Reorder Point `ROP = d·L + SS`, Economic Order Quantity `EOQ = √(2DS/H)`, recommended order quantity. **Every figure is clickable (ⓘ) and opens the official recognized formula with the real values substituted — 100% computed from the data.**
- **Feature 8 — Security Center** : password change (re-hash with new salt), security status cards, data-protection checklist, full **audit log** (login success / failure / lockout / password change / logout).
- **Feature 9 — Real backend (NEW)** : a zero-dependency **Node.js REST API + SQLite database** (`node:sqlite`). When the app is served from `http://localhost:8080`, the server becomes the source of truth:
  - **Server-side salted SHA-256** — passwords are verified in the database, never in the browser.
  - **Lockout & sessions on the server** — 5 failed attempts → 5-minute lock; sessions expire after 30 minutes of inactivity (sliding renewal); every request is authenticated with a bearer token.
  - **Full CRUD over HTTP** — every category / product / order change is written to `data/ecommerce.db` (transactional, parameterized SQL).
  - **Server-side audit trail** — logins, failures, lockouts, data saves, password changes, logout: all recorded in the database and shown in the Security Center.
  - **Automatic dual mode** — open the files directly (`file://`) for the offline demo, or run `node server.js` for the real full-stack mode. The same UI works in both.
- **Feature 10 — Multi-user & roles (NEW)** : 4 roles — **admin** (full control), **manager** (all business data, no user management), **cashier** (order status + invoices, read-only elsewhere), **viewer** (read-only). User management screen (admin only), role badges everywhere, and **the same permissions enforced server-side** (403 on forbidden routes) — the UI only *hides* buttons; the API *forbids* the actions.
- **Feature 11 — Backups, exports, invoices (NEW)** : one-click **database backup** (also automatic at every start + every 6 hours, last 14 kept) with download; **CSV export** (UTF-8 BOM) and **real Excel export** (SpreadsheetML `.xls`, opens in Excel/WPS) for categories, products and orders; **printable invoices** (printer-ready window with business header, line items, totals).
- **Feature 12 — Customer storefront (NEW)** : `shop.html` — a public product grid with category filters, **cart**, checkout with **Mobile Money / card / cash-on-delivery**, and a real order created in the same database (visible instantly in the console's Orders screen).
- **Feature 13 — Security hardening (NEW)** : **rate limiting per IP** (login 10/min, orders 20/min), server-side session tokens (64-hex, stored hashed), XSS-escaped rendering, 2 MB body limit, and **compliance tools** — export your personal data as JSON, delete your audit history on request.
- **Feature 14 — Business toolkit (Lot A, NEW)** :
  - **Real product images** — upload PNG/JPG/WebP/GIF in the product form (server mode), shown in the console, the details dialog and the storefront.
  - **SKU codes** on every product (shown, searchable, exported, printed on invoices).
  - **Compliant invoices** — company profile (RC, NIU, VAT 19.25%, sequential invoice numbers `INV-2026-XXXX`), VAT breakdown (HT + TVA = TTC), printable with the company letterhead.
  - **Light CRM** — customer records with order history and total spent; every storefront order creates or updates its customer automatically.
  - **Email outbox + real SMTP sending** — automatic e-mails for order confirmation, payment receipts and low-stock alerts. With `SMTP_HOST`/`SMTP_USER`/`SMTP_PASS` configured, e-mails (verification codes included) are **really sent** through any provider (Gmail, Outlook, QQ…); otherwise they stay in the admin outbox (demo mode).
  - **Bulk CSV import** — download a template, fill it, import products (auto-matches categories, validates prices and stock).
- **Feature 15 — Production security (Lot B, NEW)** :
  - **Two-factor authentication (2FA)** — TOTP (RFC 6238, Google Authenticator / Authy / Microsoft Authenticator), enabled from the Security Center; login becomes a 2-step flow with a 6-digit code. Users table shows a 2FA badge per account.
  - **OWASP security headers on every response** — CSP, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `X-Content-Type-Options: nosniff`.
  - **File audit logging** — every audit event is written to `data/logs/audit-YYYY-MM-DD.log` (daily rotation) alongside the in-app audit trail; server errors go to `data/logs/server-*.log`.
  - **Automated tests + CI** — 62-check API suite (`npm test`) and a ready GitHub Actions workflow (`.github/workflows/ci.yml`): syntax check → fresh server → full test suite on every push.
  - **PostgreSQL migration kit** — `node tools/export-pg.js` generates `data/pg-migration.sql` (full schema in PostgreSQL dialect + all data as safe INSERTs, 145 rows) for enterprise deployments on PostgreSQL.
- **Feature 16 — Real commerce (Lot C, NEW)** :
  - **Real payment flow** — orders are created `pending` and become `paid` through `POST /api/pay` (gateway-ready: swap the simulated Mobile Money call for MTN MoMo / Orange Money / Stripe credentials and it works unchanged).
  - **Payment reference** — every paid order carries a unique `PAY-2026-XXXXXX` reference, shown in the shop success screen, the orders table, the order details and printed on the invoice.
  - **Automatic stock decrement** — stock is checked and decremented atomically at order time; if an item is out of stock the order is refused cleanly (HTTP 400) and nothing is modified; low-stock e-mails fire automatically when stock falls to the reorder point.
  - **Customer receipt** — the storefront success screen shows the order number, payment reference and a printable receipt (window.print) in addition to the admin VAT invoice.
- **Feature 17 — Customer accounts (Lot D, NEW)** :
  - **Registration with unique identity** — a customer signs up with name, e-mail, phone, address and password; e-mail and phone are **unique** (duplicates refused), passwords are salted + hashed.
  - **E-mail verification** — a 6-digit code is sent to the customer's e-mail: really via SMTP when configured (Gmail/Outlook/QQ…), otherwise stored in the admin outbox (demo); the account is activated only after the code is entered.
  - **Remembered login** — a 30-day client session is stored in the browser (localStorage), so returning customers don't register again; with lockout after 5 failed attempts.
  - **My orders + delivery confirmation** — the client sees their order history, and when the goods arrive, one click marks the order **delivered** (audited, e-mail receipt, visible to the administrator). The storefront is the only client-facing area; the admin console remains behind its own role-based login.
- **Bonus** : dashboard with KPI cards, revenue trend chart and a **Business Health panel** (health score ring + out-of-stock / restock / slow-mover alerts), **3 languages (EN / 中文 / FR)**, **dark mode**, theme-aware charts, toasts, custom confirm dialogs, responsive layout, 31 realistic products (with cost & lead time) and 37 orders as seed data.

## 📸 Screenshots

| Login (2FA) | Admin dashboard | Business intelligence |
|---|---|---|
| ![login](screenshots/16-login-2fa-step.png) | ![dashboard](screenshots/02-dashboard.png) | ![bi](screenshots/03-business-intelligence.png) |

| Security center | Customer storefront | Orders & invoices |
|---|---|---|
| ![security](screenshots/09-security-backup.png) | ![shop](screenshots/15-shop-real-images.png) | ![orders](screenshots/08-orders-invoice.png) |

*More captures in the `screenshots/` folder (registration, payment receipt, delivery confirmation, CRM, VAT settings, outbox…).*

## 🚀 Run it

### Option A — Full-stack mode (recommended) : Node + SQLite
```
node server.js
```
Then open http://localhost:8080/login.html — the app runs against the real REST API and the SQLite database (`data/ecommerce.db`, created automatically). Reset everything with `node server.js --reset`.

### Option B — VS Code + Live Server (front-end only)
1. Install the **Live Server** extension (`ritwickdey.LiveServer`) — it is listed in `.vscode/extensions.json`.
2. Open this folder in VS Code.
3. Right-click `login.html` → **Open with Live Server** (port 5501 is pre-configured).
> In this mode the API is not used — the app automatically falls back to its offline (browser) data layer.

### Option C — Offline demo (no server at all)
Open `login.html` directly with a double click (`file://`). The app detects the mode and keeps everything in the browser.

### Option D — Eclipse
1. `File` → `Import…` → `General` → **Existing Projects into Workspace** → select this folder.
2. Open `login.html` with `Open With` → *Web Browser* (or any browser), via Live Server or `server.js`.

## 🗂️ Project structure

```
ecommerce-admin/
├── login.html            # login page (Vue app #1)
├── index.html            # admin console (Vue app #2, session-guarded)
├── shop.html             # customer storefront (public, cart + checkout)
├── css/style.css         # full design system, light + dark themes
├── js/
│   ├── i18n.js           # EN / 中文 / FR dictionary (with parameters)
│   ├── ui.js             # SVG icons, formatters, dynamic SVG artwork, ID generator
│   ├── data.js           # realistic seed data — products carry cost & lead time
│   ├── store.js          # storage layer (localStorage in local mode, API in server mode)
│   ├── crypto.js         # pure-JS SHA-256 (offline, verified against test vectors)
│   ├── security.js       # salted hashing, lockout, session timeout, audit trail (local mode)
│   ├── api.js            # dual-mode client: REST API in server mode, local fallback otherwise
│   ├── analytics.js      # BI engine: profit, turnover, SS / ROP / EOQ + formula proof
│   ├── components.js     # all UI components (dashboard + 9 modules incl. Users)
│   ├── login.js          # login logic (works with both local and server security)
│   ├── admin.js          # root app, simulated routing + hash links, clock, theme, roles
│   └── shop.js           # storefront app (catalogue, cart, checkout)
├── lib/                  # bundled Vue 3 + ECharts (works offline)
├── server.js             # Node server: static files + REST API (zero dependencies)
├── db.js                 # SQLite schema, seed data, queries, migrations (node:sqlite)
├── data/ecommerce.db     # SQLite database (created automatically on first run)
├── data/backups/         # automatic backups (start + every 6h, last 14 kept)
├── data/uploads/         # uploaded product images (served publicly)
├── tools/api-test.ps1    # 32-check API test suite (roles, backups, rate limit, shop, CRM, VAT, uploads)
├── screenshots/          # verification screenshots
└── .project              # Eclipse project descriptor
```

## 🔌 REST API

| Method | Route                | Auth                       | Description                                          |
| ------ | -------------------- | -------------------------- | ---------------------------------------------------- |
| POST   | `/api/login`         | — (rate-limited 10/min/IP) | Verify credentials → bearer token (64 hex) + role    |
| POST   | `/api/logout`        | ✔                          | Invalidate the current session                       |
| GET    | `/api/data`          | ✔                          | Full dataset: categories, products, orders           |
| PUT    | `/api/data`          | admin, manager             | Persist changed collections (transactional)          |
| GET    | `/api/audit`         | ✔                          | Last 200 audit events (server-side trail)            |
| POST   | `/api/audit`         | ✔                          | Append an audit event                                |
| POST   | `/api/password`      | ✔                          | Change password (current password required, ≥ 6 chars) |
| GET    | `/api/users`         | admin                      | List users with roles                                |
| POST   | `/api/users`         | admin                      | Create user `{ username, password, role }`           |
| PUT    | `/api/users`         | admin                      | Update role / password                               |
| DELETE | `/api/users`         | admin                      | Delete user `{ username }` (self-delete forbidden)   |
| POST   | `/api/backup`        | admin                      | Create a database backup now                         |
| GET    | `/api/backup`        | admin                      | List backups (name, size, date)                      |
| GET    | `/api/backup/download` | admin (or valid token)   | Download a backup file                               |
| GET    | `/api/catalog`       | — (public)                 | Categories + products for the storefront             |
| POST   | `/api/order`         | — (public, 20/min/IP)      | Create a customer order (decrements stock, auto-creates the customer)  |
| POST   | `/api/pay`           | — (public, 10/min/IP)      | Confirm a Mobile Money / card payment, issue the `PAY-…` reference      |
| POST   | `/api/auth/register` | — (public, 10/min/IP)      | Client sign-up (unique e-mail + phone, sends verification code)         |
| POST   | `/api/auth/verify`   | — (public, 10/min/IP)      | Confirm the account with the 6-digit code (returns a session token)     |
| POST   | `/api/auth/login`    | — (public, 10/min/IP)      | Client login (remembered session, 5-try lockout)                        |
| POST   | `/api/auth/logout`   | client token               | Revoke the client session                                               |
| GET    | `/api/auth/me`       | client token               | Client profile + order history                                          |
| POST   | `/api/auth/confirm-delivery` | client token       | Client confirms the goods arrived → order `delivered`                   |
| PATCH  | `/api/order`         | admin, manager, cashier    | Change an order's status                             |
| GET    | `/api/settings`      | ✔                          | Company profile (VAT, RC, NIU, invoice counter)      |
| PUT    | `/api/settings`      | admin                      | Update the company profile                           |
| GET    | `/api/customers`     | ✔                          | Customer records (CRM)                               |
| POST   | `/api/customers`     | admin, manager             | Create a customer                                    |
| PUT    | `/api/customers`     | admin, manager             | Update a customer                                    |
| DELETE | `/api/customers`     | admin, manager             | Delete a customer                                    |
| GET    | `/api/emails`        | admin, manager             | Email outbox (simulated notifications)               |
| DELETE | `/api/emails`        | admin, manager             | Clear the outbox                                     |
| POST   | `/api/upload`        | admin, manager             | Upload a product image (base64 PNG/JPG/WebP/GIF ≤ 800 KB) |
| GET    | `/api/2fa/status`    | ✔                          | Is two-factor authentication enabled?               |
| POST   | `/api/2fa/setup`     | ✔                          | Generate a TOTP secret + `otpauth://` URI           |
| POST   | `/api/2fa/enable`    | ✔                          | Verify the 6-digit code and enable 2FA              |
| POST   | `/api/2fa/disable`   | ✔                          | Verify the current code and disable 2FA             |

Authentication uses `Authorization: Bearer <token>`. Tokens are stored hashed, expire after 30 minutes of inactivity and are renewed on every request. All SQL is parameterized; request bodies are size-limited (2 MB) and validated; every protected route answers **403** when the role is insufficient. With 2FA enabled, `/api/login` answers `2fa-required` after the password and only issues the token once the valid TOTP code is supplied.

## 🛠️ Tech choices (defence-ready)

- **Vue 3 (global build, bundled locally)** — works even without internet.
- **ECharts 5 (bundled locally)** — bar + pie charts with gradient styling.
- **Node.js built-in SQLite (`node:sqlite`)** — a real relational database with zero `npm install`, zero native builds: tables, transactions, parameterized queries.
- **REST API in pure Node** — no Express dependency; routing, JSON body parsing, bearer-token auth and rate-safe lockout implemented by hand (easy to defend in a report).
- **Dual-mode architecture** — same codebase serves the offline demo (`file://`) and the full-stack deployment (`http://`), switching automatically via `js/api.js`.
- **Architecture** : data owned by the root app → passed as props to view components → every mutation emits `changed` → root synchronises all collections (to `localStorage` in local mode, to the API + SQLite in server mode).
- **Session** : `ea_session` in `sessionStorage` (local mode) or server-side session token (server mode); locale/theme preferences persist in `localStorage`.

## 🔧 Reset the demo data

- **Server mode** : stop the server, run `node server.js --reset`, start it again — the database is re-seeded and the password returns to `123456` (useful after a lockout).
- **Local (offline) mode** : open DevTools (F12) → Console → `localStorage.clear()` → refresh. The seed data will be regenerated.

## 🔑 Credentials

| Role     | Username  | Password     | Permissions                                              |
| -------- | --------- | ------------ | -------------------------------------------------------- |
| Admin    | `admin`   | `123456`     | Everything: data, users, backups                         |
| Manager  | `manager` | `manager123` | All business data; no user management, no backups        |
| Cashier  | `cashier` | `cashier123` | Order status + invoices; read-only elsewhere             |
| Viewer   | `viewer`  | `viewer123`  | Read-only (analytics, statistics, search)                |

## 🏭 Production deployment guide (sell-ready)

The same codebase runs unchanged in production — the server is zero-dependency Node.js with built-in SQLite. A **complete, ready-to-run deployment kit** is provided in `deploy/` (Docker, Docker Compose, Nginx, systemd, HTTPS + step-by-step guide).

**Recommended — one command with Docker Compose:**

```bash
docker compose -f deploy/docker-compose.yml up -d --build
```

See **[`deploy/deploy.md`](deploy/deploy.md)** for the full guide: Docker, bare-metal systemd + Nginx, HTTPS with Certbot, backups, security checklist and troubleshooting.

**Want a public link in 10 minutes (free, no credit card)?** Follow **[`deploy/heberger-render.md`](deploy/heberger-render.md)** — deploy this repo on Render (or Railway) and get a live client link `https://…/shop.html`.

### 1. Local / intranet quick start
```
node --no-warnings server.js
```
- Console : http://localhost:8080/login.html
- Storefront : http://localhost:8080/shop.html

### 2. Windows service (auto-restart)
`DEMO-START.bat` starts the server; for production use **NSSM**:
```
nssm install ECommerceAdmin "C:\Program Files\nodejs\node.exe" "--no-warnings server.js"
nssm set ECommerceAdmin AppDirectory <path>\ecommerce-admin
nssm start ECommerceAdmin
```

### 3. Linux VPS (Ubuntu/Debian) with PM2
```bash
sudo apt update && sudo apt install -y nodejs
sudo npm i -g pm2
pm2 start server.js --no-warnings --name ecommerce
pm2 save && pm2 startup
```

### 4. Public exposure with nginx + HTTPS
```nginx
server {
    listen 80;
    server_name shop.example.com;
    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```
Then `sudo certbot --nginx -d shop.example.com` (Let's Encrypt). Because rate limiting is keyed by IP, the app already sees the real client IP through `X-Forwarded-For` only when behind a proxy — in a direct deployment no change is needed.

### 5. Go-live checklist
- [x] Change the default passwords (`admin/123456`) before first use
- [x] Keep `data/` on a backup schedule (automatic local backups + copy `data/backups/` off-site)
- [x] HTTPS everywhere (Let's Encrypt)
- [x] Firewall: only ports 80/443 open; the static server **refuses to serve `data/`, `server.js`, `db.js` and dotfiles** (verified with a 403 test)
- [x] Test the API suite after any change: `powershell -ExecutionPolicy Bypass -File tools\api-test.ps1`
