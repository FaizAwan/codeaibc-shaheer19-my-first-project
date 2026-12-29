/* Dashboard shell: sidebar, dashboard KPIs, module routing, reports, export/import. */
const App = {
  scope: 'tenant',
  init(){
    if (document.body.dataset.scope === 'platform') this.scope = 'platform';
    this.renderSidebar();
    const label = document.getElementById('session-label');
    if (label) {
      const user = sessionStorage.getItem('mp_user') || 'demo';
      const role = sessionStorage.getItem('mp_role') || (this.scope === 'platform' ? 'superadmin' : 'tenant');
      label.textContent = 'Signed in as ' + user + ' (' + role + ')';
    }
    window.addEventListener('hashchange', () => this.route());
    document.getElementById('menu-btn').addEventListener('click', () =>
      document.getElementById('sidebar').classList.toggle('open'));
    document.getElementById('export-btn').addEventListener('click', () => this.export());
    document.getElementById('import-btn').addEventListener('click', () => document.getElementById('import-file').click());
    document.getElementById('import-file').addEventListener('change', e => {
      const f = e.target.files[0];
      if (!f) return;
      if (!confirm('Importing replaces all demo data in this browser. Continue?')) return;
      const rd = new FileReader();
      rd.onload = () => {
        const r = DB.importAll(rd.result);
        toast(r.ok ? 'Data imported.' : r.error, r.ok ? 'success' : 'error');
        if (r.ok) this.route();
      };
      rd.readAsText(f);
    });
    this.route();
  },
  modules(){
    const scope = this.scope;
    return window.MODS.filter(m => scope === 'tenant' ? m.id !== 'tenants' && m.id !== 'plans' && m.id !== 'subpayments' && m.id !== 'subscriptions' : ['tenants','plans','subscriptions','subpayments','users','settings','auditlog'].includes(m.id));
  },
  renderSidebar(){
    const groups = {};
    const mods = this.modules();
    if (this.scope === 'tenant') groups['Home'] = [{id:'dashboard', title:'Dashboard'}];
    mods.forEach(m => { (groups[m.group] = groups[m.group] || []).push(m); });
    groups['Reports'] = [{id:'reports', title:'Reports'}];
    let html = '<a class="logo" href="index.html"><span class="brand-name">BAZAAR ONE</span></a><nav>';
    for (const [g, items] of Object.entries(groups)) {
      html += '<div class="nav-group"><h3>' + esc(g) + '</h3>' +
        items.map(m => '<a href="#/' + m.id + '" data-mod="' + m.id + '">' + esc(m.title) + '</a>').join('') + '</div>';
    }
    html += '</nav>';
    document.getElementById('sidebar').innerHTML = html;
  },
  route(){
    const id = (location.hash.replace('#/','') || (this.scope==='tenant' ? 'dashboard' : 'tenants'));
    document.querySelectorAll('.nav-group a').forEach(a =>
      a.classList.toggle('active', a.dataset.mod === id));
    document.getElementById('sidebar').classList.remove('open');
    if (id === 'dashboard') this.dashboard();
    else if (id === 'reports') this.reports();
    else if (modById(id)) Crud.open(id);
    else Crud.open(this.modules()[0].id);
  },
  dashboard(){
    const orders = DB.all('orders');
    const active = orders.filter(o => o.status !== 'cancelled');
    const revenue = active.reduce((s,o) => s + o.total, 0);
    const sellers = DB.all('sellers').filter(s => s.status === 'active').length;
    const low = DB.all('inventory').filter(i => i.stock <= i.reorder).length;
    const payable = DB.all('commissions').filter(c => c.status === 'payable')
      .reduce((s,c) => s + c.amount, 0);
    const disputes = DB.all('disputes').filter(d => d.status === 'open').length;
    const recent = DB.list('orders', { perPage: 5 }).rows;
    document.getElementById('screen').innerHTML =
      '<h1>Dashboard</h1><p class="small muted">All figures are calculated from the demo data.</p>' +
      '<div class="kpi-grid">' +
        '<div class="kpi"><div class="num">' + orders.length + '</div><div class="small muted">Orders</div></div>' +
        '<div class="kpi"><div class="num">' + DB.fmt(revenue) + '</div><div class="small muted">Revenue (not cancelled)</div></div>' +
        '<div class="kpi"><div class="num">' + sellers + '</div><div class="small muted">Active sellers</div></div>' +
        '<div class="kpi"><div class="num">' + low + '</div><div class="small muted">Low stock items</div></div>' +
        '<div class="kpi"><div class="num">' + DB.fmt(payable) + '</div><div class="small muted">Commission payable</div></div>' +
        '<div class="kpi"><div class="num">' + disputes + '</div><div class="small muted">Open disputes</div></div>' +
      '</div>' +
      '<h2 style="margin-top:var(--sp-6)">Recent orders</h2>' +
      '<div class="table-wrap"><table><thead><tr><th>Order</th><th>Buyer</th><th>Status</th><th>Total</th></tr></thead><tbody>' +
      recent.map(o => '<tr><td>#' + o.id + ' ' + esc(o.order_no) + '</td><td>' +
        esc((DB.get('buyers', o.buyer) || {}).name || '—') + '</td><td>' +
        '<span class="badge ' + (o.status==='cancelled'?'error':o.status==='delivered'?'success':'warning') + '">' + esc(o.status) + '</span></td><td>' + DB.fmt(o.total) + '</td></tr>').join('') +
      '</tbody></table></div>';
  },
  reports(){
    const orders = DB.all('orders').filter(o => o.status !== 'cancelled');
    const bySeller = {};
    orders.forEach(o => (o.items||[]).forEach(it => {
      const p = DB.get('products', it.product);
      if (p) bySeller[p.seller] = (bySeller[p.seller]||0) + it.price * it.qty;
    }));
    const rows = Object.entries(bySeller).map(([sid, amt]) => {
      const s = DB.get('sellers', Number(sid));
      return { name: s ? s.name : 'Seller #' + sid, amount: amt };
    });
    document.getElementById('screen').innerHTML =
      '<div class="app-topbar"><h1>Reports</h1><span class="spacer"></span>' +
      '<button class="btn btn-primary no-print" onclick="window.print()">Print</button></div>' +
      '<p class="small muted">Figures come from the demo data. Printed reports show clean tables.</p>' +
      '<h2>Sales by seller</h2><div class="table-wrap"><table><thead><tr><th>Seller</th><th>Sales (PKR)</th></tr></thead><tbody>' +
      rows.map(r => '<tr><td>' + esc(r.name) + '</td><td>' + DB.fmt(r.amount) + '</td></tr>').join('') +
      '</tbody></table></div>' +
      '<h2 style="margin-top:var(--sp-6)">Low stock report</h2><div class="table-wrap"><table><thead><tr><th>Variant</th><th>Branch</th><th>Stock</th><th>Reorder level</th></tr></thead><tbody>' +
      DB.all('inventory').filter(i => i.stock <= i.reorder).map(i => {
        const v = DB.get('variants', i.variant); const b = DB.get('branches', i.branch);
        return '<tr><td>' + esc(v ? v.sku : '—') + '</td><td>' + esc(b ? b.name : '—') + '</td><td>' + i.stock + '</td><td>' + i.reorder + '</td></tr>';
      }).join('') || '<tr><td colspan="4">Nothing is low on stock.</td></tr>' +
      '</tbody></table></div>';
  },
  export(){
    const blob = new Blob([DB.exportAll()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'bazaarone-data.json';
    a.click();
    URL.revokeObjectURL(a.href);
    toast('Data exported as JSON.', 'success');
  }
};
document.addEventListener('DOMContentLoaded', () => App.init());