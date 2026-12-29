/* Data layer: single place to swap localStorage for a real API later. */
const DB = (() => {
  const KEY = 'mp_db_v5';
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
    push('verifications',{seller:1,doc:'CNIC',doc_number:'35201-XXXXXXX-1',status:'approved',notes:'Documents clear'});
    push('verifications',{seller:2,doc:'CNIC',doc_number:'35201-XXXXXXX-2',status:'approved',notes:'Documents clear'});
    push('verifications',{seller:3,doc:'CNIC',doc_number:'35201-XXXXXXX-3',status:'pending',notes:'Waiting for review'});
    push('verifications',{seller:4,doc:'Business license',doc_number:'BL-0099',status:'pending',notes:'Under review'});
    push('shops',{seller:1,name:'Sara Home Store',city:'Lahore',description:'Bakeware, kitchen appliances and cookware',rating:4.6});
    push('shops',{seller:2,name:'Ahmed Traders',city:'Karachi',description:'Home, dining and living essentials',rating:4.2});
    push('shops',{seller:3,name:'Hina Collection',city:'Islamabad',description:'Fashion, footwear and accessories',rating:4.8});
    push('shops',{seller:4,name:'Kashif Tech',city:'Multan',description:'Electronics, audio and mobile accessories',rating:4.0});
    push('categories',{name:'Home & Kitchen',parent:''});
    push('categories',{name:'Electronics',parent:''});
    push('categories',{name:'Fashion',parent:''});
    push('categories',{name:'Bakeware',parent:'Home & Kitchen'});
    push('categories',{name:'Mobile Accessories',parent:'Electronics'});
    push('categories',{name:'Footwear',parent:'Fashion'});
    push('categories',{name:'Kitchen Appliances',parent:'Home & Kitchen'});
    push('categories',{name:'Audio',parent:'Electronics'});
    push('categories',{name:'Home Living',parent:''});
    push('brands',{name:'Bakelover',country:'Pakistan'});
    push('brands',{name:'Soundmax',country:'Pakistan'});
    push('brands',{name:'UrbanStep',country:'Pakistan'});
    push('brands',{name:'Glow',country:'Pakistan'});
    push('brands',{name:'Techfirst',country:'Pakistan'});
    push('brands',{name:'HomeNest',country:'Pakistan'});
    push('brands',{name:'Threadora',country:'Pakistan'});
    push('products',{shop:1,name:'Nonstick Baking Tray',category:4,brand:1,seller:1,price:1450,oldPrice:2900,description:'36cm carbon-steel tray with nonstick coating for even browning',status:'active',image:'https://static.sinsay.com/media/catalog/product/4/7/471HG-90X-052-1-1199372.jpg'});
    push('products',{shop:1,name:'Silicone Cupcake Mould',category:4,brand:1,seller:1,price:890,oldPrice:1490,description:'Food-grade silicone, 12 cups, oven safe with flexible release',status:'active',image:'https://shop.fatdaddios.com/cdn/shop/files/SMF-023_01_fatdaddios.jpg?v=1701294582&width=1680'});
    push('products',{shop:2,name:'Stainless Kettle 2L',category:1,brand:6,seller:2,price:2350,oldPrice:3620,description:'2L stainless steel stovetop kettle with whistle cap, gas safe',status:'active',image:'https://cdn.ecommercedns.uk/files/4/228484/5/48297465/hw784-03.jpg'});
    push('products',{shop:2,name:'Bamboo Cutting Board',category:1,brand:6,seller:2,price:1100,oldPrice:1580,description:'Large natural bamboo board, knife-friendly and easy to clean',status:'active',image:'https://m.media-amazon.com/images/I/712It-lpzFL.jpg'});
    push('products',{shop:4,name:'Wireless Earbuds S20',category:8,brand:2,seller:4,price:3200,oldPrice:5820,description:'Bluetooth 5.3, clear calls, up to 20 hours with charging case',status:'active',image:'https://i.ebayimg.com/images/g/BDkAAOSw1Tdk4APG/s-l1600.jpg'});
    push('products',{shop:4,name:'65W USB-C Charger',category:5,brand:5,seller:4,price:2600,oldPrice:3470,description:'65W GaN fast charger, USB-C, charges phones and laptops',status:'active',image:'https://flierdevelopers.com/wp-content/uploads/2019/05/pd-fast-charger-interchangeable-plug-1.jpg'});
    push('products',{shop:3,name:'Men Running Shoes',category:6,brand:3,seller:3,price:4200,oldPrice:6780,description:'Lightweight mesh upper, cushioned sole for daily runs',status:'active',image:'https://www.procur.in/api/uploads/products/20260905/ac6c073d-d68a-4dfb-bdc2-951bfeb82d4b.png'});
    push('products',{shop:3,name:'Cotton T-Shirt Pack',category:3,brand:7,seller:3,price:1800,oldPrice:3600,description:'Pack of 2, 100% combed cotton, regular fit',status:'active',image:'https://image.hm.com/assets/hm/2b/b6/2bb6e6df04d9a9cfdd881ca24905f2891f5cae49.jpg'});
    push('products',{shop:1,name:'Electric Hand Mixer',category:7,brand:6,seller:1,price:4500,oldPrice:6620,description:'5 speeds plus turbo, stainless steel beaters and dough hooks',status:'active',image:'https://n.nordstrommedia.com/it/d26410be-b5d3-4735-bd9b-9ef184017c15.jpeg'});
    push('products',{shop:2,name:'Ceramic Dinner Set 16pc',category:1,brand:6,seller:2,price:6800,oldPrice:11730,description:'16-piece ceramic set, service for 4, chip-resistant glaze',status:'active',image:'https://img.kwcdn.com/product/fancy/3ea4d502-09fa-4f9e-90da-3789aa499f06.jpg'});
    push('products',{shop:1,name:'Nonstick Frying Pan 28cm',category:1,brand:6,seller:1,price:2950,oldPrice:4100,description:'28cm nonstick pan, induction ready, cool-touch handle',status:'active',image:'https://cdn.leroymerlin.com.br/products/frigideira_expert_pro_32cm_4_l_brinox_32_x_6_cm_4_l_null_1567325675_2fa4_original.png'});
    push('products',{shop:4,name:'Bluetooth Speaker Mini',category:8,brand:2,seller:4,price:5400,oldPrice:10800,description:'Compact Bluetooth speaker, deep bass, 12h playtime, splash proof',status:'active',image:'https://assets.dc-onesource.com/5/5/552d2c315963f24bd3cc785c07360d6b.jpg'});
    push('products',{shop:4,name:'Smart Watch Fit',category:2,brand:5,seller:4,price:7900,oldPrice:12160,description:'Heart-rate and sleep tracking, 7-day battery, water resistant',status:'active',image:'https://ajg.im/img/produtos/3/E_09316-3.webp'});
    push('products',{shop:4,name:'Braided USB-C Cable 2m',category:5,brand:5,seller:4,price:950,oldPrice:1190,description:'2m nylon-braided USB-C cable, 60W fast charging',status:'active',image:'https://goods-photos.static1-sima-land.com/items/8158890/3/700-nw.jpg'});
    push('products',{shop:4,name:'Aluminium Phone Stand',category:5,brand:5,seller:4,price:1250,oldPrice:1790,description:'Adjustable aluminium desk stand, foldable, fits all phones',status:'active',image:'https://m.media-amazon.com/images/I/71GSmGz1DZL.jpg'});
    push('products',{shop:3,name:'Women Leather Handbag',category:3,brand:7,seller:3,price:3800,oldPrice:6910,description:'Tote style, zip closure, inner pocket, fits daily essentials',status:'active',image:'https://ae01.alicdn.com/kf/HTB1n_3TNFXXXXbIXpXXq6xXFXXX4/Luxury-Womens-Leather-Tote-Handbags-Fashion-Vintage-Tote-Shoulder-Bag-Popular-Best-Designer-Handbags-Outlet.jpg'});
    push('products',{shop:3,name:'Men Denim Jacket',category:3,brand:7,seller:3,price:5600,oldPrice:7470,description:'Classic fit washed blue denim, button front, chest pockets',status:'active',image:'https://www.urbanofashion.com/cdn/shop/files/jakt-denim-mblue-2.jpg?v=1761624546'});
    push('products',{shop:2,name:'Sports Water Bottle 1L',category:1,brand:6,seller:2,price:850,oldPrice:1420,description:'1L BPA-free sports bottle, leak-proof flip cap',status:'active',image:'https://p.globalsources.com/IMAGES/PDT/B5788680928/Reusable-Sports-Water-Bottle.jpg'});
    push('products',{shop:2,name:'LED Desk Lamp',category:9,brand:4,seller:2,price:3200,oldPrice:4780,description:'LED desk lamp, 3 light modes, flexible arm, USB powered',status:'active',image:'https://www.zenlap.eu/media/catalog/product/cache/355dd5a7371ce9532e422822703fc608/l/a/lam-mullight-01.jpg'});
    push('products',{shop:4,name:'Wireless Mouse',category:2,brand:5,seller:4,price:2100,oldPrice:4200,description:'2.4GHz wireless mouse, silent clicks, ergonomic shape',status:'active',image:'https://www.sdelki.ru/proposal_photos/13544649/original.jpg'});
    push('products',{shop:1,name:'Digital Air Fryer 4L',category:7,brand:6,seller:1,price:12500,oldPrice:24040,description:'4L digital air fryer, oil-free cooking, touch panel, dishwasher-safe basket',status:'active',image:'https://i.ebayimg.com/images/g/M34AAOSwNipkiTBa/s-l1200.jpg'});
    push('products',{shop:4,name:'Noise Cancelling Headphones',category:8,brand:2,seller:4,price:8900,oldPrice:13910,description:'Active noise cancelling, 40h battery, Bluetooth 5.3, foldable',status:'active',image:'https://p.globalsources.com/IMAGES/PDT/B6082984560/anc-headphone.jpg'});
    push('products',{shop:3,name:'Men Casual Sneakers',category:6,brand:3,seller:3,price:4800,oldPrice:6860,description:'Breathable knit upper, cushioned sole, everyday comfort',status:'active',image:'https://imagescdn.pantaloons.com/img/app/product/1/1196703-25178315.jpg'});
    push('products',{shop:2,name:'Cotton Bed Sheet Set',category:9,brand:4,seller:2,price:3400,oldPrice:6080,description:'Soft cotton bed sheet set with 2 pillow covers, fade resistant',status:'active',image:'https://m.media-amazon.com/images/I/41k9C+ZxlaL._SL500_.jpg'});
    const variants = [
      [1,'TRAY-36','36cm',1450],[2,'MOULD-12','12 cups',890],
      [3,'KET-2L','2 Litre',2350],[4,'BOARD-L','Large',1100],
      [5,'S20-BLK','Black',3200],[5,'S20-WHT','White',3200],
      [6,'CHG-65W','65W',2600],[7,'SHOE-M42','Size 42',4200],
      [7,'SHOE-M43','Size 43',4200],[8,'TEE-M','Medium',1800],[8,'TEE-L','Large',1800],
      [9,'MIX-5S','5 Speed',4500],[10,'DIN-WHT','White',6800],[10,'DIN-BLK','Black',6800],
      [11,'PAN-28','28cm',2950],[12,'SPK-BLK','Black',5400],[12,'SPK-RED','Red',5400],
      [13,'WATCH-FIT','Black strap',7900],[14,'CAB-1M','1 metre',750],[14,'CAB-2M','2 metre',950],
      [15,'STAND-ALU','Silver',1250],[16,'BAG-BRN','Brown',3800],[16,'BAG-BLK','Black',3800],
      [17,'JKT-M','Medium',5600],[17,'JKT-L','Large',5600],[18,'BOT-1L','1 Litre',850],
      [19,'LAMP-LED','White light',3200],[20,'MSE-BLK','Black',2100],[20,'MSE-WHT','White',2100],
      [21,'FRY-4L','4 Litre',12500],[21,'FRY-55L','5.5 Litre',14900],
      [22,'ANC-BLK','Black',8900],[22,'ANC-WHT','White',8900],
      [23,'SNK-42','Size 42',4800],[23,'SNK-43','Size 43',4800],
      [24,'SHT-SGL','Single',3400],[24,'SHT-DBL','Double',4600]
    ];
    variants.forEach(v => push('variants',{product:v[0],sku:v[1],name:v[2],price:v[3]}));
    for (let i=1;i<=37;i++) push('inventory',{variant:i,branch:i%2?1:2,stock:20+i,reorder:5});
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
    push('orders',{order_no:'ORD-00003',buyer:3,address:3,date:'2025-06-12 09:15',status:'shipped',total:4200,discount:0,items:[{variant:8,product:7,name:'Size 42',qty:1,price:4200}],commission_id:3,note:''});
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
    push('plans',{name:'Starter',price:3999,features:'10 sellers, 200 products, basic reports, standard support'});
  push('plans',{name:'Growth',price:6999,features:'Unlimited sellers, payouts, disputes, advanced reports, priority support'});
  push('plans',{name:'Enterprise',price:10999,features:'Multi branch, API access, audit log, dedicated manager'});
    push('subscriptions',{tenant:1,plan:2,start:'2025-06-01',end:'2025-07-01',status:'active'});
    push('subscriptions',{tenant:2,plan:1,start:'2025-05-01',end:'2025-06-01',status:'active'});
    push('subpayments',{subscription:1,amount:6999,method:'Bank transfer',status:'paid',date:'2026-12-01'});
  push('subpayments',{subscription:2,amount:3999,method:'Card',status:'paid',date:'2026-12-03'});
    push('auditlog',{time:'2025-06-01 09:00',user:'system',action:'seed',module:'system',detail:'Demo data loaded'});
    /* New visitors start with an empty cart and wishlist. */
    d.carts = d.carts || [];
    d.wishlist = d.wishlist || [];
    return d;
  }

  load();
  return { list, get, all, create, update, remove, cancel, reverse, refOptions, placeOrder, getSetting, exportAll, importAll, reset, fmt, PROTECTED, READONLY };
})();