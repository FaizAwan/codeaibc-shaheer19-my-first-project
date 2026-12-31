/* Shared header, footer, toasts and small helpers for all pages. */
function esc(s){ return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function toast(msg, type){
  const wrap = document.querySelector('.toast-wrap');
  if(!wrap) return;
  const el = document.createElement('div');
  el.className = 'toast ' + (type||'');
  el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(() => el.remove(), 4000);
}
function cartCount(){
  try{ return DB.all('carts').reduce((s,i)=>s+Number(i.qty||0),0); }catch(e){}
  /* Pages without data.js: read the saved demo cart directly. */
  try{
    const raw = localStorage.getItem('mp_db_v8') || localStorage.getItem('mp_db_v7') || localStorage.getItem('mp_db_v6') || localStorage.getItem('mp_db_v5') || localStorage.getItem('mp_db_v4') || localStorage.getItem('mp_db_v3') || localStorage.getItem('mp_db_v2') || localStorage.getItem('mp_db_v1');
    const db = raw ? JSON.parse(raw) : null;
    return ((db && db.carts) || []).reduce((s,i)=>s+Number(i.qty||0),0);
  }catch(e){ return 0; }
}
function renderHeader(){
  const el = document.getElementById('site-header');
  if(!el) return;
  const page = document.body.dataset.page || '';
  const links = [
    ['index.html','Home'],['shop.html','Shop'],['about.html','About'],
    ['features.html','Features'],['services.html','Services'],['contact.html','Contact'],
    ['pricing.html','Pricing'],['login.html','Login']
  ];
  el.innerHTML = '<div class="header-inner container">' +
    '<a class="logo" href="index.html"><span class="brand-name">BAZAAR ONE</span></a>' +
    '<nav class="main-nav" id="main-nav" aria-label="Main">' + links.map(l =>
      '<a href="' + l[0] + '"' + (l[0]===page?' class="active" aria-current="page"':'') + '>' + l[1] + '</a>').join('') + '</nav>' +
    '<div class="header-actions">' +
      '<a class="cart-link" href="wishlist.html" aria-label="Wishlist">' +
        '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 21s-7-4.5-9.5-9C.9 8.9 2.6 5 6 5c2 0 3.4 1.1 6 3.4C14.6 6.1 16 5 18 5c3.4 0 5.1 3.9 3.5 7C19 16.5 12 21 12 21z"/></svg></a>' +
      '<a class="cart-link" href="cart.html" aria-label="Cart">' +
        '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 3h2l2 12h10l2-8H6"/><circle cx="9" cy="20" r="1.5"/><circle cx="17" cy="20" r="1.5"/></svg>' +
        '<span class="cart-count" id="cart-count">' + cartCount() + '</span></a>' +
      '<button class="menu-btn" id="menu-btn" aria-label="Menu" aria-expanded="false">' +
        '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>' +
      '</button>' +
    '</div></div>';
  const btn = document.getElementById('menu-btn');
  const nav = document.getElementById('main-nav');
  btn.addEventListener('click', () => {
    const open = nav.classList.toggle('open');
    btn.setAttribute('aria-expanded', open);
  });
}
function renderFooter(){
  const el = document.getElementById('site-footer');
  if(!el) return;
  el.innerHTML = '<div class="container">' +
    '<div class="footer-grid">' +
      '<div><h4 class="brand-badge"><span class="brand-name">BAZAAR ONE</span></h4><p class="small">A demo marketplace where many sellers sell to many buyers in one big online shop.</p></div>' +
      '<div><h4>Shop</h4><p class="small"><a href="shop.html">All products</a><br><a href="cart.html">Cart</a><br><a href="wishlist.html">Wishlist</a></p></div>' +
      '<div><h4>Company</h4><p class="small"><a href="about.html">About</a><br><a href="services.html">Services</a><br><a href="contact.html">Contact</a></p></div>' +
      '<div><h4>SaaS</h4><p class="small"><a href="pricing.html">Pricing</a><br><a href="signup.html">Sign up</a><br><a href="login.html">Login</a><br><a href="app.html">Dashboard</a></p></div>' +
    '</div>' +
    '<p class="footer-note">Demo project for CodeAIBC. All data is sample data stored in this browser only. No real passwords or card details are collected.</p>' +
  '</div>';
}
document.addEventListener('DOMContentLoaded', () => {
  renderHeader(); renderFooter();
  if(!document.querySelector('.toast-wrap')){
    const w = document.createElement('div'); w.className = 'toast-wrap';
    document.body.appendChild(w);
  }
});
