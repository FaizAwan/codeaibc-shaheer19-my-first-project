/* Cart, wishlist and checkout pages. Checkout creates order, shipment, tracking, commission, stock movement. */
document.addEventListener('DOMContentLoaded', () => {
  const cartBody = document.getElementById('cart-body');
  if (cartBody) {
    const render = () => {
      const items = DB.all('carts');
      if (!items.length) {
        cartBody.innerHTML = '<div class="empty"><p>Your cart is empty.</p><a class="btn btn-primary" href="shop.html">Browse products</a></div>';
        return;
      }
      let total = 0;
      cartBody.innerHTML = '<div class="table-wrap"><table><thead><tr><th>Product</th><th>Variant</th><th>Qty</th><th>Price</th><th>Line</th><th>Actions</th></tr></thead><tbody>' +
        items.map(it => {
          const v = DB.get('variants', it.variant);
          const p = DB.get('products', it.product);
          total += v.price * it.qty;
          return '<tr><td>' + esc(p ? p.name : '—') + '</td><td>' + esc(v ? v.sku : '—') + '</td>' +
            '<td><input class="input" type="number" min="1" value="' + it.qty + '" style="width:80px" data-qty="' + it.id + '" aria-label="Quantity"></td>' +
            '<td>' + DB.fmt(v.price) + '</td><td>' + DB.fmt(v.price * it.qty) + '</td>' +
            '<td><button class="btn btn-sm btn-ghost" data-rm="' + it.id + '">Remove</button></td></tr>';
        }).join('') + '</tbody></table></div>' +
        '<p class="small muted">Stock is checked at checkout. Demo data.</p>';
      cartBody.querySelectorAll('[data-qty]').forEach(inp => inp.addEventListener('change', () => {
        const qty = Math.max(1, Number(inp.value) || 1);
        DB.update('carts', Number(inp.dataset.qty), { qty });
        location.reload();
      }));
      cartBody.querySelectorAll('[data-rm]').forEach(b => b.addEventListener('click', () => {
        if (!confirm('Remove this item from the cart?')) return;
        DB.remove('carts', Number(b.dataset.rm));
        location.reload();
      }));
      const cc = document.getElementById('checkout-total');
      if (cc) cc.textContent = DB.fmt(total);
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
        toast('Order ' + r.order.order_no + ' placed. Stock and seller money updated.', 'success');
        setTimeout(() => { location.href = 'app.html#/orders'; }, 1000);
      });
    }
  }
  const wishBody = document.getElementById('wish-body');
  if (wishBody) {
    const items = DB.all('wishlist');
    if (!items.length) {
      wishBody.innerHTML = '<div class="empty"><p>Your wishlist is empty.</p><a class="btn btn-primary" href="shop.html">Browse products</a></div>';
    } else {
      wishBody.innerHTML = '<div class="table-wrap"><table><thead><tr><th>Product</th><th>Price</th><th>Added</th><th>Actions</th></tr></thead><tbody>' +
        items.map(w => {
          const p = DB.get('products', w.product);
          return '<tr><td>' + esc(p ? p.name : '—') + '</td><td>' + DB.fmt(p ? p.price : 0) + '</td><td>' + esc(w.added) + '</td>' +
            '<td><button class="btn btn-sm btn-ghost" data-rm="' + w.id + '">Remove</button></td></tr>';
        }).join('') + '</tbody></table></div>';
      wishBody.querySelectorAll('[data-rm]').forEach(b => b.addEventListener('click', () => {
        if (!confirm('Remove this product from the wishlist?')) return;
        DB.remove('wishlist', Number(b.dataset.rm));
        location.reload();
      }));
    }
  }
});