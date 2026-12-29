# BAZAAR ONE - Demo Online Marketplace

Front-end only demo (HTML, CSS, JavaScript). Open `index.html` by double-clicking it, no server needed.

- Data layer: `js/data.js` (localStorage). Replace with an API later without touching screens.
- Module configs: `js/modules-a.js`, `js/modules-b.js` (32 modules).
- Generic CRUD screens: `js/crud.js` (search, filter, sort, pagination, detail, forms, validation, confirm delete).
- Business logic: `js/data.js` `placeOrder` (stock + commission + shipment + tracking), `cancel` (restores stock, cancels commission).
- Dashboard: `app.html` (tenant), `admin.html` (super admin). Reports and JSON export/import inside.
- Protected modules (orders, returns, refunds, commissions, payouts, subscriptions, subscription payments) use Cancel / Reverse with a reason. Audit log is read-only.
- Upgrade page: `dynamic.html` explains Python + PostgreSQL next steps.

## How to run
Open `index.html` in a browser. Data lives in your browser only; use Export JSON to back it up.

## How to run (Python + PostgreSQL next step)
Ask for the upgrade: schema.sql plus a Flask/FastAPI app with real logins will be added.

Update note: demo data now seeds under localStorage key `mp_db_v3`; new visitors start with an empty cart and wishlist, and the dashboard/admin pages require the demo login.
