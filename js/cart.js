/* Cart, wishlist and checkout pages. Checkout creates order, shipment, tracking, commission, stock movement. */
document.addEventListener('DOMContentLoaded', () => {
  const sameId = (a, b) => String(a) === String(b);
  function syncBadge() {
    const cc = document.getElementById('cart-count');
    if (cc && typeof cartCount === 'function') cc.textContent = cartCount();
  }
  const cartBody = document.getElementById('cart-body');
  if (cartBody) {
    const render = () => {
      const items = DB.all('carts');
      const totalEl = document.getElementById('checkout-total');
      if (!items.length) {
        cartBody.innerHTML = '<div class="empty"><p>Your cart is empty.</p><a class="btn btn-primary" href="shop.html">Browse products</a></div>';
        if (totalEl) totalEl.value = DB.fmt(0);
        syncBadge();
        return;
      }
      let total = 0;
      cartBody.innerHTML = '<div class="table-wrap"><table><thead><tr><th>Product</th><th>Variant</th><th>Qty</th><th>Price</th><th>Line</th><th>Actions</th></tr></thead><tbody>' +
        items.map(it => {
          const v = DB.get('variants', it.variant);
          const p = DB.get('products', it.product);
          const price = v ? Number(v.price) : 0;
          total += price * it.qty;
          return '<tr><td>' + esc(p ? p.name : '—') + '</td><td>' + esc(v ? v.name + ' (' + v.sku + ')' : '—') + '</td>' +
            '<td><input class="input" type="number" min="1" value="' + it.qty + '" style="width:80px" data-qty="' + it.id + '" aria-label="Quantity for ' + esc(p ? p.name : 'item') + '"></td>' +
            '<td>' + DB.fmt(price) + '</td><td>' + DB.fmt(price * it.qty) + '</td>' +
            '<td><button class="btn btn-sm btn-ghost" data-rm="' + it.id + '">Remove</button></td></tr>';
        }).join('') + '</tbody></table></div>' +
        '<p class="small muted">Stock is checked at checkout. Demo data.</p>' +
        '<p class="cart-total">Subtotal: <strong>' + DB.fmt(total) + '</strong> <span class="small muted">(before coupon)</span></p>';
      cartBody.querySelectorAll('[data-qty]').forEach(inp => inp.addEventListener('change', () => {
        const qty = Math.max(1, Number(inp.value) || 1);
        DB.update('carts', Number(inp.dataset.qty), { qty });
        render();
      }));
      cartBody.querySelectorAll('[data-rm]').forEach(b => b.addEventListener('click', () => {
        DB.remove('carts', Number(b.dataset.rm));
        toast('Removed from cart.', 'success');
        render();
      }));
      if (totalEl) totalEl.value = DB.fmt(total);
      syncBadge();
    };
    render();
    const checkoutForm = document.getElementById('checkout-form');
    if (checkoutForm) {
      checkoutForm.addEventListener('submit', e => {
        e.preventDefault();
        const items = DB.all('carts');
        if (!items.length) { toast('Your cart is empty.', 'error'); return; }
        const buyer = DB.get('buyers', 1);
        const addr = document.getElementById('co-address').value;
        const coupon = document.getElementById('co-coupon').value.trim();
        const r = DB.placeOrder(buyer.id, Number(addr), items.map(i => ({ variant: i.variant, qty: i.qty })), coupon);
        if (!r.ok) { toast(r.error, 'error'); return; }
        DB.all('carts').forEach(c => DB.remove('carts', c.id));
        render();
        toast('Order ' + r.order.order_no + ' placed. Stock and seller money updated.', 'success');
        setTimeout(() => { location.href = sessionStorage.getItem('mp_user') ? 'app.html#/orders' : 'shop.html'; }, 1400);
      });
    }
  }
  const wishBody = document.getElementById('wish-body');
  if (wishBody) {
    const renderWish = () => {
      const items = DB.all('wishlist');
      if (!items.length) {
        wishBody.innerHTML = '<div class="empty"><p>Your wishlist is empty.</p><a class="btn btn-primary" href="shop.html">Browse products</a></div>';
        return;
      }
      wishBody.innerHTML = '<div class="table-wrap"><table><thead><tr><th>Product</th><th>Price from</th><th>Added</th><th>Actions</th></tr></thead><tbody>' +
        items.map(w => {
          const p = DB.get('products', w.product);
          const vs = DB.all('variants').filter(v => sameId(v.product, w.product));
          const price = vs.length ? Math.min.apply(null, vs.map(v => Number(v.price))) : (p ? p.price : 0);
          return '<tr><td>' + esc(p ? p.name : '—') + '</td><td>' + DB.fmt(price) + '</td><td>' + esc(w.added) + '</td>' +
            '<td><button class="btn btn-sm" data-move="' + w.id + '">Move to cart</button> ' +
            '<button class="btn btn-sm btn-ghost" data-rm="' + w.id + '">Remove</button></td></tr>';
        }).join('') + '</tbody></table></div>';
      wishBody.querySelectorAll('[data-rm]').forEach(b => b.addEventListener('click', () => {
        DB.remove('wishlist', Number(b.dataset.rm));
        toast('Removed from wishlist.', 'success');
        renderWish();
      }));
      wishBody.querySelectorAll('[data-move]').forEach(b => b.addEventListener('click', () => {
        const w = DB.get('wishlist', Number(b.dataset.move));
        if (!w) return;
        const variant = DB.all('variants').find(v => sameId(v.product, w.product));
        if (!variant) { toast('This product has no variant to add.', 'error'); return; }
        const existing = DB.all('carts').find(c => sameId(c.variant, variant.id));
        if (existing) DB.update('carts', existing.id, { qty: existing.qty + 1 });
        else DB.create('carts', { buyer: 1, product: Number(variant.product), variant: variant.id, qty: 1 });
        DB.remove('wishlist', w.id);
        syncBadge();
        toast('Moved to cart.', 'success');
        renderWish();
      }));
    };
    renderWish();
  }
});