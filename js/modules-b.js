/* Module definitions: commerce and platform modules. */
window.MODS_EXTRA = [
  {id:'orders',title:'Orders',group:'Commerce',prefix:'ORD',protected:true,fields:[
    {name:'order_no',label:'Order number',type:'text',req:1},
    {name:'buyer',label:'Buyer',type:'ref',ref:'buyers',refLabel:'name',req:1},
    {name:'address',label:'Address',type:'ref',ref:'addresses',refLabel:'label',req:1},
    {name:'date',label:'Date',type:'date',req:1},
    {name:'total',label:'Total (PKR)',type:'money',req:1},
    {name:'discount',label:'Discount (PKR)',type:'money'},
    {name:'status',label:'Status',type:'select',opts:['paid','shipped','delivered','cancelled'],req:1},
    {name:'note',label:'Note',type:'textarea'}]},
  {id:'shipments',title:'Shipments',group:'Commerce',prefix:'SHP',fields:[
    {name:'order',label:'Order',type:'ref',ref:'orders',refLabel:'order_no',req:1},
    {name:'carrier',label:'Carrier',type:'text',req:1},
    {name:'tracking',label:'Tracking number',type:'text',req:1},
    {name:'status',label:'Status',type:'select',opts:['pending','in transit','delivered','returned'],req:1}]},
  {id:'tracking',title:'Order tracking',group:'Commerce',prefix:'TRK',fields:[
    {name:'shipment',label:'Shipment',type:'ref',ref:'shipments',refLabel:'tracking',req:1},
    {name:'event',label:'Event',type:'text',req:1},
    {name:'time',label:'Time',type:'date',req:1},
    {name:'status',label:'Status',type:'select',opts:['pending','in transit','delivered'],req:1}]},
  {id:'returns',title:'Returns',group:'Commerce',prefix:'RET',protected:true,fields:[
    {name:'order',label:'Order',type:'ref',ref:'orders',refLabel:'order_no',req:1},
    {name:'buyer',label:'Buyer',type:'ref',ref:'buyers',refLabel:'name',req:1},
    {name:'reason',label:'Reason',type:'text',req:1},
    {name:'status',label:'Status',type:'select',opts:['requested','approved','rejected'],def:'requested'},
    {name:'date',label:'Date',type:'date',req:1}]},
  {id:'refunds',title:'Refunds',group:'Commerce',prefix:'RFD',protected:true,fields:[
    {name:'order',label:'Order',type:'ref',ref:'orders',refLabel:'order_no',req:1},
    {name:'return',label:'Return',type:'ref',ref:'returns',refLabel:'reason',req:1},
    {name:'amount',label:'Amount (PKR)',type:'money',req:1},
    {name:'status',label:'Status',type:'select',opts:['pending','paid','rejected'],def:'pending'},
    {name:'date',label:'Date',type:'date',req:1}]},
  {id:'coupons',title:'Coupons',group:'Commerce',prefix:'CPN',fields:[
    {name:'code',label:'Code',type:'text',req:1},
    {name:'percent',label:'Percent off',type:'number',req:1},
    {name:'max_discount',label:'Max discount (PKR)',type:'money',req:1},
    {name:'valid_till',label:'Valid till',type:'date',req:1},
    {name:'active',label:'Active',type:'select',opts:['true','false'],def:'true'}]},
  {id:'commissions',title:'Commissions',group:'Money',prefix:'COM',protected:true,fields:[
    {name:'order',label:'Order',type:'ref',ref:'orders',refLabel:'order_no',req:1},
    {name:'seller',label:'Seller',type:'ref',ref:'sellers',refLabel:'name',req:1},
    {name:'rate',label:'Rate %',type:'number',req:1},
    {name:'amount',label:'Amount (PKR)',type:'money',req:1},
    {name:'status',label:'Status',type:'select',opts:['payable','paid','cancelled'],def:'payable'}]},
  {id:'payouts',title:'Seller payouts',group:'Money',prefix:'PAY',protected:true,fields:[
    {name:'seller',label:'Seller',type:'ref',ref:'sellers',refLabel:'name',req:1},
    {name:'period',label:'Period',type:'text',req:1},
    {name:'amount',label:'Amount (PKR)',type:'money',req:1},
    {name:'status',label:'Status',type:'select',opts:['pending','paid','reversed'],def:'pending'}]},
  {id:'users',title:'Users and roles',group:'Platform',prefix:'USR',fields:[
    {name:'name',label:'Name',type:'text',req:1},
    {name:'email',label:'Email',type:'email',req:1},
    {name:'role',label:'Role',type:'select',opts:['admin','seller','buyer','delivery','superadmin'],req:1},
    {name:'active',label:'Active',type:'select',opts:['true','false'],def:'true'}]},
  {id:'branches',title:'Branches',group:'Platform',prefix:'BRN',fields:[
    {name:'name',label:'Branch name',type:'text',req:1},
    {name:'city',label:'City',type:'text',req:1},
    {name:'phone',label:'Phone',type:'text',req:1},
    {name:'manager',label:'Manager',type:'text',req:1}]},
  {id:'settings',title:'Settings',group:'Platform',prefix:'SET',fields:[
    {name:'key',label:'Key',type:'text',req:1},
    {name:'value',label:'Value',type:'text',req:1}]},
  {id:'auditlog',title:'Audit log',group:'Platform',prefix:'LOG',readonly:true,fields:[
    {name:'time',label:'Time',type:'text'},
    {name:'user',label:'User',type:'text'},
    {name:'action',label:'Action',type:'text'},
    {name:'module',label:'Module',type:'text'},
    {name:'detail',label:'Detail',type:'text'}]},
  {id:'tenants',title:'Tenants',group:'Platform',prefix:'TNT',fields:[
    {name:'name',label:'Tenant name',type:'text',req:1},
    {name:'plan',label:'Plan',type:'ref',ref:'plans',refLabel:'name',req:1},
    {name:'owner',label:'Owner',type:'text',req:1},
    {name:'status',label:'Status',type:'select',opts:['active','suspended','cancelled'],def:'active'}]},
  {id:'plans',title:'Plans',group:'Platform',prefix:'PLN',fields:[
    {name:'name',label:'Plan name',type:'text',req:1},
    {name:'price',label:'Price (PKR)',type:'money',req:1},
    {name:'features',label:'Features',type:'text',req:1},
    {name:'active',label:'Active',type:'select',opts:['true','false'],def:'true'}]},
  {id:'subscriptions',title:'Subscriptions',group:'Platform',prefix:'SUB',protected:true,fields:[
    {name:'tenant',label:'Tenant',type:'ref',ref:'tenants',refLabel:'name',req:1},
    {name:'plan',label:'Plan',type:'ref',ref:'plans',refLabel:'name',req:1},
    {name:'start',label:'Start',type:'date',req:1},
    {name:'end',label:'End',type:'date',req:1},
    {name:'status',label:'Status',type:'select',opts:['active','cancelled','expired'],def:'active'}]},
  {id:'subpayments',title:'Subscription payments',group:'Platform',prefix:'SBP',protected:true,fields:[
    {name:'subscription',label:'Subscription',type:'ref',ref:'subscriptions',refLabel:'id',req:1},
    {name:'tenant',label:'Tenant',type:'ref',ref:'tenants',refLabel:'name',req:1},
    {name:'amount',label:'Amount (PKR)',type:'money',req:1},
    {name:'method',label:'Method',type:'select',opts:['bank transfer','card'],req:1},
    {name:'date',label:'Date',type:'date',req:1},
    {name:'status',label:'Status',type:'select',opts:['paid','refunded','cancelled'],def:'paid'}]}
];
window.MODS = window.MODS.concat(window.MODS_EXTRA);