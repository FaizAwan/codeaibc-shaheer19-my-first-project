/* Data layer: single place to swap localStorage for a real API later. */
const DB = (() => {
  const KEY = 'mp_db_v8';
  const PROTECTED = ['orders','returns','refunds','commissions','payouts','auditlog','subscriptions','subpayments'];
  const READONLY = ['auditlog'];
  let db = null;

  function load() {
    try { db = JSON.parse(localStorage.getItem(KEY)); } catch(e){ db = null; }
    if (!db || !db.seq) { db = seed(); save(); }
  }
  function save() { localStorage.setItem(KEY, JSON.stringify(db)); }
  function now() { return new Date().toISOString().slice(0,16).replace('T',' '); }
  function fmt(n) { return 'Rs ' + Number(n||0).toLocaleString('en-PK'); }

  /* --- audit trail (auto, read only) --- */
  function audit(action, mod, detail) {
    db.auditlog.push({
      id: nextId('auditlog'), time: now(), user: (sessionStorage.getItem('mp_user')||'demo admin'),
      action: action, module: mod, detail: detail
    });
  }

  /* --- generic CRUD --- */
  function list(mod, opts = {}) {
    let rows = (db[mod]||[]).slice();
    const modCfg = modById(mod);
    if (opts.q) {
      const q = opts.q.toLowerCase();
      rows = rows.filter(r => modCfg.fields.some(f => String(r[f.name]||'').toLowerCase().includes(q)));
    }
    if (opts.filters) {
      for (const [k,v] of Object.entries(opts.filters)) {
        if (v) rows = rows.filter(r => String(r[k])===String(v));
      }
    }
    const sort = opts.sort || 'id', dir = opts.dir || 'desc';
    rows.sort((a,b) => {
      let x=a[sort], y=b[sort];
      if (typeof x === 'number' || typeof y === 'number') return (Number(x)-Number(y)) * (dir==='asc'?1:-1);
      return String(x||'').localeCompare(String(y||'')) * (dir==='asc'?1:-1);
    });
    const perPage = opts.perPage || 8;
    const total = rows.length;
    const pages = Math.max(1, Math.ceil(total/perPage));
    const page = Math.min(Math.max(1, opts.page||1), pages);
    return { rows: rows.slice((page-1)*perPage, page*perPage), total, page, pages, perPage };
  }
  function get(mod, id) { return (db[mod]||[]).find(r => String(r.id)===String(id)) || null; }
  function all(mod) { return (db[mod]||[]).slice(); }
  function nextId(mod) { db.seq[mod] = (db.seq[mod]||0)+1; return db.seq[mod]; }
  function create(mod, obj) {
    const row = Object.assign({}, obj, { id: nextId(mod), created_at: now(), updated_at: now() });
    (db[mod] = db[mod] || []).push(row);
    audit('create', mod, 'record ' + row.id);
    save();
    return row;
  }
  function update(mod, id, patch) {
    const row = get(mod, id);
    if (!row) return null;
    Object.assign(row, patch, { updated_at: now() });
    audit('update', mod, 'record ' + id);
    save();
    return row;
  }
  function remove(mod, id) {
    if (READONLY.includes(mod)) return { ok:false, error:'Audit log is read-only.' };
    if (PROTECTED.includes(mod)) return { ok:false, error:'This module uses Cancel / Reverse instead of delete.' };
    db[mod] = (db[mod]||[]).filter(r => String(r.id)!==String(id));
    audit('delete', mod, 'record ' + id);
    save();
    return { ok:true };
  }
  function cancel(mod, id, reason) {
    const row = get(mod, id);
    if (!row) return { ok:false, error:'Not found.' };
    if (mod === 'orders') {
      row.status = 'cancelled';
      if (row.commission_id) { const c = get('commissions', row.commission_id); if (c) c.status = 'cancelled'; }
      restoreStock(row);
    } else {
      row.status = 'cancelled';
    }
    row.reason = reason;
    audit('cancel', mod, 'record ' + id + ' reason: ' + reason);
    save();
    return { ok:true };
  }
  function reverse(mod, id, reason) {
    const row = get(mod, id);
    if (!row) return { ok:false, error:'Not found.' };
    if (mod === 'payouts') {
      row.status = 'reversed';
      if (row.commission_ids) row.commission_ids.forEach(cid => { const c = get('commissions', cid); if (c) c.status='payable'; });
    } else {
      row.status = 'reversed';
    }
    row.reason = reason;
    audit('reverse', mod, 'record ' + id + ' reason: ' + reason);
    save();
    return { ok:true };
  }

  /* --- stock helpers --- */
  function findInventory(variantId) {
    return db.inventory.find(iv => String(iv.variant) === String(variantId));
  }
  function restoreStock(order) {
    (order.items||[]).forEach(it => {
      const inv = findInventory(it.variant);
      if (inv) inv.stock += it.qty;
    });
  }
  function deductStock(order) {
    (order.items||[]).forEach(it => {
      const inv = findInventory(it.variant);
      if (inv) inv.stock -= it.qty;
    });
  }

  /* --- business logic: checkout keeps stock and seller money correct --- */
  function placeOrder(buyerId, address, items, couponCode) {
    const rate = Number(getSetting('commission_rate') || 10);
    let total = 0;
    const norm = [];
    for (const it of items) {
      const v = get('variants', it.variant);
      if (!v) return { ok:false, error:'Variant not found.' };
      const inv = findInventory(v.id);
      if (inv && inv.stock < it.qty) return { ok:false, error:'Not enough stock for ' + v.sku + '.' };
      norm.push({ variant: v.id, product: Number(v.product), name: v.name, qty: it.qty, price: v.price });
      total += v.price * it.qty;
    }
    let discount = 0;
    if (couponCode) {
      const c = db.coupons.find(x => x.code.toLowerCase() === couponCode.toLowerCase() && x.active);
      if (c) discount = Math.min(Math.round(total * c.percent / 100), c.max_discount);
    }
    total -= discount;
    const order = create('orders', {
      order_no: 'ORD-' + String(db.seq.orders).padStart(5,'0'),
      buyer: Number(buyerId), address: address, date: now(), status: 'paid',
      total: total, discount: discount, items: norm, note: ''
    });
    const sellerIds = [...new Set(norm.map(n => {
      const p = get('products', n.product); return p ? p.seller : null;
    }).filter(Boolean))];
    sellerIds.forEach(sid => {
      const sellerTotal = norm.reduce((s,n) => {
        const p = get('products', n.product); return (p && p.seller === sid) ? s + n.price*n.qty : s;
      }, 0);
      create('commissions', {
        order: order.id, seller: sid, rate: rate, amount: Math.round(sellerTotal*rate/100),
        status: 'payable'
      });
    });
    const commission = get('commissions', null) || null;
    order.commission_id = (db.commissions[db.commissions.length-1]||{}).id || null;
    deductStock(order);
    create('shipments', { order: order.id, carrier: 'TCS', tracking: 'TRK-' + order.id, status: 'pending' });
    create('tracking', { shipment: (db.shipments[db.shipments.length-1]||{}).id, event: 'Order placed', time: now(), status: 'pending' });
    create('notifications', { user: 'buyer', title: 'Order ' + order.order_no + ' placed', body: fmt(total), read: false });
    save();
    return { ok:true, order };
  }
  function getSetting(key) {
    const s = db.settings.find(x => x.key === key);
    return s ? s.value : null;
  }

  /* --- ref options for selects --- */
  function refOptions(field) {
    const rows = all(field.ref);
    const labelField = field.refLabel || 'name';
    return rows.map(r => ({ value: r.id, label: String(r[labelField] || r.id) }));
  }

  /* --- data export / import --- */
  function exportAll() { return JSON.stringify(db, null, 2); }
  function importAll(text) {
    try {
      const obj = JSON.parse(text);
      if (!obj || !obj.seq || !obj.products) return { ok:false, error:'Not a valid marketplace data file.' };
      db = obj; save(); return { ok:true };
    } catch(e) { return { ok:false, error:'Could not read JSON.' }; }
  }
  function reset() { db = seed(); save(); }

  /* --- seed demo data --- */
  function seed() {
    const d = { seq: {} };
    let n = 0;
    function id(mod) { d.seq[mod] = (d.seq[mod]||0)+1; return d.seq[mod]; }
    function push(mod, row) { (d[mod] = d[mod]||[]).push(Object.assign({id:id(mod)}, row)); }
    push('users',{name:'Demo Admin',email:'admin@demo.pk',role:'admin',active:true});
    push('users',{name:'Sara Seller',email:'sara@demo.pk',role:'seller',active:true});
    push('users',{name:'Bilal Buyer',email:'bilal@demo.pk',role:'buyer',active:true});
    push('users',{name:'Dana Delivery',email:'dana@demo.pk',role:'delivery',active:true});
    push('users',{name:'Super Admin',email:'super@demo.pk',role:'superadmin',active:true});
    push('sellers',{name:'Sara Seller',email:'sara@demo.pk',phone:'0300-1112223',status:'active',joined:'2025-01-12'});
    push('sellers',{name:'Ahmed Traders',email:'ahmed@demo.pk',phone:'0301-4445556',status:'active',joined:'2025-02-05'});
    push('sellers',{name:'Hina Collection',email:'hina@demo.pk',phone:'0302-7778889',status:'pending',joined:'2025-03-01'});
    push('sellers',{name:'Kashif Tech',email:'kashif@demo.pk',phone:'0303-1234567',status:'suspended',joined:'2025-03-20'});
    push('sellers',{name:'MobileHub PK',email:'mobilehub@demo.pk',phone:'0304-1112223',status:'active',joined:'2025-03-22'});
    push('sellers',{name:'ElectroWorld',email:'electro@demo.pk',phone:'0305-2223334',status:'active',joined:'2025-03-25'});
    push('sellers',{name:'TechZone Computers',email:'techzone@demo.pk',phone:'0306-3334445',status:'active',joined:'2025-03-28'});
    push('sellers',{name:'MenStyle Store',email:'menstyle@demo.pk',phone:'0307-4445556',status:'active',joined:'2025-04-01'});
    push('sellers',{name:'WomenStyle Store',email:'womenstyle@demo.pk',phone:'0308-5556667',status:'active',joined:'2025-04-03'});
    push('sellers',{name:'BeautyGlow',email:'beautyglow@demo.pk',phone:'0309-6667778',status:'active',joined:'2025-04-05'});
    push('sellers',{name:'SportsArena',email:'sports@demo.pk',phone:'0310-7778889',status:'active',joined:'2025-04-07'});
    push('sellers',{name:'ToyLand PK',email:'toyland@demo.pk',phone:'0311-8889990',status:'active',joined:'2025-04-09'});
    push('sellers',{name:'GroceryMart',email:'grocery@demo.pk',phone:'0312-9990001',status:'active',joined:'2025-04-11'});
    push('sellers',{name:'AutoCare Store',email:'autocare@demo.pk',phone:'0313-0001112',status:'active',joined:'2025-04-13'});
    push('sellers',{name:'BabyNest',email:'babynest@demo.pk',phone:'0314-1112223',status:'active',joined:'2025-04-15'});
    push('verifications',{seller:1,doc:'CNIC',doc_number:'35201-XXXXXXX-1',status:'approved',notes:'Documents clear'});
    push('verifications',{seller:2,doc:'CNIC',doc_number:'35201-XXXXXXX-2',status:'approved',notes:'Documents clear'});
    push('verifications',{seller:3,doc:'CNIC',doc_number:'35201-XXXXXXX-3',status:'pending',notes:'Waiting for review'});
    push('verifications',{seller:4,doc:'Business license',doc_number:'BL-0099',status:'pending',notes:'Under review'});
    push('shops',{seller:1,name:'Sara Home Store',city:'Lahore',description:'Bakeware, kitchen appliances and cookware',rating:4.6});
    push('shops',{seller:2,name:'Ahmed Traders',city:'Karachi',description:'Home, dining and living essentials',rating:4.2});
    push('shops',{seller:3,name:'Hina Collection',city:'Islamabad',description:'Fashion, footwear and accessories',rating:4.8});
    push('shops',{seller:4,name:'Kashif Tech',city:'Multan',description:'Electronics, audio and mobile accessories',rating:4.0});
    push('shops',{seller:5,name:'MobileHub PK',city:'Karachi',description:'Smartphones and mobile accessories',rating:4.5});
    push('shops',{seller:6,name:'ElectroWorld',city:'Lahore',description:'TVs, appliances and electronics',rating:4.4});
    push('shops',{seller:7,name:'TechZone Computers',city:'Islamabad',description:'Laptops, PCs and computer accessories',rating:4.6});
    push('shops',{seller:8,name:'MenStyle Store',city:'Karachi',description:'Men fashion, shoes and accessories',rating:4.3});
    push('shops',{seller:9,name:'WomenStyle Store',city:'Lahore',description:'Women fashion, jewellery and bags',rating:4.7});
    push('shops',{seller:10,name:'BeautyGlow',city:'Karachi',description:'Beauty, skincare and personal care',rating:4.5});
    push('shops',{seller:11,name:'SportsArena',city:'Faisalabad',description:'Sports, fitness and outdoor gear',rating:4.2});
    push('shops',{seller:12,name:'ToyLand PK',city:'Lahore',description:'Toys, games and puzzles for kids',rating:4.6});
    push('shops',{seller:13,name:'GroceryMart',city:'Karachi',description:'Daily grocery and household essentials',rating:4.4});
    push('shops',{seller:14,name:'AutoCare Store',city:'Rawalpindi',description:'Car and bike accessories',rating:4.3});
    push('shops',{seller:15,name:'BabyNest',city:'Islamabad',description:'Baby care, clothing and gear',rating:4.8});
    /* 12 Daraz-style categories, 12 products each = 144. */
    push('categories',{name:'Mobile Phones',parent:''});
    push('categories',{name:'Electronics',parent:''});
    push('categories',{name:'Computers & Laptops',parent:''});
    push('categories',{name:'Fashion Men',parent:''});
    push('categories',{name:'Fashion Women',parent:''});
    push('categories',{name:'Home & Kitchen',parent:''});
    push('categories',{name:'Beauty & Health',parent:''});
    push('categories',{name:'Sports & Fitness',parent:''});
    push('categories',{name:'Toys & Games',parent:''});
    push('categories',{name:'Grocery',parent:''});
    push('categories',{name:'Automotive',parent:''});
    push('categories',{name:'Baby Products',parent:''});
    push('brands',{name:'Bakelover',country:'Pakistan'});
    push('brands',{name:'HomeNest',country:'Pakistan'});
    push('brands',{name:'Soundmax',country:'Pakistan'});
    push('brands',{name:'Techfirst',country:'Pakistan'});
    push('brands',{name:'UrbanStep',country:'Pakistan'});
    push('brands',{name:'Threadora',country:'Pakistan'});
    push('brands',{name:'Glow',country:'Pakistan'});
    push('brands',{name:'Infinix',country:'Pakistan'});
    push('brands',{name:'Tecno',country:'Pakistan'});
    push('brands',{name:'Xiaomi',country:'Pakistan'});
    push('brands',{name:'Samsung',country:'Pakistan'});
    push('brands',{name:'Apple',country:'Pakistan'});
    push('brands',{name:'Vivo',country:'Pakistan'});
    push('brands',{name:'Oppo',country:'Pakistan'});
    push('brands',{name:'Realme',country:'Pakistan'});
    push('brands',{name:'OnePlus',country:'Pakistan'});
    push('brands',{name:'Honor',country:'Pakistan'});
    push('brands',{name:'Redmi',country:'Pakistan'});
    push('brands',{name:'TCL',country:'Pakistan'});
    push('brands',{name:'Dawlance',country:'Pakistan'});
    push('brands',{name:'Haier',country:'Pakistan'});
    push('brands',{name:'Gree',country:'Pakistan'});
    push('brands',{name:'Super Asia',country:'Pakistan'});
    push('brands',{name:'Philips',country:'Pakistan'});
    push('brands',{name:'Panasonic',country:'Pakistan'});
    push('brands',{name:'Canon',country:'Pakistan'});
    push('brands',{name:'HP',country:'Pakistan'});
    push('brands',{name:'Dell',country:'Pakistan'});
    push('brands',{name:'ASUS ROG',country:'Pakistan'});
    push('brands',{name:'Skytech',country:'Pakistan'});
    push('brands',{name:'Amazon Basics',country:'Pakistan'});
    push('brands',{name:'Redragon',country:'Pakistan'});
    push('brands',{name:'Bloody',country:'Pakistan'});
    push('brands',{name:'Kingston',country:'Pakistan'});
    push('brands',{name:'Logitech',country:'Pakistan'});
    push('brands',{name:'TP-Link',country:'Pakistan'});
    push('brands',{name:'Arctic Hunter',country:'Pakistan'});
    push('brands',{name:'Anda Seat',country:'Pakistan'});
    push('brands',{name:'Junaid Jamshed',country:'Pakistan'});
    push('brands',{name:'Narkin\'s',country:'Pakistan'});
    push('brands',{name:'Peter England',country:'Pakistan'});
    push('brands',{name:'Outfitters',country:'Pakistan'});
    push('brands',{name:'Breakout',country:'Pakistan'});
    push('brands',{name:'Cambridge',country:'Pakistan'});
    push('brands',{name:'Charcoal',country:'Pakistan'});
    push('brands',{name:'Amir Adnan',country:'Pakistan'});
    push('brands',{name:'Fastrack',country:'Pakistan'});
    push('brands',{name:'Jafferjees',country:'Pakistan'});
    push('brands',{name:'Gul Ahmed',country:'Pakistan'});
    push('brands',{name:'Modest Wear',country:'Pakistan'});
    push('brands',{name:'Hijab Co',country:'Pakistan'});
    push('brands',{name:'Khaadi',country:'Pakistan'});
    push('brands',{name:'Stylo',country:'Pakistan'});
    push('brands',{name:'Borjan',country:'Pakistan'});
    push('brands',{name:'Zeen Accessories',country:'Pakistan'});
    push('brands',{name:'Damas Style',country:'Pakistan'});
    push('brands',{name:'Mehndi Bangles',country:'Pakistan'});
    push('brands',{name:'Curren',country:'Pakistan'});
    push('brands',{name:'Polaroid Style',country:'Pakistan'});
    push('brands',{name:'Sapphire',country:'Pakistan'});
    push('brands',{name:'Limelight',country:'Pakistan'});
    push('brands',{name:'Westpoint',country:'Pakistan'});
    push('brands',{name:'Anex',country:'Pakistan'});
    push('brands',{name:'Homage',country:'Pakistan'});
    push('brands',{name:'HomeTex',country:'Pakistan'});
    push('brands',{name:'Decor Home',country:'Pakistan'});
    push('brands',{name:'The Ordinary',country:'Pakistan'});
    push('brands',{name:'CeraVe',country:'Pakistan'});
    push('brands',{name:'La Roche-Posay',country:'Pakistan'});
    push('brands',{name:'Head & Shoulders',country:'Pakistan'});
    push('brands',{name:'Vatika',country:'Pakistan'});
    push('brands',{name:'Maybelline',country:'Pakistan'});
    push('brands',{name:'L\'Oreal Paris',country:'Pakistan'});
    push('brands',{name:'J. Fragrances',country:'Pakistan'});
    push('brands',{name:'Himalaya',country:'Pakistan'});
    push('brands',{name:'Oral-B',country:'Pakistan'});
    push('brands',{name:'Remington',country:'Pakistan'});
    push('brands',{name:'Centrum',country:'Pakistan'});
    push('brands',{name:'Dettol',country:'Pakistan'});
    push('brands',{name:'Real Techniques',country:'Pakistan'});
    push('brands',{name:'HexPro',country:'Pakistan'});
    push('brands',{name:'YogaFit',country:'Pakistan'});
    push('brands',{name:'CA Sports',country:'Pakistan'});
    push('brands',{name:'Adidas',country:'Pakistan'});
    push('brands',{name:'Yonex',country:'Pakistan'});
    push('brands',{name:'FitBand',country:'Pakistan'});
    push('brands',{name:'SpeedRope',country:'Pakistan'});
    push('brands',{name:'Nike',country:'Pakistan'});
    push('brands',{name:'NordicTrack',country:'Pakistan'});
    push('brands',{name:'FitBike',country:'Pakistan'});
    push('brands',{name:'BlenderBottle',country:'Pakistan'});
    push('brands',{name:'Garmin',country:'Pakistan'});
    push('brands',{name:'Coleman',country:'Pakistan'});
    push('brands',{name:'Bell',country:'Pakistan'});
    push('brands',{name:'SpeedX',country:'Pakistan'});
    push('brands',{name:'PlayMinds',country:'Pakistan'});
    push('brands',{name:'Dollina',country:'Pakistan'});
    push('brands',{name:'GameZone',country:'Pakistan'});
    push('brands',{name:'PuzzlePro',country:'Pakistan'});
    push('brands',{name:'RailFun',country:'Pakistan'});
    push('brands',{name:'SplashX',country:'Pakistan'});
    push('brands',{name:'SkyFly',country:'Pakistan'});
    push('brands',{name:'RoyalPlay',country:'Pakistan'});
    push('brands',{name:'AcePlay',country:'Pakistan'});
    push('brands',{name:'CuddleCo',country:'Pakistan'});
    push('brands',{name:'LittleChef',country:'Pakistan'});
    push('brands',{name:'SkyDrone',country:'Pakistan'});
    push('brands',{name:'DesiPlay',country:'Pakistan'});
    push('brands',{name:'Guard',country:'Pakistan'});
    push('brands',{name:'Dalda',country:'Pakistan'});
    push('brands',{name:'Pillsbury',country:'Pakistan'});
    push('brands',{name:'Al-Noor',country:'Pakistan'});
    push('brands',{name:'Tapal',country:'Pakistan'});
    push('brands',{name:'Nescafe',country:'Pakistan'});
    push('brands',{name:'Marhaba',country:'Pakistan'});
    push('brands',{name:'Al Madina',country:'Pakistan'});
    push('brands',{name:'NutHouse',country:'Pakistan'});
    push('brands',{name:'Peek Freans',country:'Pakistan'});
    push('brands',{name:'Knorr',country:'Pakistan'});
    push('brands',{name:'National',country:'Pakistan'});
    push('brands',{name:'Mitchell\'s',country:'Pakistan'});
    push('brands',{name:'Nido',country:'Pakistan'});
    push('brands',{name:'Shan',country:'Pakistan'});
    push('brands',{name:'Baseus',country:'Pakistan'});
    push('brands',{name:'Michelin',country:'Pakistan'});
    push('brands',{name:'Sparco',country:'Pakistan'});
    push('brands',{name:'MOMO',country:'Pakistan'});
    push('brands',{name:'Studds',country:'Pakistan'});
    push('brands',{name:'Pro-Biker',country:'Pakistan'});
    push('brands',{name:'Ambi Pur',country:'Pakistan'});
    push('brands',{name:'70mai',country:'Pakistan'});
    push('brands',{name:'Castrol',country:'Pakistan'});
    push('brands',{name:'AutoShield',country:'Pakistan'});
    push('brands',{name:'Licota',country:'Pakistan'});
    push('brands',{name:'Pampers',country:'Pakistan'});
    push('brands',{name:'Chicco',country:'Pakistan'});
    push('brands',{name:'Philips Avent',country:'Pakistan'});
    push('brands',{name:'Carter\'s',country:'Pakistan'});
    push('brands',{name:'Johnson\'s',country:'Pakistan'});
    push('brands',{name:'Wipes Essentials',country:'Pakistan'});
    push('brands',{name:'Ergobaby',country:'Pakistan'});
    push('brands',{name:'Fisher-Price',country:'Pakistan'});
    push('brands',{name:'Nuby',country:'Pakistan'});
    push('brands',{name:'Mothercare',country:'Pakistan'});
    push('brands',{name:'Munchkin',country:'Pakistan'});
    push('brands',{name:'Bright Starts',country:'Pakistan'});
    push('brands',{name:'Medela',country:'Pakistan'});
    /* Compact catalogue: [category, shop, seller, brand, name, price, oldPrice, description, image, variant] */
    const PRODUCTS = [
      [6,1,1,1,'Nonstick Baking Tray',1450,2900,'36cm carbon-steel tray with nonstick coating for even browning','https://static.sinsay.com/media/catalog/product/4/7/471HG-90X-052-1-1199372.jpg','36cm'],
      [6,1,1,1,'Silicone Cupcake Mould',890,1490,'Food-grade silicone, 12 cups, oven safe with flexible release','https://shop.fatdaddios.com/cdn/shop/files/SMF-023_01_fatdaddios.jpg?v=1701294582&width=1680','12 cups'],
      [6,2,2,2,'Stainless Kettle 2L',2350,3620,'2L stainless steel stovetop kettle with whistle cap, gas safe','https://cdn.ecommercedns.uk/files/4/228484/5/48297465/hw784-03.jpg','2 Litre'],
      [6,2,2,2,'Bamboo Cutting Board',1100,1580,'Large natural bamboo board, knife-friendly and easy to clean','https://m.media-amazon.com/images/I/712It-lpzFL.jpg','Large'],
      [2,4,4,3,'Wireless Earbuds S20',3200,5820,'Bluetooth 5.3, clear calls, up to 20 hours with charging case','https://i.ebayimg.com/images/g/BDkAAOSw1Tdk4APG/s-l1600.jpg','Black'],
      [2,4,4,4,'65W USB-C Charger',2600,3470,'65W GaN fast charger, USB-C, charges phones and laptops','https://flierdevelopers.com/wp-content/uploads/2019/05/pd-fast-charger-interchangeable-plug-1.jpg','65W'],
      [4,3,3,5,'Men Running Shoes',4200,6780,'Lightweight mesh upper, cushioned sole for daily runs','https://www.procur.in/api/uploads/products/20260905/ac6c073d-d68a-4dfb-bdc2-951bfeb82d4b.png','Size 42'],
      [4,3,3,6,'Cotton T-Shirt Pack',1800,3600,'Pack of 2, 100% combed cotton, regular fit','https://image.hm.com/assets/hm/2b/b6/2bb6e6df04d9a9cfdd881ca24905f2891f5cae49.jpg','Medium'],
      [6,1,1,2,'Electric Hand Mixer',4500,6620,'5 speeds plus turbo, stainless steel beaters and dough hooks','https://n.nordstrommedia.com/it/d26410be-b5d3-4735-bd9b-9ef184017c15.jpeg','5 Speed'],
      [6,2,2,2,'Ceramic Dinner Set 16pc',6800,11730,'16-piece ceramic set, service for 4, chip-resistant glaze','https://img.kwcdn.com/product/fancy/3ea4d502-09fa-4f9e-90da-3789aa499f06.jpg','White'],
      [6,1,1,2,'Nonstick Frying Pan 28cm',2950,4100,'28cm nonstick pan, induction ready, cool-touch handle','https://cdn.leroymerlin.com.br/products/frigideira_expert_pro_32cm_4_l_brinox_32_x_6_cm_4_l_null_1567325675_2fa4_original.png','28cm'],
      [2,4,4,3,'Bluetooth Speaker Mini',5400,10800,'Compact Bluetooth speaker, deep bass, 12h playtime, splash proof','https://assets.dc-onesource.com/5/5/552d2c315963f24bd3cc785c07360d6b.jpg','Black'],
      [2,4,4,4,'Smart Watch Fit',7900,12160,'Heart-rate and sleep tracking, 7-day battery, water resistant','https://ajg.im/img/produtos/3/E_09316-3.webp','Black strap'],
      [2,4,4,4,'Braided USB-C Cable 2m',950,1190,'2m nylon-braided USB-C cable, 60W fast charging','https://goods-photos.static1-sima-land.com/items/8158890/3/700-nw.jpg','2 metre'],
      [2,4,4,4,'Aluminium Phone Stand',1250,1790,'Adjustable aluminium desk stand, foldable, fits all phones','https://m.media-amazon.com/images/I/71GSmGz1DZL.jpg','Silver'],
      [5,3,3,6,'Women Leather Handbag',3800,6910,'Tote style, zip closure, inner pocket, fits daily essentials','https://ae01.alicdn.com/kf/HTB1n_3TNFXXXXbIXpXXq6xXFXXX4/Luxury-Womens-Leather-Tote-Handbags-Fashion-Vintage-Tote-Shoulder-Bag-Popular-Best-Designer-Handbags-Outlet.jpg','Brown'],
      [4,3,3,6,'Men Denim Jacket',5600,7470,'Classic fit washed blue denim, button front, chest pockets','https://www.urbanofashion.com/cdn/shop/files/jakt-denim-mblue-2.jpg?v=1761624546','Medium'],
      [8,2,2,2,'Sports Water Bottle 1L',850,1420,'1L BPA-free sports bottle, leak-proof flip cap','https://p.globalsources.com/IMAGES/PDT/B5788680928/Reusable-Sports-Water-Bottle.jpg','1 Litre'],
      [6,2,2,7,'LED Desk Lamp',3200,4780,'LED desk lamp, 3 light modes, flexible arm, USB powered','https://www.zenlap.eu/media/catalog/product/cache/355dd5a7371ce9532e422822703fc608/l/a/lam-mullight-01.jpg','White light'],
      [3,4,4,4,'Wireless Mouse',2100,4200,'2.4GHz wireless mouse, silent clicks, ergonomic shape','https://www.sdelki.ru/proposal_photos/13544649/original.jpg','Black'],
      [6,1,1,2,'Digital Air Fryer 4L',12500,24040,'4L digital air fryer, oil-free cooking, touch panel, dishwasher-safe basket','https://i.ebayimg.com/images/g/M34AAOSwNipkiTBa/s-l1200.jpg','4 Litre'],
      [2,4,4,3,'Noise Cancelling Headphones',8900,13910,'Active noise cancelling, 40h battery, Bluetooth 5.3, foldable','https://p.globalsources.com/IMAGES/PDT/B6082984560/anc-headphone.jpg','Black'],
      [4,3,3,5,'Men Casual Sneakers',4800,6860,'Breathable knit upper, cushioned sole, everyday comfort','https://imagescdn.pantaloons.com/img/app/product/1/1196703-25178315.jpg','Size 42'],
      [6,2,2,7,'Cotton Bed Sheet Set',3400,6080,'Soft cotton bed sheet set with 2 pillow covers, fade resistant','https://m.media-amazon.com/images/I/41k9C+ZxlaL._SL500_.jpg','Single'],
      [1,5,5,8,'Infinix Hot 40 Smartphone',32999,43999,'Large display, smooth performance and long battery life daily','https://api.priceinkenya.com/media/126225/conversions/infinixhot12f-original.webp','128GB Cyan'],
      [1,5,5,9,'Tecno Spark 20 Smartphone',27999,39999,'Affordable smartphone with bright display and reliable dual camera','https://f.nooncdn.com/p/pnsku/N70023995V/45/_/1703771287/e402b5a3-9d87-49b7-9c7d-cf225d3559c7.jpg?format=jpg&width=800','128GB / 8GB RAM'],
      [1,5,5,13,'Vivo Y Series Smartphone',44999,59999,'Slim stylish smartphone with clear camera and fast charging','https://www.gogo-engineering.com/store_image/iamsenyu/E1704785559583.jpg','128GB'],
      [1,5,5,14,'Oppo Reno13 F 5G Smartphone',94999,119999,'Elegant 5G phone with portrait camera and vivid display','https://urbanlifestylesa.co.za/wp-content/uploads/2025/04/Reno13-F-5G-Graphite-Grey-960x1000.jpg','256GB Graphite Grey'],
      [1,5,5,15,'Realme Narzo 80x Smartphone',49999,69999,'Gaming-ready performance, bright display and dependable long battery backup','https://static.hub.91mobiles.com/wp-content/uploads/sites/9/2025/04/narzo-80x-Deep-Ocean-1536x896.jpg','128GB Deep Ocean'],
      [1,5,5,12,'Apple iPhone 18 Smartphone',449999,574999,'Flagship power, stunning camera and premium titanium design finish','https://cdn.cs.1worldsync.com/5c/04/5c04cf29-6af3-49ca-8d8b-097b54f326d6.jpg','256GB Silver'],
      [1,5,5,17,'Honor X9 Smartphone',74999,99999,'Slim stylish design with smooth display and fast charging','https://devicehd.com/img_dir/smartphones/huawei-honor-x9-4g-standard-edition-1.png','128GB'],
      [1,5,5,10,'Xiaomi 14 Smartphone',189999,249999,'Flagship Leica camera, fast performance and compact premium body','https://press.livepr.cz/wp-content/uploads/2023/10/Xiaomi_14_1.jpg','256GB'],
      [1,5,5,18,'Redmi Note 14 Smartphone',64999,84999,'Bright AMOLED display, clear camera and long battery life','https://www.greentelcom.ph/wp-content/uploads/2025/01/Redminote-14.png','256GB'],
      [1,5,5,11,'Samsung Galaxy A55 Smartphone',119999,159999,'Premium metal frame, vivid AMOLED screen and reliable camera','https://phoniqtech.com/wp-content/uploads/2025/05/uk-galaxy-a55-5g-sm-a556-sm-a556bzkaeub-540145329.webp','256GB'],
      [2,6,6,19,'43 Inch 4K Smart LED TV',89999,129999,'Crystal clear 4K picture with built-in smart streaming apps','https://s.alicdn.com/@sc04/kf/Ha9ff51798fb54a45b3348d984afde971r.jpg_960x960q80.jpg','43 Inch'],
      [2,6,6,22,'1.5 Ton Inverter Split Air Conditioner',189999,249999,'Fast powerful cooling with energy saving inverter compressor technology','https://www.choice.com.au/wp-content/uploads/2025/12/air-conditioner-on-white.jpg','1.5 Ton White'],
      [2,6,6,26,'EOS DSLR Camera with Lens',189999,249999,'Sharp professional photos and video with versatile zoom lens','https://demo.wpwebelite.com/woocommerce-points-and-rewards/wp-content/uploads/sites/11/2018/05/digital-slr.jpg','24.1MP with Lens'],
      [3,7,7,27,'HP Pavilion 15 Laptop Core i5 16GB RAM',189999,249999,'Slim silver laptop for work, study and everyday entertainment','https://s13emagst.akamaized.net/products/39808/39807490/images/res_6eee6d251eba7f14c110b4c52507804c.jpg','512GB SSD / 15.6 inch'],
      [3,7,7,28,'Dell Inspiron 14 Laptop Ryzen 7',164999,219999,'Lightweight laptop with fast performance and long battery life','https://product.hstatic.net/200000456405/product/laptop-dell-inspiron-14-5445-ryzen-7-8840hs-4_52fd5e6a7bdd46f2892f6079e3cc2a88.png','16GB RAM / 512GB SSD'],
      [3,7,7,29,'ASUS ROG Strix Gaming Laptop RTX Graphics',429999,549999,'High performance gaming laptop with RGB keyboard and fast display','https://www.techbox.sk/wp-content/uploads/2026/06/rog-strix-scar-18-01-819x1024.jpg','32GB RAM / 1TB SSD'],
      [3,7,7,31,'24 Inch Full HD IPS Monitor',32999,45999,'Crisp Full HD display ideal for office and gaming','https://m.media-amazon.com/images/I/710ZLpqfQeL.jpg','24 inch / Black'],
      [3,7,7,32,'RGB Mechanical Gaming Keyboard 87 Keys',8499,12999,'Compact mechanical keyboard with colourful RGB backlighting','https://ae04.alicdn.com/kf/Saa1b9f99ae9541ad861c8cfcc7313f4fY.jpg','Black / Wired'],
      [3,7,7,11,'Samsung 980 NVMe SSD 1TB',21999,28999,'Super fast NVMe storage for quicker boot and loading','https://cdn.testsieger.de/produkt/v.ek/product/288/231/46/3g6veg.jpg','1TB / M.2'],
      [3,7,7,27,'HP DeskJet Colour Inkjet Printer',24999,49999,'Affordable colour printer for home documents and photos','https://www.inkredible.co.uk/images/0024134_0.png','Standard / Wi-Fi'],
      [3,7,7,36,'TP-Link Dual Antenna Wi-Fi Router',7499,10999,'Reliable home Wi-Fi router with strong dual antennas','https://d1leteosk75kgr.cloudfront.net/media/2024/12/19/td-w9960v_de_1.0_01_normal_1574305539806c.jpg','300Mbps / Standard'],
      [3,7,7,38,'Ergonomic Racing Gaming Chair Red Black',54999,109999,'Comfortable high back chair for long gaming sessions','https://m.media-amazon.com/images/I/71NkQ4H8tLL.jpg','Red Black / Standard'],
      [4,8,8,39,'Men Premium Kurta Dark Grey',4499,6999,'Elegant stitched kurta with premium fabric and modern fit','https://kurtaplace.com/wp-content/uploads/2025/10/12A2224_7030178f-d0a6-4e43-acc5-82538d918d7f.png','Size L / Dark Grey'],
      [4,8,8,40,'Men Shalwar Kameez Emerald Green',6999,9999,'Traditional two piece suit with comfortable breathable fabric','https://narkins.com/cdn/shop/files/01_0cbe5b7f-b667-4858-a04f-89ef39e82a4b.jpg?v=1786171568&width=1080','Size L / Green'],
      [4,8,8,41,'Men Slim Fit Blue Denim Jeans',3999,5999,'Stretchable slim fit jeans for everyday casual wear','https://cdn.fynd.com/v2/falling-surf-7c8bb8/fyprod/wrkr/products/pictures/item/free/resize-w:1024/peter-england/PJDNCNSTFJ86151/0/BGX30D0x9o-40207962-24803243.jpg?dpr=1.2','Waist 32 / Blue'],
      [4,8,8,43,'Men Fleece Pullover Hoodie Grey',3499,6999,'Warm fleece hoodie perfect for winter casual outfits','https://farktorcdn.com/Library/Upl/5500142/Product/8684384776786-1392.jpg','Size L / Grey'],
      [4,8,8,46,'Men Traditional Waistcoat Formal',5999,8999,'Classic waistcoat adding elegance to traditional eastern outfits','https://i.etsystatic.com/28504096/r/il/0a5102/4388244395/il_570xN.4388244395_nr8z.jpg','Size L / Standard'],
      [4,8,8,48,'Men Brown Leather Bifold Wallet',2499,3999,'Premium leather wallet with multiple card cash slots','https://www.cyoubags.com/assets/d824f04800d107a64746.png','Brown / Standard'],
      [5,9,9,49,'Embroidered 3-Piece Lawn Suit',6499,9748,'Soft breathable lawn fabric with delicate floral embroidery detailing','https://ghungroo.shop/wp-content/uploads/2026/12/Gardenia_26-D1_3.webp','Size: Medium'],
      [5,9,9,50,'Elegant Black Abaya',4999,6799,'Flowy modest black abaya with soft breathable comfortable fabric','https://i.pinimg.com/originals/45/2d/00/452d0045af65a69b109a8eb0f354c31b.jpg','Size: Large'],
      [5,9,9,51,'Chiffon Hijab Scarf - Assorted Colours',1299,1948,'Lightweight chiffon hijab with smooth drape and neat edges','https://s.alicdn.com/@sc04/kf/Hc3547584969443f0b670d798ed1d391ez.jpg','Colour: Assorted'],
      [5,9,9,52,'Printed Cotton Kurti - Floral',2799,3699,'Comfortable printed cotton kurti for everyday casual elegant wear','https://i.ebayimg.com/images/g/NewAAOSw~e5jihf6/s-l1200.jpg','Size: Medium'],
      [5,9,9,54,'Pearl Embroidered Khussa Flats',2499,3199,'Traditional embroidered khussa flats with soft padded inner sole','https://static-01.daraz.pk/p/2e86c36420f19592c441e2b1ab8a8ed0.jpg','Size: UK 7'],
      [5,9,9,48,'Gold Evening Clutch Bag',3499,5248,'Shimmering evening clutch with chain strap and secure clasp','https://dam.elcorteingles.es/producto/www-3003252050714-01.jpg','Colour: Gold'],
      [5,9,9,56,'Gold Plated Pendant Necklace',2199,2999,'Delicate gold plated necklace with elegant leaf pendant charm','https://www.tanishq.co.in/on/demandware.static/-/Sites-Tanishq-product-catalog/default/dwc8121b84/images/hi-res/511115PBEAAA00_1.jpg','Length: 18 inch'],
      [5,9,9,58,'Ladies Analog Watch - Rose Gold',4599,6699,'Rose gold ladies watch with metal strap and crystal dial','https://rukminim2.flixcart.com/image/800/1070/xif0q/watch/e/f/k/1-rose-gold-analog-watch-for-women-with-stone-studded-dial-and-original-imahs752umbgjgfb.jpeg?q=80','Strap: Metal Link'],
      [5,9,9,61,'Floral Maxi Dress - Summer',5499,7699,'Flowy floral maxi dress with breathable fabric for summer','https://adn-static1.nykaa.com/nykdesignstudio-images/tr:w-824,/pub/media/catalog/product/z/i/zinklondon-d01004_1.jpg','Size: Medium'],
      [7,10,10,67,'Vitamin C Brightening Face Serum',2850,4279,'Brightening serum helps even tone and boost daily glow','https://cdn.shopify.com/s/files/1/0044/5290/9146/products/Product.jpg?v=1618428913','30ml'],
      [7,10,10,68,'Daily Moisturizing Face Cream',2450,3429,'Rich daily moisturizer hydrates dry skin without greasy residue','https://store.ordegate.com/assets/theme-media/beauty-moisturizer-cream.webp','236ml'],
      [7,10,10,69,'SPF 50 Sunscreen Lotion',1999,2659,'Lightweight sunscreen protects skin from harsh sun and tanning','https://www.global-cosmetics.com/wp-content/uploads/2021/05/a8fd4cf2-b5a7-11e8-89ab-e29b0678280a_972x_192103.jpg','SPF 50 - 50ml'],
      [7,10,10,70,'Anti-Dandruff Shampoo',899,1119,'Anti-dandruff shampoo cleans scalp and leaves hair fresh daily','https://sscplherbals.com/wp-content/uploads/2023/10/40-Anti-dandruff-shampoo.jpg','360ml'],
      [7,10,10,72,'Matte Lipstick Ruby Red',1299,1949,'Bold matte lipstick delivers rich colour with comfortable wear','https://m.media-amazon.com/images/I/51kehFx1J3L._AC_SL750_.jpg','Ruby Red'],
      [7,10,10,74,'Long Lasting Perfume for Men',4500,6299,'Fresh long lasting perfume ideal for daily and evening wear','https://m.media-amazon.com/images/I/51aQyRBF2uL._AC_UF1000,1000_QL80_.jpg','50ml'],
      [7,10,10,75,'Gentle Foaming Face Wash',750,939,'Gentle foaming face wash removes dirt oil and impurities','https://lilyari.co/wp-content/uploads/2023/08/product_cleanser_tab1_04_thumb_03.jpg','150ml'],
      [7,10,10,24,'Cordless Beard Trimmer',6999,9799,'Cordless beard trimmer gives precise styling with long battery','https://cf.cjdropshipping.com/b31535d0-0d83-483f-9255-b1ffbe5c56d8.jpg','Cordless'],
      [7,10,10,77,'Professional Hair Dryer 2200W',7999,10639,'Powerful hair dryer dries quickly with cool shot button','https://m.media-amazon.com/images/I/81Uk5je+KxL._AC_UF894,1000_QL80_.jpg','2200W'],
      [7,10,10,80,'Professional Makeup Brush Set',2999,4499,'Soft makeup brush set blends foundation powder and eyeshadow smoothly','https://img.ltwebstatic.com/origin/images2_pi/2019/05/28/15590256353533652772_thumbnail_405x552_im_600x799.jpg','12-Piece Set'],
      [8,11,11,81,'Hex Dumbbells Pair 10kg',8999,12599,'Hex dumbbells pair ideal for strength training at home','https://m.media-amazon.com/images/I/61g--vNdH0L._AC_SL1500_.jpg','10kg Pair'],
      [8,11,11,82,'Non-Slip Yoga Mat 6mm',2499,3369,'Thick non-slip yoga mat cushions joints during daily workouts','https://m.media-amazon.com/images/I/61WrjbRYC3L._AC_SL1500_.jpg','6mm - Black'],
      [8,11,11,83,'English Willow Cricket Bat',12999,16899,'English willow cricket bat offers powerful shots and balance','https://m.media-amazon.com/images/I/41HidM0p06L.jpg','Full Size'],
      [8,11,11,84,'Professional Football Size 5',3499,4899,'Durable professional football for training matches and street play','https://m.media-amazon.com/images/I/71-0e0daRVL._AC_UF1000,1000_QL80_.jpg','Size 5'],
      [8,11,11,85,'Carbon Badminton Racket',5499,7309,'Lightweight carbon badminton racket delivers speed power and control','https://m.media-amazon.com/images/I/51GgCQQJVVL._AC_UF1000,1000_QL80_.jpg','Carbon Frame'],
      [8,11,11,86,'Resistance Bands Set of 5',1999,2999,'Resistance bands set strengthens muscles for home gym workouts','https://yk-fitness.com/wp-content/uploads/2026/12/yk-11-piece-resistance-bands-set-hero-studio.jpg','Set of 5'],
      [8,11,11,89,'Motorized Treadmill with Display',189999,237499,'Motorized treadmill with display for walking running at home','https://m.media-amazon.com/images/I/61v15TahpxL._AC_CR0%2C0%2C0%2C0_SX480_SY360_.jpg','Motorized'],
      [8,11,11,90,'Magnetic Exercise Bike',74999,97499,'Quiet magnetic exercise bike with adjustable seat and resistance','https://i2.wp.com/i5.walmartimages.com/asr/73f3503e-f550-4127-a770-f97881a9d7f8_1.ec13bd5848db24aec8aca492c6a2da63.jpeg','Magnetic'],
      [8,11,11,93,'Waterproof Camping Tent 4 Person',18999,27549,'Waterproof camping tent comfortably sleeps four people outdoors easily','https://pack4back.com/img/taxonomy/featured/tents.jpg','4 Person'],
      [9,12,12,95,'Turbo Drift Remote Control Car',4499,6299,'Fast rechargeable RC car with responsive remote control','https://i5.walmartimages.com/asr/8117f67e-b43a-4f09-bd6e-4cd32d3679f9.5c782f3acd9dc3dfcc2102191ac84e96.jpeg','1:16 Scale'],
      [9,12,12,96,'ColorBuild 250-Piece Building Blocks Set',2999,4498,'Colorful interlocking blocks for creative building and learning','https://ae01.alicdn.com/kf/HTB1q6o5asfrK1Rjy0Fmq6xhEXXaQ/2018-200pcs-400pcs-Tunnel-Plastic-Blocks-Toys-for-Children-Gifts-Educational-DIY-Water-Pipe-Building-Blocks.jpg','250 Pieces'],
      [9,12,12,97,'Princess Fashion Doll with Accessories',1899,2529,'Elegant fashion doll with dress shoes and accessories','https://image.made-in-china.com/202f0j00PbCiJHRIYTvY/Free-Sample-30cm-Supermodel-Dress-Clothing-Accessories-Girls-Collection-with-Private-Label.webp','30cm Doll'],
      [9,12,12,98,'Family Adventure Board Game',2499,3499,'Fun family board game for two to six players','https://sc04.alicdn.com/kf/H3af4083175e54cda83ca832542743ab9n/Manufacturer-Board-Game-Family-Game-10-in.jpg_640x640.jpg','2-6 Players'],
      [9,12,12,99,'1000-Piece City Jigsaw Puzzle',1499,1989,'Detailed city scene puzzle for relaxing family fun','https://cf.cjdropshipping.com/quick/product/c0023e97-faaa-4b48-89a0-4e91d3a27b20.jpg','1000 Pieces'],
      [9,12,12,100,'Electric Toy Train Set with Tracks',3999,5998,'Battery powered train set with tracks and carriages','https://media.6media.me/media/catalog/product/2/9/2913b-11-1.jpg','24-Piece Set'],
      [9,12,12,101,'Mega Splash Water Gun',999,1399,'Large capacity water gun for exciting outdoor summer play','https://ae01.alicdn.com/kf/Hfaec8aff9c6c4da48afaecc7210c3f02x.jpg','800ml Tank'],
      [9,12,12,103,'Classic Wooden Chess Set',2799,3919,'Handcrafted wooden chess board with carved playing pieces','https://pinpoint-production-bucket.s3.amazonaws.com/externalsupplierwebp/xindaodiscount/p940129/P940129B2088598b0da0e4126886ecc646df9d4b5.webp','40cm Board'],
      [9,12,12,105,'Soft Stuffed Teddy Bear',2299,3448,'Ultra soft plush teddy bear perfect for cuddling','https://p.globalsources.com/IMAGES/PDT/B5796549139/Plush-Stuffed-Teddy-Bear-With-Custom-T-shirt-Soft.png','60cm'],
      [9,12,12,107,'Mini Camera Drone Toy',6999,10009,'Foldable mini drone with camera and easy controls','https://ae01.alicdn.com/kf/H1702f88db84e41538064223ca72ca7f92.jpg','HD Camera'],
      [10,13,13,109,'Premium Basmati Rice',1899,2469,'Long grain aromatic basmati rice for perfect biryani','https://indoimpex.com/wp-content/uploads/2025/12/INDO-18.webp','5kg Pack'],
      [10,13,13,110,'Pure Cooking Oil',1699,2209,'Light pure cooking oil for everyday healthy frying','https://cdn.administrace.tv/2022/02/09/medium/c3a3187067b8102c2a5ef7ae25196321.jpg','3 Litre Bottle'],
      [10,13,13,111,'Whole Wheat Atta Flour',1149,1489,'Stone ground whole wheat flour for soft rotis','https://bf1af2.akinoncloudcdn.com/products/2024/09/12/84620/06e4c0be-ff7f-41c2-aac3-351fbb7b064f_size1920x1799_cropCenter.jpg','10kg Pack'],
      [10,13,13,112,'Refined White Sugar',849,1059,'Fine refined sugar for tea baking and desserts','https://seawellengineering.com/wp-content/uploads/2026/12/seawell-00-sugar.webp','5kg Pack'],
      [10,13,13,113,'Strong Black Tea Leaves',899,1259,'Rich strong tea leaves for perfect desi chai','https://img.alicdn.com/bao/uploaded/i2/1039055190/O1CN019nP8Ac1oD4er0FNzF_!!1039055190.jpg','400g Pack'],
      [10,13,13,114,'Instant Coffee Jar',1299,1789,'Rich instant coffee granules for quick aromatic coffee','https://iykesminimart.com.au/wp-content/uploads/2023/08/c837a6_c7ee58cc97d2493db9586b4278b7a194_mv2.webp','200g Jar'],
      [10,13,13,115,'Pure Natural Honey',899,1289,'Pure natural honey with rich taste and nutrition','https://mockups-design-com.b-cdn.net/wp-content/uploads/2025/12/Honey_Jar_Mockup_1-2-768x1024.jpg','500g Jar'],
      [10,13,13,116,'Premium Dates',999,1399,'Sweet soft premium dates packed with natural energy','https://cdn.dsmcdn.com/indexing-category-images/prod/6a5815e2-68b8-47bd-85d3-673560a1341e.png','1kg Box'],
      [10,13,13,117,'Premium Roasted Almonds',1899,2509,'Crunchy roasted almonds rich in protein and fibre','https://www.designanswers.in/en/wp-content/uploads/2018/08/bn-3-1024x683.jpg','500g Pack'],
      [10,13,13,119,'Chicken Instant Noodles',719,999,'Tasty chicken noodles ready in just two minutes','https://www.soontruegroup.com/attachment/235/source/Soontrue-group-Noodle-Packaging-Solutions_235439.jpg','Pack of 12'],
      [11,14,14,124,'Portable Car Vacuum Cleaner 12V',3499,4999,'Powerful handheld suction cleans car seats, carpets and corners easily','https://images.smartpricedeal.com/cache/catalog/deals-coupons/2024/Apr/22/351667-500x500.jpg','Black'],
      [11,14,14,125,'Digital Tyre Inflator Air Compressor',6499,8999,'Fast digital inflation with pressure gauge for cars and bikes','https://m.media-amazon.com/images/I/61zUtdggJeL.jpg','12V Plug'],
      [11,14,14,126,'Leatherette Car Seat Covers Set',12499,17499,'Premium stitched seat covers protect and refresh your car interior','https://images.okr.ro/serve/product/0cb85e27ac9dc9dde27b687273061fb0-592730-1000_1000','Full Set - Front & Rear'],
      [11,14,14,128,'Full Face Motorcycle Helmet',5499,7499,'Strong full face helmet with clear visor for daily riding','https://express-online.ch/wp-content/uploads/2022/06/Motorrad-Integralhelm-schwarz-matt-Groesse-L-Vorderseite-scaled.jpg','Matte Black - L'],
      [11,14,14,131,'Car Jump Starter Power Bank',11999,16999,'Compact jump starter revives dead batteries within seconds safely','https://cdn.shopify.com/s/files/1/1965/3387/products/product-image-508666629.jpg','12000mAh'],
      [11,14,14,124,'Magnetic Car Phone Holder',1200,1800,'Strong magnetic mount holds phone securely on rough roads','https://c8n.tradeling.com/img/plain/pim/rs:auto:1600::0/f:webp/q:90/up/65446a401185083436ea2c06/3f27a7c1b374b903cb1349d063317b63.jpg','Dashboard Mount'],
      [11,14,14,132,'Synthetic Engine Oil 5W-30 4L',8999,11499,'Fully synthetic oil protects engine for smoother longer performance','https://d1haa5elnw3u00.cloudfront.net/Pictures/1024x536/5/4/9/288549_castrol_426985.jpg','4 Litre'],
      [11,14,14,133,'Waterproof Car Body Cover',4000,6000,'Dustproof waterproof cover shields car from sun and rain','https://image.made-in-china.com/2f0j00ipSRUIYBsKoT/Waterproof-190t-Taffeta-Car-Body-Cover.webp','Sedan Size'],
      [11,14,14,131,'Dual Lens Dash Camera',9999,13999,'Front and rear recording captures every drive in clarity','https://tichpunt.com/cdn/shop/files/xiaomi-70mai-dash-cam-a410-3.jpg?v=1776341411&width=2000','Front + Rear - WiFi'],
      [11,14,14,134,'108-Piece Mechanic Tool Kit',7499,10499,'Complete socket and wrench set for home and garage','https://congcutot.vn/uploads/store/good/04/d9/licota-awt-30152-2.jpg','108 Pieces'],
      [12,15,15,135,'Baby Diapers Jumbo Pack',2799,3599,'Soft absorbent diapers keep baby dry through day and night','https://www.rossmann.de/media-neu/127/MAM_12797003/MAM_12797003_SHOP_IMAGE_1.4.png','Size 3 - 34 Count'],
      [12,15,15,136,'Foldable Baby Stroller',24999,34999,'Lightweight foldable stroller with reclining seat and storage basket','https://m.media-amazon.com/images/I/41orKXkQY0L._SL500_.jpg','Beige'],
      [12,15,15,137,'Anti-Colic Feeding Bottle 250ml',1499,1999,'Anti-colic valve reduces air for comfortable, happy feeding time','https://cdn3.happybaby.ru/iblock/644/fspq9q4m64jho34oov2e09gjxi2612by.jpg','250ml'],
      [12,15,15,138,'Baby Clothes Set 5-Piece',2499,3499,'Soft cotton outfits gentle on newborn skin, easy snaps','https://m.media-amazon.com/images/I/91jTGja2UWL._AC_SL2048_.jpg','5-Pack Bodysuits'],
      [12,15,15,139,'Gentle Baby Shampoo 200ml',649,849,'Mild tear-free shampoo cleans delicate baby hair and scalp','https://dsom-imager-prod.shipt.com/9e091ddd-f214-8b0e-f67a-64a9ab579783/e7577321-ebdb-48e2-9cc5-3a449ae1d98f.jpeg','200ml'],
      [12,15,15,140,'Baby Wet Wipes 80 Count',449,649,'Alcohol-free soft wipes gently clean baby skin every day','https://m.media-amazon.com/images/I/81-X8RvjYFL._SL1500_.jpg','80 Wipes'],
      [12,15,15,141,'Ergonomic Baby Carrier',6999,9999,'Padded ergonomic carrier supports baby and parent comfortably together','https://www.ma-boutique-ergonomique.com/wp-content/uploads/2022/05/0-e51716.jpeg','Grey'],
      [12,15,15,144,'Soft Baby Blanket',1799,2499,'Warm plush blanket wraps baby in soft cosy comfort','https://image.nihaowholesale.com/filters:quality(80)/filters:format(webp)/product/2026/8/13/2087723152774926336/Frazada-Para-Beb-Suave-Y-Acogedora-Ideal-Para-Mantener-A-Tu-Peque-o-C-modo-Y-Abrigado-display-picture-3.jpg','Bear Print'],
      [12,15,15,144,'Soft Sole Baby Shoes',1299,1899,'Flexible soft soles support tiny feet learning to walk','https://cf.shopee.co.th/file/th-11134201-7rasl-m4sroigp6w0t82','White - 6-12 Months'],
      [12,15,15,146,'Foldable Baby Play Mat',3499,4999,'Padded foldable mat gives baby safe space to play','https://blessedbrandsllc.com/cdn/shop/files/1_5e208251-bd38-43c4-9556-cf1fc93db377.jpg?v=1798043407&width=3840','Safari Animal Print'],
      [1,5,5,16,'OnePlus Nord CE 5G Smartphone',84999,119999,'Smooth AMOLED display, fast charging and clean OxygenOS experience','https://www.notebookcheck-ru.com/fileadmin/Notebooks/OnePlus/Nord_CE_5G/4_zu_3_Teaser.jpg','256GB'],
      [1,5,5,11,'Samsung Galaxy S24 Smartphone',219999,279999,'Flagship Galaxy AI phone with brilliant display and pro camera','https://ithardware.pl/media/artykul/31187/010-galaxy-s24-onyxblack-front_(1)_eb7ae9782e.jpg','256GB Onyx Black'],
      [2,6,6,21,'Haier Double Door Refrigerator',134999,179999,'Spacious frost-free refrigerator with energy saving inverter compressor','https://www.overly.it/698606/haier-htr3620cnmg-comb-c-nf-414lt-inox-inver-h205-l595-p667-3porte.jpg','14 Cubic Feet'],
      [2,6,6,20,'Dawlance Automatic Washing Machine',74999,99999,'Fully automatic washer with gentle fabric care and low noise','https://www.hcsupermart.com/wp-content/uploads/2022/12/DWF-7120-W-Inverter.png','8kg Top Load'],
      [3,7,7,34,'Kingston USB Flash Drive 64GB',1799,2699,'Fast USB 3.2 storage for documents, photos and videos','https://media.ldlc.com/r1600/ld/products/00/06/36/91/LD0006369134.jpg','64GB'],
      [3,7,7,37,'Arctic Hunter Laptop Backpack',5499,8499,'Water-resistant backpack with padded 15.6 inch laptop sleeve','https://arctichunter.com.bd/wp-content/uploads/2025/01/Arctic_Hunter_B00478_1600x1600_verified-900x900.png','15.6 inch / Black'],
      [4,8,8,44,'Men Formal Dress Shirt Blue',2999,5998,'Slim fit formal shirt with crisp collar for office wear','https://wolczanka.pl/mis/d/niebieska-koszula-d%C5%82ugi-r%C4%99kaw-w%C3%B3lczanka-201032.jpg','Size L / Blue'],
      [4,8,8,47,'Fastrack Men Sunglasses',2499,3999,'UV-protected stylish sunglasses for daily outdoor wear','https://d3995ea24pmi7m.cloudfront.net/ft-media/catalog/product/M/2/M279GY2PV_7_lar.jpg','Black Frame'],
      [5,9,9,60,'Sapphire Embroidered Kurta',4499,6499,'Elegant embroidered kurta with premium fabric and festive detailing','https://sapphire-online.com/on/demandware.static/-/Sites-sapphire-master-catalog/default/dw5b546500/images/June26/8thJune26/PRSCHMV6114S_999_2.jpg','Size: Medium'],
      [5,9,9,53,'Women Block Heel Sandals',3299,4999,'Comfortable block heels with cushioned sole for all-day wear','https://m.media-amazon.com/images/I/51TI-MgsoML.jpg','Size: UK 7'],
      [6,1,1,62,'Westpoint Microwave Oven 20L',21999,29999,'20 litre microwave with defrost, grill and easy dial controls','https://panahman.com/wp-content/uploads/2026/10/pnmb-c3736f384a4bea3f4c2b753a-420x420.png','20 Litre'],
      [6,1,1,63,'Anex Blender Juicer 2-in-1',8999,13999,'Powerful blender and juicer for smoothies, shakes and spices','https://ae04.alicdn.com/kf/S5aa9fece69954ba7b8372d73451beb2eD.jpg','1.5 Litre Jar'],
      [7,10,10,71,'Vatika Enriched Hair Oil',549,799,'Enriched hair oil nourishes roots for stronger, shinier hair','https://cdn.salla.sa/NXrmY/943f3ad6-c380-4a66-8662-af81cfac5c1a-1000x700-PAS1U5ShtjzjlYe1hbWm6PEd1lFUx7AcZwRJh0O2.png','300ml'],
      [7,10,10,78,'Centrum Multivitamin Tablets',3499,4999,'Daily multivitamin supporting energy, immunity and overall health','https://i5.walmartimages.com/seo/Centrum-Adult-Multivitamin-Multimineral-Supplement-Tablet-Vitamin-D3-200-Count_810a3f6b-49b0-499c-91a7-65561f0ed768_1.639e050c8a2bb43399b8ef3107754ac3.jpeg','60 Tablets'],
      [8,11,11,87,'Speed Skipping Rope',999,1998,'Adjustable steel-wire speed rope for cardio and boxing training','https://cdn.manomano.com/sport-jump-ropes-28m-adjustable-speed-jump-rope-skipping-rope-for-kids-adults-women-men-skipping-rope-for-sports-fitness-boxingblackblue-L-29865617-90763571_1.jpg','Adjustable Length'],
      [8,11,11,91,'BlenderBottle Protein Shaker 28oz',2299,3299,'Leak-proof shaker with mixing ball for smooth protein shakes','https://eiweissdealer24.de/media/image/84/b9/91/Radian-Tritan-black_600x600@2x.png','28oz / Black'],
      [9,12,12,108,'Classic Ludo Board Game',1199,1799,'Family favourite ludo game with board, tokens and dice','https://m.media-amazon.com/images/I/71BLeRGMhyL.jpg','2-4 Players'],
      [9,12,12,106,'Kids Play Kitchen Set',5999,8999,'Interactive play kitchen with sounds, utensils and storage','https://islandshop.ru/uploads/images/product/1/12971_2.jpg','42-Piece Set'],
      [10,13,13,118,'Peek Freans Assorted Biscuits',449,898,'Crunchy assorted biscuits perfect with evening chai','https://express.stongs.com/media/uploads/product/00065987204261_a1c1_en.jpg','Family Pack'],
      [10,13,13,123,'Shan Biryani Masala',249,349,'Authentic biryani spice mix for rich, flavourful homemade biryani','https://meatone.ae/wp-content/uploads/2025/01/biryani.webp','100g Pack'],
      [11,14,14,130,'Ambi Pur Car Air Freshener',899,1299,'Long-lasting car freshener keeps cabin fresh on every drive','https://i.ebayimg.com/images/g/a04AAOSwAxZjZOvm/s-l1600.jpg','Citrus Zest'],
      [11,14,14,127,'Anti-Slip Steering Wheel Cover',1499,2998,'Comfortable grip cover fits most standard car steering wheels','https://i.ebayimg.com/images/g/nHAAAOSwMmlbWPMc/s-l1200.jpg','Black'],
      [12,15,15,142,'Fisher-Price Musical Baby Toy',2799,3999,'Colourful musical toy with lights and sounds for baby playtime','https://i.pinimg.com/originals/5e/74/12/5e741273521f94073f5ad30ddece66e2.jpg','6 Months+'],
      [12,15,15,143,'Nuby No-Spill Sippy Cup',999,1499,'No-spill sippy cup with soft spout, easy for little hands','https://cdn1.concung.com/storage/images/a2e84c1006cfe86fe930b31e223571fa.jpg','240ml'],
    ];
    PRODUCTS.forEach((p, i) => {
      push('products',{category:p[0],shop:p[1],seller:p[2],brand:p[3],name:p[4],price:p[5],oldPrice:p[6],description:p[7],status:'active',image:p[8]});
      const pid = d.seq.products;
      push('variants',{product:pid,sku:'BZ-' + String(pid).padStart(4,'0'),name:p[9],price:p[5]});
      push('inventory',{variant:d.seq.variants,branch:(i%2)+1,stock:15 + (i*7)%60,reorder:5});
    });
    push('branches',{name:'Main Warehouse',city:'Lahore',phone:'042-111222333',manager:'Umar'});
    push('branches',{name:'South Branch',city:'Karachi',phone:'021-555666777',manager:'Zainab'});
    push('buyers',{name:'Bilal Buyer',email:'bilal@demo.pk',phone:'0311-9998887',joined:'2025-04-01'});
    push('buyers',{name:'Fatima K.',email:'fatima@demo.pk',phone:'0312-8887776',joined:'2025-04-10'});
    push('buyers',{name:'Usman R.',email:'usman@demo.pk',phone:'0313-7776665',joined:'2025-05-02'});
    push('addresses',{buyer:1,label:'Home',line1:'House 12, Street 4',city:'Lahore',phone:'0311-9998887'});
    push('addresses',{buyer:2,label:'Office',line1:'Suite 5, Mall Road',city:'Lahore',phone:'0312-8887776'});
    push('addresses',{buyer:3,label:'Home',line1:'Flat 9, Block B',city:'Karachi',phone:'0313-7776665'});
    push('orders',{order_no:'ORD-00001',buyer:1,address:1,date:'2025-06-05 10:30',status:'delivered',total:2350,discount:0,items:[{variant:3,product:3,name:'2 Litre',qty:1,price:2350}],commission_id:1,note:''});
    push('orders',{order_no:'ORD-00002',buyer:2,address:2,date:'2025-06-08 14:05',status:'delivered',total:6400,discount:0,items:[{variant:5,product:5,name:'Black',qty:2,price:3200}],commission_id:2,note:''});
    push('orders',{order_no:'ORD-00003',buyer:3,address:3,date:'2025-06-12 09:15',status:'shipped',total:4200,discount:0,items:[{variant:7,product:7,name:'Size 42',qty:1,price:4200}],commission_id:3,note:''});
    push('orders',{order_no:'ORD-00004',buyer:1,address:1,date:'2025-06-15 17:40',status:'paid',total:1450,discount:0,items:[{variant:1,product:1,name:'36cm',qty:1,price:1450}],commission_id:4,note:''});
    push('orders',{order_no:'ORD-00005',buyer:2,address:2,date:'2025-06-18 11:20',status:'cancelled',total:1100,discount:0,items:[{variant:4,product:4,name:'Large',qty:1,price:1100}],commission_id:null,note:'Buyer cancelled'});
    push('commissions',{order:1,seller:2,rate:10,amount:235,status:'payable'});
    push('commissions',{order:2,seller:4,rate:10,amount:640,status:'paid'});
    push('commissions',{order:3,seller:3,rate:10,amount:420,status:'payable'});
    push('commissions',{order:4,seller:1,rate:10,amount:145,status:'payable'});
    push('shipments',{order:1,carrier:'TCS',tracking:'TRK-001',status:'delivered'});
    push('shipments',{order:2,carrier:'Leopard',tracking:'TRK-002',status:'delivered'});
    push('shipments',{order:3,carrier:'TCS',tracking:'TRK-003',status:'in transit'});
    push('shipments',{order:4,carrier:'TCS',tracking:'TRK-004',status:'pending'});
    push('tracking',{shipment:1,event:'Order placed',time:'2025-06-05 10:30',status:'pending'});
    push('tracking',{shipment:1,event:'Delivered',time:'2025-06-07 13:00',status:'delivered'});
    push('tracking',{shipment:2,event:'Delivered',time:'2025-06-10 15:00',status:'delivered'});
    push('tracking',{shipment:3,event:'In transit',time:'2025-06-13 08:00',status:'in transit'});
    push('tracking',{shipment:4,event:'Order placed',time:'2025-06-15 17:40',status:'pending'});
    push('returns',{order:2,order_no:'ORD-00002',buyer:2,reason:'Faulty left earbud',status:'requested',date:'2025-06-14'});
    push('refunds',{order:2,return:1,amount:3200,status:'pending',date:'2025-06-15'});
    push('reviews',{product:5,buyer:1,type:'review',rating:4,comment:'Good sound, long battery',status:'approved'});
    push('reviews',{product:5,buyer:3,type:'question',rating:0,comment:'Does it come with a case?',status:'pending'});
    push('reviews',{product:1,buyer:2,type:'review',rating:5,comment:'Tray is perfect',status:'approved'});
    push('coupons',{code:'WELCOME10',percent:10,max_discount:500,valid_till:'2025-12-31',active:true});
    push('coupons',{code:'BAKE5',percent:5,max_discount:200,valid_till:'2025-09-30',active:true});
    push('payouts',{seller:1,period:'June 2025',amount:145,status:'paid',commission_ids:[]});
    push('payouts',{seller:2,period:'June 2025',amount:235,status:'pending',commission_ids:[]});
    push('disputes',{order:2,buyer:2,reason:'Faulty product claim',status:'open',opened:'2025-06-16'});
    push('messages',{name:'Imran A.',email:'imran@example.com',subject:'Bulk order',body:'Do you offer wholesale prices?',status:'new'});
    push('messages',{name:'Ayesha M.',email:'ayesha@example.com',subject:'Delivery area',body:'Do you deliver to Quetta?',status:'replied'});
    push('notifications',{user:'buyer',title:'Order ORD-00001 delivered',body:'Rate your purchase',read:false});
    push('notifications',{user:'seller',title:'New order received',body:'ORD-00002',read:false});
    push('settings',{key:'commission_rate',value:'10'});
    push('settings',{key:'site_name',value:'BAZAAR ONE'});
    push('settings',{key:'currency',value:'PKR'});
    push('tenants',{name:'BAZAAR ONE Demo',plan:2,status:'active',owner:'Demo Admin'});
    push('tenants',{name:'Glow Marketplace',plan:1,status:'active',owner:'Hina'});
    push('plans',{name:'Starter',price:3999,features:'10 sellers, 200 products, basic reports, standard support',active:true});
    push('plans',{name:'Growth',price:6999,features:'Unlimited sellers, payouts, disputes, advanced reports, priority support',active:true});
    push('plans',{name:'Enterprise',price:10999,features:'Multi branch, API access, audit log, dedicated manager',active:true});
    push('subscriptions',{tenant:1,plan:2,start:'2025-06-01',end:'2025-07-01',status:'active'});
    push('subscriptions',{tenant:2,plan:1,start:'2025-05-01',end:'2025-06-01',status:'active'});
    push('subpayments',{subscription:1,tenant:1,amount:6999,method:'bank transfer',date:'2025-06-01',status:'paid'});
    push('subpayments',{subscription:2,tenant:2,amount:3999,method:'card',date:'2025-05-01',status:'paid'});
    push('auditlog',{time:'2025-06-01 09:00',user:'system',action:'seed',module:'system',detail:'Demo data loaded'});
    /* New visitors start with an empty cart and wishlist. */
    d.carts = d.carts || [];
    d.wishlist = d.wishlist || [];
    return d;
  }

  load();
  return { list, get, all, create, update, remove, cancel, reverse, refOptions, placeOrder, getSetting, exportAll, importAll, reset, fmt, PROTECTED, READONLY };
})();
