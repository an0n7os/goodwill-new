"use server";
import {db} from './db';import {requireAdmin,requireOwner} from './adminGuard';import {revalidatePath} from 'next/cache';
import {audit,manager,money,nonnegative,transaction} from './business/shared';
import {receivePurchase,type ReceiptInput} from './business/purchases';import {returnItem,recordReturnRefund} from './business/returns';
import {placeOrderCore,changeOrderCore,type OrderInput} from './business/orders';import {readDeliveryRules,deliveryQuote} from './deliveryPolicy';
import {createDatabaseBackup,listBackups} from './business/backup';
import {businessMessage} from './business/errors';
function refresh(){revalidatePath('/','layout');}
function failure(e:unknown){return {success:false as const,error:businessMessage(e)};}
export async function getDeliveryRules(){return readDeliveryRules();}
export async function getDeliveryQuote(pin:string,subtotal=0,freeCoupon=false){return deliveryQuote(await readDeliveryRules(),pin,subtotal,freeCoupon);}
export async function getCheckoutItems(items:{productId:string;variantId?:string|null;quantity:number}[]){
 if(!Array.isArray(items)||!items.length||items.length>100)return {success:false as const,error:'Cart must contain 1–100 lines.'};
 try{const updated=[];for(const item of items){const p=await db.product.findFirst({where:{id:item.productId,isActive:true},include:{images:{orderBy:{sortOrder:'asc'},take:1},variants:true}});if(!p)throw Error('A cart product is no longer available. Remove it from the cart.');const v=item.variantId?p.variants.find(v=>v.id===item.variantId):null;if(item.variantId&&!v||p.variants.length&&!item.variantId)throw Error('Choose the correct product option.');const stock=v?.stock??p.stock,price=v?.price??p.price;if(!(price>0)||p.trackStock&&stock<item.quantity)throw Error(`${p.name}: only ${stock} ${p.unit} available. Update the cart quantity.`);updated.push({id:v?.id??p.id,productId:p.id,name:p.name,sku:v?.sku??p.sku,unit:p.unit,price,stock: p.trackStock?stock:1000000,gstRate:p.gstRate,image:p.images[0]?.url??'',variantName:v?.name??null});}return {success:true as const,items:updated};}catch(e){return failure(e);}
}
export async function getSalesReport(start:string,end:string){
 const actor=await requireAdmin();manager(actor);const from=new Date(start+'T00:00:00+05:30'),to=new Date(end+'T23:59:59.999+05:30');
 if(Number.isNaN(from.getTime())||Number.isNaN(to.getTime())||to<from||to.getTime()-from.getTime()>366*86400000)throw Error('Choose a valid period of up to one year.');
 const orders=await db.order.findMany({where:{createdAt:{gte:from,lte:to}},select:{id:true,orderNumber:true,createdAt:true,channel:true,status:true,total:true,cashCollected:true,cashRemitted:true,customer:{select:{name:true}}},orderBy:{createdAt:'desc'}});
 const returns=await db.returnEntry.findMany({where:{order:{createdAt:{gte:from,lte:to}}},select:{orderId:true,creditAmount:true,refundPaid:true}});
 const captures=await db.paymentAttempt.findMany({where:{orderId:{in:orders.map(o=>o.id)},status:'captured'},select:{orderId:true,amount:true}});
 const rows=orders.map(o=>{const credits=returns.filter(r=>r.orderId===o.id);const net=o.status==='CANCELLED'?0:money(o.total-credits.reduce((s,r)=>s+r.creditAmount,0));return {orderNumber:o.orderNumber,createdAt:o.createdAt.toISOString(),customer:o.customer.name,channel:o.channel,status:o.status,originalTotal:o.total,netOrderValue:net,cashCollected:o.cashCollected,cashRemitted:o.cashRemitted,itemRefundsPaid:money(credits.reduce((s,r)=>s+r.refundPaid,0)),onlineReceived:(captures.find(p=>p.orderId===o.id)?.amount??0)/100,uncollected:money(Math.max(0,net-o.cashCollected-(captures.find(p=>p.orderId===o.id)?.amount??0)/100))};});
 return {start,end,rows,totals:{orders:rows.length,netOrderValue:money(rows.reduce((s,r)=>s+r.netOrderValue,0)),cashCollected:money(rows.reduce((s,r)=>s+r.cashCollected,0)),uncollected:money(rows.reduce((s,r)=>s+r.uncollected,0))}};
}
export async function saveDeliveryRule(input:{id?:string;name:string;pincodes:string;charge:number;freeAbove:number|null;estimatedDays:number;isActive:boolean}){
 try{const actor=await requireAdmin();manager(actor);if(!input.name.trim()||!input.pincodes.split(',').every(p=>/^\d{6}(-\d{6})?$/.test(p.trim())&&(!p.includes('-')||Number(p.split('-')[0])<=Number(p.split('-')[1]))))throw Error('Enter comma-separated six-digit pincodes or ranges.');nonnegative(input.charge);if(input.freeAbove!==null)nonnegative(input.freeAbove);if(!Number.isInteger(input.estimatedDays)||input.estimatedDays<1||input.estimatedDays>60)throw Error('Delivery days must be 1–60.');
 const saved=await transaction(async tx=>{const data={name:input.name.trim(),pincodes:input.pincodes,charge:input.charge,freeAbove:input.freeAbove,estimatedDays:input.estimatedDays,isActive:input.isActive};const row=input.id?await tx.deliveryZone.update({where:{id:input.id},data}):await tx.deliveryZone.create({data});await audit(tx,actor,'delivery.rule',row.id,data);return row;});refresh();return {success:true as const,id:saved.id};}catch(e){return failure(e);}
}
export async function saveSupplier(input:{name:string;phone?:string;email?:string;address?:string}){
 try{const actor=await requireAdmin();manager(actor);if(!input.name.trim())throw Error('Supplier name is required.');const row=await transaction(async tx=>{const s=await tx.supplier.create({data:{name:input.name.trim(),phone:input.phone?.trim(),email:input.email?.trim(),address:input.address?.trim()}});await audit(tx,actor,'supplier.create',s.id,{name:s.name});return s;});refresh();return {success:true as const,id:row.id};}catch(e){return failure(e);}
}
export async function receivePurchaseAction(input:ReceiptInput){try{const row=await receivePurchase(input,await requireAdmin());refresh();return {success:true as const,id:row.id};}catch(e){return failure(e);}}
export async function recordReturnAction(input:Parameters<typeof returnItem>[0]){try{const row=await returnItem(input,await requireAdmin());refresh();return {success:true as const,id:row.id};}catch(e){return failure(e);}}
export async function recordRefundAction(id:string,amount:number){try{await recordReturnRefund(id,amount,await requireAdmin());refresh();return {success:true as const};}catch(e){return failure(e);}}
export async function counterSaleAction(input:OrderInput){try{const row=await placeOrderCore({...input,deliveryType:'pickup',paymentMethod:'cod'},await requireAdmin());refresh();return {success:true as const,id:row.order.id,orderNumber:row.order.orderNumber};}catch(e){return failure(e);}}
export async function saveBarcode(productId:string,barcode:string){try{const actor=await requireAdmin();manager(actor);if(barcode&&!/^[A-Za-z0-9_.-]{3,80}$/.test(barcode))throw Error('Use a 3–80 character barcode.');await transaction(async tx=>{await tx.product.update({where:{id:productId},data:{barcode:barcode||null}});await audit(tx,actor,'barcode.update',productId,{barcode});});refresh();return {success:true as const};}catch(e){return failure(e);}}
export async function settlePurchase(id:string,paid:number){try{const actor=await requireAdmin();manager(actor);nonnegative(paid);await transaction(async tx=>{const p=await tx.purchase.findUniqueOrThrow({where:{id}});if(paid<p.paid||paid>p.total)throw Error('Paid total cannot decrease or exceed the bill.');await tx.purchase.update({where:{id},data:{paid:money(paid)}});await audit(tx,actor,'purchase.payment',id,{paid});});refresh();return {success:true as const};}catch(e){return failure(e);}}
export async function collectOrderCash(id:string,cashCollected:number,cashRemitted?:number){try{await changeOrderCore(id,{cashCollected,cashRemitted},await requireAdmin());refresh();return {success:true as const};}catch(e){return failure(e);}}
export async function cancellationRefund(id:string,amount:number){try{const actor=await requireOwner();await transaction(async tx=>{const o=await tx.order.findUniqueOrThrow({where:{id}});if(o.paymentMethod==='razorpay')throw Error('Use the online refund workflow.');if(o.status!=='CANCELLED'||o.paymentStatus!=='refund_due')throw Error('No cancellation refund is pending.');const paid=o.cashCollected||o.total;if(money(amount)!==money(paid))throw Error('Cancellation refund must match the received payment.');const changed=await tx.order.updateMany({where:{id,version:o.version},data:{paymentStatus:'refunded',version:{increment:1}}});if(!changed.count)throw Error('Order changed. Refresh.');await audit(tx,actor,'cancellation.refund',id,{amount});});refresh();return {success:true as const};}catch(e){return failure(e);}}
export async function getOperations(){
 const actor=await requireAdmin();
 const privileged=['owner','manager'].includes(actor.role);
 const [rawProducts,orders,zones,customers,services]=await Promise.all([
  db.product.findMany({select:{id:true,name:true,sku:true,barcode:true,unit:true,stock:true,damagedStock:true,price:true,costPrice:privileged,isActive:true,variants:{select:{id:true,name:true,stock:true,price:true,sku:true}}},orderBy:{name:'asc'}}),
  db.order.findMany({include:{customer:{select:{name:true,phone:true}},items:true},orderBy:{createdAt:'desc'},take:200}),
  readDeliveryRules(),
  db.customer.findMany({select:{id:true,name:true,phone:true,email:true,tier:true},orderBy:{name:'asc'},take:200}),
  db.serviceRequest.findMany({orderBy:{createdAt:'desc'},take:100})
 ]);
 const [suppliers,purchases,returns,movements,logs]=privileged?await Promise.all([db.supplier.findMany({orderBy:{name:'asc'}}),db.purchase.findMany({include:{supplier:true,items:true},orderBy:{createdAt:'desc'},take:100}),db.returnEntry.findMany({orderBy:{createdAt:'desc'},take:100}),db.stockMovement.findMany({include:{product:{select:{name:true,unit:true}}},orderBy:{createdAt:'desc'},take:100}),db.auditLog.findMany({orderBy:{createdAt:'desc'},take:100})]):[[],[],[],[],[]];
 const [purchaseTotals,cashTotals,refundTotals]=privileged?await Promise.all([db.purchase.aggregate({_sum:{total:true,paid:true}}),db.order.aggregate({_sum:{cashCollected:true,cashRemitted:true}}),db.returnEntry.aggregate({_sum:{refundDue:true,refundPaid:true}})]):[null,null,null];
 const stockValue=privileged?money(rawProducts.reduce((s,p)=>s+(p.variants.length?p.variants.reduce((v,i)=>v+i.stock,0):p.stock)*(Number((p as {costPrice?:number|null}).costPrice??0)),0)):0;
 const products=rawProducts.map(({costPrice: _unused,...rest})=>{void _unused;return rest;});
 const backups=actor.role==='owner'?await listBackups():[];
 return {actor,products,orders,zones,customers,services,suppliers,purchases,returns,movements,logs,backups,summary:{stockValue,supplierDue:money((purchaseTotals?._sum.total??0)-(purchaseTotals?._sum.paid??0)),cashInTransit:money((cashTotals?._sum.cashCollected??0)-(cashTotals?._sum.cashRemitted??0)),refundDue:money((refundTotals?._sum.refundDue??0)-(refundTotals?._sum.refundPaid??0))}};
}
export async function createBackupAction(){try{const actor=await requireOwner();const saved=await createDatabaseBackup();await db.auditLog.create({data:{actorId:actor.id,actorName:actor.name,action:'backup.manual',entityId:saved.name,details:JSON.stringify({bytes:saved.size})}});refresh();return {success:true as const,name:saved.name};}catch(e){return failure(e);}}
export async function saveCustomerAction(input:{id?:string;name:string;phone:string;email?:string;tier:string}){
 try{const actor=await requireAdmin();if(!input.name.trim()||!/^\d{10}$/.test(input.phone)||!['retail','contractor','wholesale'].includes(input.tier))throw Error('Enter name, 10-digit phone and a valid customer tier.');if(input.email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email))throw Error('Enter a valid email.');
 const row=await transaction(async tx=>{const data={name:input.name.trim(),phone:input.phone,email:input.email?.trim()||null,tier:input.tier};const c=input.id?await tx.customer.update({where:{id:input.id},data}):await tx.customer.create({data});await audit(tx,actor,'customer.save',c.id,{name:c.name,phone:c.phone});return c;});refresh();return {success:true as const,id:row.id};}catch(e){return failure(e);}
}

export async function updateServiceRequest(id:string,status:string,assignedTo:string){try{const actor=await requireAdmin();if(!['new','contacted','scheduled','completed'].includes(status))throw Error('Invalid service stage.');await transaction(async tx=>{await tx.serviceRequest.update({where:{id},data:{status,assignedTo:assignedTo.trim().slice(0,120)||null}});await audit(tx,actor,'service.update',id,{status,assignedTo});});refresh();return {success:true as const};}catch(e){return failure(e);}}
