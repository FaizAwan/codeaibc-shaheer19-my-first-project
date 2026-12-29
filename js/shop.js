/* Shop + home featured products: grid, search, category filter/chips, sort, add to cart. */
document.addEventListener('DOMContentLoaded', () => {
  const grid = document.getElementById('product-grid');
  if (!grid || typeof DB === 'undefined') return;

  const qInput = document.getElementById('q');
  const catSel = document.getElementById('cat-filter');
  const sortSel = document.getElementById('sort-filter');
  const chipsWrap = document.getElementById('cat-chips');
  const countEl = document.getElementById('result-count');
  const featuredMode = !qInput && !catSel; /* home page: no search/filter controls */
  /* Only categories that actually have active products (no empty chips). */
  const cats = DB.all('categories').filter(c => DB.all('products')
    .some(p => p.status === 'active' && String(p.category) === String(c.id)));
  const params = new URLSearchParams(location.search);

  if (catSel) {
    catSel.innerHTML = '<option value="">All categories</option>' +
      cats.map(c => '<option value="' + c.id + '">' + esc(c.name) + '</option>').join('');
    if (params.get('cat')) catSel.value = params.get('cat');
  }
  if (chipsWrap) {
    const chip = (value, label) => '<button type="button" class="chip" data-cat="' + value +
      '" aria-pressed="' + String((catSel ? catSel.value : '') === String(value)) + '">' + esc(label) + '</button>';
    chipsWrap.innerHTML = chip('', 'All') + cats.map(c => chip(c.id, c.name)).join('');
    chipsWrap.querySelectorAll('[data-cat]').forEach(b => b.addEventListener('click', () => {
      if (catSel) catSel.value = b.dataset.cat;
      render();
    }));
  }

  const homeChips = document.getElementById('home-cat-chips');
  if (homeChips) {
    homeChips.innerHTML = '<a class="chip" href="shop.html">All products</a>' +
      cats.map(c => '<a class="chip" href="shop.html?cat=' + c.id + '">' + esc(c.name) + '</a>').join('');
  }

  const sameId = (a, b) => String(a) === String(b);
  const variantsOf = p => DB.all('variants').filter(v => sameId(v.product, p.id));
  const stockOf = variantId => DB.all('inventory')
    .filter(i => sameId(i.variant, variantId))
    .reduce((s, i) => s + Number(i.stock || 0), 0);
  const minPrice = p => {
    const vs = variantsOf(p);
    return vs.length ? Math.min.apply(null, vs.map(v => Number(v.price))) : Number(p.price || 0);
  };
  function ratingOf(p) {
    const reviews = DB.all('reviews').filter(r =>
      sameId(r.product, p.id) && r.status === 'approved' && r.type === 'review' && Number(r.rating) > 0);
    if (reviews.length) {
      const avg = reviews.reduce((s, r) => s + Number(r.rating), 0) / reviews.length;
      return { value: avg.toFixed(1), label: reviews.length + ' review' + (reviews.length === 1 ? '' : 's') };
    }
    const shop = DB.get('shops', p.shop);
    if (shop && shop.rating) return { value: Number(shop.rating).toFixed(1), label: 'shop rating' };
    return null;
  }
  /* Discount: oldPrice is the pre-sale price; price/variant price is what buyers pay. */
  const discountPct = (selling, old) => (old > selling && selling > 0)
    ? Math.round((1 - selling / old) * 100) : 0;
  const oldFor = (p, selling) => (p.oldPrice && p.price)
    ? Math.round(selling * Number(p.oldPrice) / Number(p.price) / 10) * 10 : 0;
  function priceHtml(p, selling) {
    const old = oldFor(p, selling);
    const pct = discountPct(selling, old);
    return '<span class="price-now">' + DB.fmt(selling) + '</span>' +
      (pct ? ' <s class="old-price">' + DB.fmt(old) + '</s>' +
        ' <span class="discount-badge">-' + pct + '%</span>' : '');
  }
  function thumb(p, cat) {
    const initials = p.name.split(' ').slice(0, 2).map(w => w[0]).join('').toUpperCase();
    const tone = 'tone-' + ((Number(p.category) || 1) % 6 + 1);
    const img = p.image
      ? '<img src="' + esc(p.image) + '" alt="' + esc(p.name) + '" loading="lazy" onerror="this.remove()">'
      : '';
    const pct = discountPct(Number(p.price), Number(p.oldPrice));
    const badge = pct ? '<span class="discount-badge thumb-badge">-' + pct + '% OFF</span>' : '';
    return '<div class="product-thumb ' + tone + '">' + img + badge +
      '<span class="thumb-initials" aria-hidden="true">' + esc(initials) + '</span>' +
      '<span class="thumb-cat" aria-hidden="true">' + esc(cat ? cat.name : 'BAZAAR ONE') + '</span></div>';
  }
  function card(p) {
    const variants = variantsOf(p);
    const first = variants[0] || null;
    const shop = DB.get('shops', p.shop);
    const cat = DB.get('categories', p.category);
    const rating = ratingOf(p);
    const totalStock = variants.reduce((s, v) => s + stockOf(v.id), 0);
    const stockBadge = !variants.length || totalStock < 1
      ? '<span class="badge error">Out of stock</span>'
      : totalStock <= 5
        ? '<span class="badge warning">Low stock</span>'
        : '<span class="badge success">In stock</span>';
    const variantSelect = variants.length > 1
      ? '<label class="small muted" for="variant-' + p.id + '">Variant</label>' +
        '<select class="input variant-select" id="variant-' + p.id + '" data-variant-for="' + p.id + '">' +
        variants.map(v => '<option value="' + v.id + '" data-price="' + v.price + '">' +
          esc(v.name) + ' — ' + DB.fmt(v.price) + '</option>').join('') + '</select>'
      : variants.length === 1
        ? '<div class="small muted">Variant: ' + esc(first.name) + '</div>'
        : '<div class="small muted">No variants available</div>';
    return '<article class="card product-card">' + thumb(p, cat) +
      '<div class="product-meta"><span class="small muted">' + esc(cat ? cat.name : '') + '</span>' + stockBadge + '</div>' +
      '<h3 class="product-name">' + esc(p.name) + '</h3>' +
      (p.description ? '<p class="small muted product-desc">' + esc(p.description) + '</p>' : '') +
      '<div class="small muted">' + esc(shop ? shop.name : '') + (shop && shop.city ? ' · ' + esc(shop.city) : '') + '</div>' +
      (rating ? '<div class="rating" aria-label="Rated ' + rating.value + ' out of 5, ' + rating.label + '">' +
        '<span aria-hidden="true">★</span> ' + rating.value + ' <span class="muted">(' + rating.label + ')</span></div>' : '') +
      variantSelect +
      '<div class="product-foot"><div class="price price-row" data-price-for="' + p.id +
        '" data-base-price="' + p.price + '" data-old-price="' + (p.oldPrice || '') + '">' +
        priceHtml(p, first ? first.price : p.price) + '</div>' +
      '<div class="small muted">' + variants.length + ' variant' + (variants.length === 1 ? '' : 's') + ' · Demo data</div></div>' +
      '<div class="product-actions">' +
      '<button class="btn btn-primary" data-add="' + (first ? first.id : '') + '"' +
        (first && totalStock > 0 ? '' : ' disabled') + '>Add to cart</button>' +
      '<button class="btn" data-wish="' + p.id + '" aria-label="Save ' + esc(p.name) + ' to wishlist">♡ Save</button>' +
      '</div></article>';
  }
  function render() {
    const q = qInput ? qInput.value.trim().toLowerCase() : '';
    const cat = catSel ? catSel.value : '';
    let products = DB.all('products').filter(p => p.status === 'active')
      .filter(p => !cat || sameId(p.category, cat))
      .filter(p => !q || p.name.toLowerCase().includes(q) ||
        String(p.description || '').toLowerCase().includes(q));
    const sort = sortSel ? sortSel.value : '';
    if (sort === 'price-asc') products.sort((a, b) => minPrice(a) - minPrice(b));
    else if (sort === 'price-desc') products.sort((a, b) => minPrice(b) - minPrice(a));
    else if (sort === 'name') products.sort((a, b) => a.name.localeCompare(b.name));
    if (featuredMode) {
      /* Featured mix across all 12 categories: best discount from each
         category first, then fill round-robin. Max 12 (one per category). */
      const byCat = {};
      products.forEach(p => { (byCat[p.category] = byCat[p.category] || []).push(p); });
      Object.values(byCat).forEach(list => list.sort((a, b) =>
        (1 - b.price / (b.oldPrice || b.price)) - (1 - a.price / (a.oldPrice || a.price))));
      const picked = [];
      for (let round = 0; picked.length < 12; round++) {
        let added = false;
        for (const list of Object.values(byCat)) {
          if (picked.length >= 12) break;
          if (list[round]) { picked.push(list[round]); added = true; }
        }
        if (!added) break;
      }
      products = picked;
    }
    if (countEl) countEl.textContent = products.length + ' product' + (products.length === 1 ? '' : 's') + ' · demo data';
    if (chipsWrap) chipsWrap.querySelectorAll('[data-cat]').forEach(b => {
      const active = String(b.dataset.cat) === String(cat);
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    if (!products.length) {
      grid.innerHTML = '<div class="empty"><p>No products match your search.</p>' +
        '<p class="small">Try another keyword or category.</p></div>';
      return;
    }
    grid.innerHTML = products.map(card).join('');
    grid.querySelectorAll('[data-variant-for]').forEach(sel => sel.addEventListener('change', () => {
      const opt = sel.options[sel.selectedIndex];
      const priceEl = grid.querySelector('[data-price-for="' + sel.dataset.variantFor + '"]');
      if (priceEl && opt) {
        const selling = Number(opt.dataset.price);
        const base = Number(priceEl.dataset.basePrice), oldBase = Number(priceEl.dataset.oldPrice);
        const old = (oldBase && base) ? Math.round(selling * oldBase / base / 10) * 10 : 0;
        const pct = discountPct(selling, old);
        priceEl.innerHTML = '<span class="price-now">' + DB.fmt(selling) + '</span>' +
          (pct ? ' <s class="old-price">' + DB.fmt(old) + '</s>' +
            ' <span class="discount-badge">-' + pct + '%</span>' : '');
      }
      const cardEl = sel.closest('.product-card');
      const addBtn = cardEl ? cardEl.querySelector('[data-add]') : null;
      if (addBtn) {
        addBtn.dataset.add = sel.value;
        addBtn.disabled = stockOf(sel.value) < 1;
      }
    }));
    grid.querySelectorAll('[data-add]').forEach(b => b.addEventListener('click', () => {
      const vid = Number(b.dataset.add);
      const variant = DB.get('variants', vid);
      if (!variant) { toast('This product has no variant to add.', 'error'); return; }
      if (stockOf(vid) < 1) { toast('Out of stock.', 'error'); return; }
      const existing = DB.all('carts').find(c => sameId(c.variant, vid));
      if (existing) DB.update('carts', existing.id, { qty: existing.qty + 1 });
      else DB.create('carts', { buyer: 1, product: Number(variant.product), variant: vid, qty: 1 });
      const cc = document.getElementById('cart-count');
      if (cc) cc.textContent = cartCount();
      toast('Added to cart.', 'success');
    }));
    grid.querySelectorAll('[data-wish]').forEach(b => b.addEventListener('click', () => {
      const pid = Number(b.dataset.wish);
      if (DB.all('wishlist').some(w => sameId(w.product, pid))) {
        toast('Already in your wishlist.', 'success');
        return;
      }
      DB.create('wishlist', { buyer: 1, product: pid, added: new Date().toISOString().slice(0, 10) });
      toast('Saved to wishlist.', 'success');
    }));
  }
  if (qInput) qInput.addEventListener('input', render);
  if (catSel) catSel.addEventListener('change', render);
  if (sortSel) sortSel.addEventListener('change', render);
  render();
});
