/* Shop page: product grid, search, category filter, add to cart. */
document.addEventListener('DOMContentLoaded', () => {
  const grid = document.getElementById('product-grid');
  if (!grid) return;
  const cats = DB.all('categories');
  const catSel = document.getElementById('cat-filter');
  catSel.innerHTML = '<option value="">All categories</option>' +
    cats.map(c => '<option value="' + c.id + '">' + esc(c.name) + '</option>').join('');
  const thumb = (p) => {
    const initials = p.name.split(' ').slice(0,2).map(w => w[0]).join('');
    return '<div class="product-thumb" style="background:var(--primary)">' + esc(initials) + '</div>';
  };
  function render(){
    const q = document.getElementById('q').value.trim().toLowerCase();
    const cat = catSel.value;
    const products = DB.all('products').filter(p => p.status === 'active')
      .filter(p => !cat || String(p.category) === cat)
      .filter(p => !q || p.name.toLowerCase().includes(q));
    if (!products.length) {
      grid.innerHTML = '<div class="empty"><p>No products match your search.</p></div>';
      return;
    }
    grid.innerHTML = products.map(p => {
      const variants = DB.all('variants').filter(v => v.product === p.id);
      const first = variants[0] || { price: p.price };
      return '<div class="card product-card">' + thumb(p) +
        '<div class="product-name">' + esc(p.name) + '</div>' +
        '<div class="price">' + DB.fmt(first.price) + '</div>' +
        '<div class="small muted">' + esc((DB.get('shops', p.shop) || {}).name || '') + ' · Demo data</div>' +
        '<div class="small muted">' + variants.length + ' variant' + (variants.length===1?'':'s') + '</div>' +
        '<button class="btn btn-primary" data-add="' + first.id + '"' + (first.id ? '' : ' disabled') + '>Add to cart</button>' +
        '<button class="btn" data-wish="' + p.id + '">Save to wishlist</button></div>';
    }).join('');
    grid.querySelectorAll('[data-add]').forEach(b => b.addEventListener('click', () => {
      const vid = Number(b.dataset.add);
      const variant = DB.get('variants', vid);
      const inv = DB.all('inventory').find(i => i.variant === vid);
      if (inv && inv.stock < 1) { toast('Out of stock.', 'error'); return; }
      const existing = DB.all('carts').find(c => c.variant === vid);
      if (existing) DB.update('carts', existing.id, { qty: existing.qty + 1 });
      else DB.create('carts', { buyer: 1, product: variant.product, variant: vid, qty: 1 });
      const cc = document.getElementById('cart-count');
      if (cc) cc.textContent = cartCount();
      toast('Added to cart.', 'success');
    }));
    grid.querySelectorAll('[data-wish]').forEach(b => b.addEventListener('click', () => {
      DB.create('wishlist', { buyer: 1, product: Number(b.dataset.wish), added: new Date().toISOString().slice(0,10) });
      toast('Saved to wishlist.', 'success');
    }));
  }
  document.getElementById('q').addEventListener('input', render);
  catSel.addEventListener('change', render);
  render();
});