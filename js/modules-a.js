/* Module definitions: marketplace side (used by the tenant dashboard). */
window.MODS = [
  {id:'sellers',title:'Sellers',group:'Marketplace',prefix:'SEL',fields:[
    {name:'name',label:'Seller name',type:'text',req:1},
    {name:'email',label:'Email',type:'email',req:1},
    {name:'phone',label:'Phone',type:'text',req:1},
    {name:'status',label:'Status',type:'select',opts:['active','pending','suspended'],def:'active'},
    {name:'joined',label:'Joined',type:'date',req:1}]},
  {id:'verifications',title:'Seller verification',group:'Marketplace',prefix:'VER',fields:[
    {name:'seller',label:'Seller',type:'ref',ref:'sellers',refLabel:'name',req:1},
    {name:'doc',label:'Document type',type:'select',opts:['CNIC','Business license','NTN'],req:1},
    {name:'doc_number',label:'Document number',type:'text',req:1},
    {name:'status',label:'Status',type:'select',opts:['pending','approved','rejected'],def:'pending'},
    {name:'notes',label:'Notes',type:'textarea'}]},
  {id:'shops',title:'Seller shops',group:'Marketplace',prefix:'SHP',fields:[
    {name:'seller',label:'Seller',type:'ref',ref:'sellers',refLabel:'name',req:1},
    {name:'name',label:'Shop name',type:'text',req:1},
    {name:'city',label:'City',type:'text',req:1},
    {name:'description',label:'Description',type:'text'},
    {name:'rating',label:'Rating',type:'number',step:'0.1',req:1}]},
  {id:'products',title:'Products',group:'Marketplace',prefix:'PRD',fields:[
    {name:'shop',label:'Shop',type:'ref',ref:'shops',refLabel:'name',req:1},
    {name:'seller',label:'Seller',type:'ref',ref:'sellers',refLabel:'name',req:1},
    {name:'name',label:'Product name',type:'text',req:1},
    {name:'category',label:'Category',type:'ref',ref:'categories',refLabel:'name',req:1},
    {name:'brand',label:'Brand',type:'ref',ref:'brands',refLabel:'name',req:1},
    {name:'price',label:'Price (PKR)',type:'money',req:1},
    {name:'description',label:'Description',type:'textarea'},
    {name:'status',label:'Status',type:'select',opts:['active','hidden','draft'],def:'active'}]},
  {id:'variants',title:'Variants',group:'Marketplace',prefix:'VAR',fields:[
    {name:'product',label:'Product',type:'ref',ref:'products',refLabel:'name',req:1},
    {name:'sku',label:'SKU',type:'text',req:1},
    {name:'name',label:'Variant name',type:'text',req:1},
    {name:'price',label:'Price (PKR)',type:'money',req:1}]},
  {id:'categories',title:'Categories',group:'Marketplace',prefix:'CAT',fields:[
    {name:'name',label:'Category name',type:'text',req:1},
    {name:'parent',label:'Parent category',type:'text'}]},
  {id:'brands',title:'Brands',group:'Marketplace',prefix:'BRD',fields:[
    {name:'name',label:'Brand name',type:'text',req:1},
    {name:'country',label:'Country',type:'text',req:1}]},
  {id:'inventory',title:'Inventory',group:'Marketplace',prefix:'INV',fields:[
    {name:'variant',label:'Variant',type:'ref',ref:'variants',refLabel:'sku',req:1},
    {name:'branch',label:'Branch',type:'ref',ref:'branches',refLabel:'name',req:1},
    {name:'stock',label:'Stock',type:'number',req:1},
    {name:'reorder',label:'Reorder level',type:'number',req:1}]},
  {id:'buyers',title:'Buyers',group:'Customers',prefix:'BUY',fields:[
    {name:'name',label:'Buyer name',type:'text',req:1},
    {name:'email',label:'Email',type:'email',req:1},
    {name:'phone',label:'Phone',type:'text',req:1},
    {name:'joined',label:'Joined',type:'date',req:1}]},
  {id:'addresses',title:'Addresses',group:'Customers',prefix:'ADR',fields:[
    {name:'buyer',label:'Buyer',type:'ref',ref:'buyers',refLabel:'name',req:1},
    {name:'label',label:'Label',type:'text',req:1},
    {name:'line1',label:'Address line',type:'text',req:1},
    {name:'city',label:'City',type:'text',req:1},
    {name:'phone',label:'Phone',type:'text',req:1}]},
  {id:'wishlist',title:'Wishlist',group:'Customers',prefix:'WSH',fields:[
    {name:'buyer',label:'Buyer',type:'ref',ref:'buyers',refLabel:'name',req:1},
    {name:'product',label:'Product',type:'ref',ref:'products',refLabel:'name',req:1},
    {name:'added',label:'Added',type:'date',req:1}]},
  {id:'carts',title:'Cart',group:'Customers',prefix:'CRT',fields:[
    {name:'buyer',label:'Buyer',type:'ref',ref:'buyers',refLabel:'name',req:1},
    {name:'product',label:'Product',type:'ref',ref:'products',refLabel:'name',req:1},
    {name:'variant',label:'Variant',type:'ref',ref:'variants',refLabel:'sku',req:1},
    {name:'qty',label:'Quantity',type:'number',req:1}]},
  {id:'reviews',title:'Reviews and questions',group:'Customers',prefix:'REV',fields:[
    {name:'product',label:'Product',type:'ref',ref:'products',refLabel:'name',req:1},
    {name:'buyer',label:'Buyer',type:'ref',ref:'buyers',refLabel:'name',req:1},
    {name:'type',label:'Type',type:'select',opts:['review','question'],req:1},
    {name:'rating',label:'Rating',type:'number',step:'1'},
    {name:'comment',label:'Comment',type:'textarea',req:1},
    {name:'status',label:'Status',type:'select',opts:['pending','approved','rejected'],def:'pending'}]},
  {id:'messages',title:'Contact messages',group:'Customers',prefix:'MSG',fields:[
    {name:'name',label:'Name',type:'text',req:1},
    {name:'email',label:'Email',type:'email',req:1},
    {name:'subject',label:'Subject',type:'text',req:1},
    {name:'body',label:'Message',type:'textarea',req:1},
    {name:'status',label:'Status',type:'select',opts:['new','replied','closed'],def:'new'}]},
  {id:'notifications',title:'Notifications',group:'Customers',prefix:'NTF',fields:[
    {name:'user',label:'User',type:'text',req:1},
    {name:'title',label:'Title',type:'text',req:1},
    {name:'body',label:'Body',type:'text',req:1},
    {name:'read',label:'Read',type:'select',opts:['false','true'],def:'false'}]},
  {id:'disputes',title:'Disputes',group:'Operations',prefix:'DSP',fields:[
    {name:'order',label:'Order',type:'ref',ref:'orders',refLabel:'order_no',req:1},
    {name:'buyer',label:'Buyer',type:'ref',ref:'buyers',refLabel:'name',req:1},
    {name:'reason',label:'Reason',type:'text',req:1},
    {name:'status',label:'Status',type:'select',opts:['open','resolved','rejected'],def:'open'},
    {name:'opened',label:'Opened',type:'date',req:1}]}
];
window.modById = function(id){ return window.MODS.find(m => m.id === id) || null; };