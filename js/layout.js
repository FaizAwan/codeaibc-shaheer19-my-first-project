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
  try{ return DB.all('carts').reduce((s,i)=>s+i.qty,0); }catch(e){ return 0; }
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
    '<a class="logo" href="index.html">Bazaar<span>ia</span></a>' +
    '<nav class="main-nav" id="main-nav">' + links.map(l =>
      '<a href="' + l[0] + (l[0]===page?' class="active"':'') + '">' + l[1] + '</a>').join('') + '</nav>' +
    '<div class="header-actions">' +
      '<a class="btn btn-primary" href="dynamic.html">Do you want to make this DYNAMIC?</a>' +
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
      '<div><h4>Bazaaria</h4><p class="small">A demo marketplace where many sellers sell to many buyers in one big online shop.</p></div>' +
      '<div><h4>Shop</h4><p class="small"><a href="shop.html">All products</a><br><a href="cart.html">Cart</a><br><a href="wishlist.html">Wishlist</a></p></div>' +
      '<div><h4>Company</h4><p class="small"><a href="about.html">About</a><br><a href="services.html">Services</a><br><a href="contact.html">Contact</a></p></div>' +
      '<div><h4>SaaS</h4><p class="small"><a href="pricing.html">Pricing</a><br><a href="signup.html">Sign up</a><br><a href="login.html">Login</a><br><a href="app.html">Dashboard</a></p></div>' +
    '</div>' +
    '<p class="footer-note">Demo project for CodeAIBC. All data is sample data stored in this browser only. No real passwords or card details are collected.</p>' +
  '</div>';
}
function renderDynamicBanner(){
  const el = document.getElementById('dynamic-banner');
  if(!el) return;
  el.innerHTML = '<div class="demo-banner"><strong>Do you want to make this DYNAMIC?</strong>' +
    '<span class="small">Right now the data lives only in this browser.</span>' +
    '<a class="btn btn-primary" href="dynamic.html">See how to upgrade</a></div>';
}
document.addEventListener('DOMContentLoaded', () => {
  renderHeader(); renderFooter(); renderDynamicBanner();
  if(!document.querySelector('.toast-wrap')){
    const w = document.createElement('div'); w.className = 'toast-wrap';
    document.body.appendChild(w);
  }
});