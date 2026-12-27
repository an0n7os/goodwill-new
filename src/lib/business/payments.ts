import {createHmac,createHash,timingSafeEqual,randomUUID} from 'node:crypto';import {getCloudflareContext} from '@opennextjs/cloudflare';import {db} from '../db';import {audit,money,positive,transaction,type Actor} from './shared';import {placeOrderCore,changeOrderCore,type OrderInput} from './orders';import {orderNotification} from './notifications';
function readEnv(name:string):string|undefined{
  if(process.env[name])return process.env[name];
  try{
    const ctx=getCloudflareContext();
    return (ctx?.env as Record<string,string|undefined>|undefined)?.[name];
  }catch{
    return undefined;
  }
}
export function razorpayKeyId(){return readEnv('RAZORPAY_KEY_ID')||'';}
export function razorpayKeySecret(){return readEnv('RAZORPAY_KEY_SECRET')||'';}
export function razorpayWebhookSecret(){return readEnv('RAZORPAY_WEBHOOK_SECRET')||'';}
export type GatewayPayment={id:string;order_id:string;amount:number;currency:string;status:string};
export type GatewayRefund={id:string;payment_id:string;amount:number;status:string};
export interface Gateway {createOrder(amount:number,receipt:string):Promise<{id:string;amount:number;currency:string}>;payment(id:string):Promise<GatewayPayment>;orderPayments(id:string):Promise<GatewayPayment[]>;refund(paymentId:string,amount:number,key:string):Promise<GatewayRefund>;getRefund(id:string):Promise<GatewayRefund>}
export function gatewayConfigured(){
  const key = razorpayKeyId();
  const secret = razorpayKeySecret();
  return Boolean(
    key &&
    secret &&
    (key.startsWith('rzp_test_') || key.startsWith('rzp_live_'))
  );
}
function enabled(){
  if(!gatewayConfigured()) throw Error('Razorpay online payments require RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in environment variables.');
}
function gatewayActor(): Actor {
  const isLive = razorpayKeyId().startsWith('rzp_live_');
  return { id: 'gateway', name: isLive ? 'Razorpay live gateway' : 'Razorpay test gateway', role: 'system' };
}
async function logPaymentIssue(action: string, entityId: string, details: object) {
  await db.auditLog
    .create({
      data: {
        actorId: 'gateway',
        actorName: gatewayActor().name,
        action,
        entityId: entityId || 'payment',
        details: JSON.stringify(details),
      },
    })
    .catch(() => {});
}
async function api<T>(path:string,body?:object,headers?:Record<string,string>):Promise<T>{enabled();const response=await fetch('https://api.razorpay.com/v1/'+path,{method:body?'POST':'GET',headers:{Authorization:'Basic '+Buffer.from(razorpayKeyId()+':'+razorpayKeySecret()).toString('base64'),'Content-Type':'application/json',...headers},body:body?JSON.stringify(body):undefined,cache:'no-store',signal:AbortSignal.timeout(15000)});if(!response.ok)throw Error('Payment provider could not complete the request. Retry the same attempt or contact the shop.');return response.json();}
export const gateway:Gateway={createOrder:(amount,receipt)=>api('orders',{amount,currency:'INR',receipt}),payment:id=>api('payments/'+encodeURIComponent(id)),orderPayments:async id=>(await api<{items:GatewayPayment[]}>('orders/'+encodeURIComponent(id)+'/payments')).items,refund:(id,amount,key)=>api('payments/'+encodeURIComponent(id)+'/refund',{amount},{'X-Refund-Idempotency':key}),getRefund:id=>api('refunds/'+encodeURIComponent(id))};
function equal(a:string,b:string){return /^[a-f0-9]{64}$/i.test(a)&&/^[a-f0-9]{64}$/i.test(b)&&timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'));}
export function validSignature(payload:string,signature:string,secret:string){return equal(signature,createHmac('sha256',secret).update(payload).digest('hex'));}
export function paymentAccess(orderId:string){const secret=process.env.BETTER_AUTH_SECRET||process.env.ADMIN_SESSION_SECRET;if(!secret)throw Error('Account secret is missing.');return createHmac('sha256',secret).update('payment:'+orderId).digest('hex');}
export function assertPaymentAccess(orderId:string,access:string){if(!equal(access,paymentAccess(orderId)))throw Error('Payment session is invalid.');}
export async function initiatePayment(input:OrderInput,accountUserId?:string,provider:Gateway=gateway){enabled();const placed=await placeOrderCore({...input,paymentMethod:'razorpay'},undefined,accountUserId,{online:true});const order=placed.order;if(order.status==='CANCELLED'||['paid','refund_due','refunded','partially_refunded'].includes(order.paymentStatus))throw Error('This order cannot start another payment.');
 const attempt=await transaction(async tx=>{const existing=await tx.paymentAttempt.findUnique({where:{orderId:order.id}});if(existing&&existing.status!=='init_failed')return existing;const data={providerOrderId:'initializing_'+randomUUID(),status:'initializing',amount:Math.round(order.total*100)};return existing?tx.paymentAttempt.update({where:{id:existing.id},data}):tx.paymentAttempt.create({data:{...data,orderId:order.id}});});
 if(attempt.status==='initializing'){const claim=await db.paymentAttempt.updateMany({where:{id:attempt.id,status:'initializing'},data:{status:'creating'}});if(!claim.count)throw Error('Payment is being prepared. Retry shortly.');try{const remote=await provider.createOrder(attempt.amount,order.id.slice(0,40));if(remote.amount!==attempt.amount||remote.currency!=='INR'||!/^order_[A-Za-z0-9]+$/.test(remote.id))throw Error('Payment provider returned mismatched order details.');await db.paymentAttempt.update({where:{id:attempt.id},data:{providerOrderId:remote.id,status:'created'}});await db.order.update({where:{id:order.id},data:{razorpayOrderId:remote.id}});attempt.providerOrderId=remote.id;attempt.status='created';}catch(e){await db.paymentAttempt.update({where:{id:attempt.id},data:{status:'init_failed'}});await logPaymentIssue('payment.init_failed',order.id,{orderNumber:order.orderNumber,error:e instanceof Error?e.message:'Init failed'});throw e;}}
 if(!['created','failed','authorized'].includes(attempt.status))throw Error('Payment is being prepared or already completed. Check your order before retrying.');
 return {orderId:order.id,orderNumber:order.orderNumber,providerOrderId:attempt.providerOrderId,amount:attempt.amount,keyId:razorpayKeyId(),access:paymentAccess(order.id)};
}
export async function reconcilePayment(paymentId:string,provider:Gateway=gateway){
 if(!/^pay_[A-Za-z0-9]+$/.test(paymentId))throw Error('Invalid payment reference.');const payment=await provider.payment(paymentId);const attempt=await db.paymentAttempt.findUnique({where:{providerOrderId:payment.order_id}});if(!attempt||payment.id!==paymentId||payment.amount!==attempt.amount||payment.currency!=='INR')throw Error('Payment does not match the order amount and currency.');
 return transaction(async tx=>{const row=await tx.paymentAttempt.findUniqueOrThrow({where:{id:attempt.id}}),order=await tx.order.findUniqueOrThrow({where:{id:row.orderId}});if(payment.status!=='captured'){const nextStatus=payment.status==='failed'?'failed':'authorized';if(row.status!=='captured')await tx.paymentAttempt.update({where:{id:row.id},data:{status:nextStatus}});if(payment.status==='failed')await audit(tx,gatewayActor(),'payment.failed',order.id,{paymentId:payment.id,orderNumber:order.orderNumber,amount:payment.amount/100});return {paid:row.status==='captured',orderNumber:order.orderNumber};}
 if(row.status==='captured'){if(row.paymentId!==payment.id)throw Error('Another captured payment needs owner reconciliation.');return {paid:true,orderNumber:order.orderNumber};}
 await tx.paymentAttempt.update({where:{id:row.id},data:{status:'captured',paymentId:payment.id}});const late=order.status==='CANCELLED';await tx.order.update({where:{id:order.id},data:{paymentStatus:late?'refund_due':'paid',razorpayPaymentId:payment.id,version:{increment:1}}});await tx.orderEvent.create({data:{orderId:order.id,status:order.status,note:late?'Payment arrived after cancellation. The shop will arrange a refund.':'Online payment confirmed by provider.',actor:'payment provider'}});await audit(tx,gatewayActor(),'payment.captured',order.id,{paymentId:payment.id,orderNumber:order.orderNumber,amount:payment.amount/100,late});return {paid:true,orderNumber:order.orderNumber};});
}
export async function verifyCheckout(input:{orderId:string;access:string;providerOrderId:string;paymentId:string;signature:string},provider:Gateway=gateway){enabled();assertPaymentAccess(input.orderId,input.access);const attempt=await db.paymentAttempt.findUniqueOrThrow({where:{orderId:input.orderId}});if(input.providerOrderId!==attempt.providerOrderId||!validSignature(attempt.providerOrderId+'|'+input.paymentId,input.signature,razorpayKeySecret())){await logPaymentIssue('payment.signature_invalid',input.orderId,{paymentId:input.paymentId});throw Error('Payment signature could not be verified.');}const result=await reconcilePayment(input.paymentId,provider);if(result.paid)await orderNotification(input.orderId,'PAYMENT_CONFIRMED').catch(()=>{});return result;}
export async function handlePaymentWebhook(raw:string,signature:string,provider:Gateway=gateway){enabled();if(!validSignature(raw,signature,razorpayWebhookSecret())){await logPaymentIssue('payment.webhook_invalid_signature','webhook',{});throw Error('Invalid webhook signature.');}const hash=createHash('sha256').update(raw).digest('hex');if(await db.paymentEvent.findUnique({where:{id:hash}}))return;const event=JSON.parse(raw) as {event:string;payload?:{payment?:{entity?:{id?:string}};refund?:{entity?:{id?:string}}}};
 try{
 if(['payment.captured','payment.failed','order.paid'].includes(event.event)){const id=event.payload?.payment?.entity?.id;if(!id)throw Error('Missing payment reference.');await reconcilePayment(id,provider);}
 else if(['refund.processed','refund.failed'].includes(event.event)){const id=event.payload?.refund?.entity?.id;if(!id)throw Error('Missing refund reference.');await reconcileRefund(id,provider);}
 await db.paymentEvent.upsert({where:{id:hash},create:{id:hash,event:event.event},update:{}});
 }catch(e){await logPaymentIssue('payment.webhook_error','webhook',{event:event.event,error:e instanceof Error?e.message:'Webhook error'});throw e;}
}
export async function requestGatewayRefund(input:{orderId:string;returnEntryId?:string;amount:number;requestKey:string},actor:Actor,provider:Gateway=gateway){enabled();if(actor.role!=='owner')throw Error('Only the owner can refund online payments.');positive(input.amount);if(!/^[A-Za-z0-9_-]{16,100}$/.test(input.requestKey))throw Error('Invalid refund attempt.');const amount=Math.round(input.amount*100);
 const intent=await transaction(async tx=>{const old=await tx.paymentRefund.findUnique({where:{requestKey:input.requestKey}});if(old){if(old.orderId!==input.orderId||old.returnEntryId!==(input.returnEntryId||null)||old.amount!==amount)throw Error('Refund retry does not match.');return old;}const order=await tx.order.findUniqueOrThrow({where:{id:input.orderId}}),attempt=await tx.paymentAttempt.findUniqueOrThrow({where:{orderId:order.id}});if(order.paymentMethod!=='razorpay'||attempt.status!=='captured'||!attempt.paymentId)throw Error('A captured online payment is required.');const entry=input.returnEntryId?await tx.returnEntry.findUniqueOrThrow({where:{id:input.returnEntryId}}):null;if(entry&&entry.orderId!==order.id)throw Error('Return belongs to another order.');if(!entry&&order.status!=='CANCELLED')throw Error('Cancel the order or record a return before refunding.');const other=await tx.paymentRefund.aggregate({where:{orderId:order.id,status:{not:'failed'},...(entry?{returnEntryId:entry.id}:{})},_sum:{amount:true}});const entitlement=Math.round((entry?entry.refundDue:order.total)*100);const totalRefunds=await tx.paymentRefund.aggregate({where:{orderId:order.id,status:{not:'failed'}},_sum:{amount:true}});if(amount+(other._sum.amount??0)>entitlement||amount+(totalRefunds._sum.amount??0)>attempt.amount)throw Error('Refund exceeds the remaining entitlement.');return tx.paymentRefund.create({data:{orderId:order.id,returnEntryId:entry?.id,amount,requestKey:input.requestKey}});});
 if(intent.status==='processed')return intent;const attempt=await db.paymentAttempt.findUniqueOrThrow({where:{orderId:input.orderId}});const refund=intent.providerRefundId?await provider.getRefund(intent.providerRefundId):await provider.refund(attempt.paymentId!,intent.amount,intent.requestKey);if(refund.payment_id!==attempt.paymentId||refund.amount!==intent.amount)throw Error('Refund provider returned mismatched details.');await db.paymentRefund.update({where:{id:intent.id},data:{providerRefundId:refund.id}});await reconcileRefund(refund.id,provider);return db.paymentRefund.findUniqueOrThrow({where:{id:intent.id}});
}
export async function reconcileRefund(id:string,provider:Gateway=gateway){const remote=await provider.getRefund(id);return transaction(async tx=>{const row=await tx.paymentRefund.findUnique({where:{providerRefundId:id}});if(!row)throw Error('Refund requires owner reconciliation.');const attempt=await tx.paymentAttempt.findUniqueOrThrow({where:{orderId:row.orderId}});if(remote.id!==id||remote.payment_id!==attempt.paymentId||remote.amount!==row.amount)throw Error('Refund does not match.');if(row.status==='processed')return;if(remote.status!=='processed'){const status=remote.status==='failed'?'failed':'pending';await tx.paymentRefund.update({where:{id:row.id},data:{status}});if(status==='failed')await audit(tx,gatewayActor(),'payment.refund.failed',row.orderId,{refundId:id,amount:row.amount/100});return;}
 await tx.paymentRefund.update({where:{id:row.id},data:{status:'processed'}});if(row.returnEntryId)await tx.returnEntry.update({where:{id:row.returnEntryId},data:{refundPaid:{increment:row.amount/100}}});const order=await tx.order.findUniqueOrThrow({where:{id:row.orderId}});const all=await tx.paymentRefund.aggregate({where:{orderId:order.id,status:'processed'},_sum:{amount:true}});const entries=await tx.returnEntry.findMany({where:{orderId:order.id}});const remaining=order.status==='CANCELLED'?money(order.total-(all._sum.amount??0)/100):money(entries.reduce((s,e)=>s+e.refundDue-e.refundPaid,0));await tx.order.update({where:{id:order.id},data:{paymentStatus:remaining>0?'refund_due':(all._sum.amount??0)>=attempt.amount?'refunded':'partially_refunded',version:{increment:1}}});await audit(tx,gatewayActor(),'payment.refund.processed',order.id,{refundId:id,amount:row.amount/100});});}
export async function abortUnpaidPayment(
  input: { orderId: string; access: string; reason?: string },
  provider: Gateway = gateway
): Promise<{ paid: boolean; cancelled: boolean; orderNumber: string }> {
  assertPaymentAccess(input.orderId, input.access);
  const order = await db.order.findUniqueOrThrow({ where: { id: input.orderId } });
  if (order.paymentMethod !== 'razorpay') return { paid: false, cancelled: false, orderNumber: order.orderNumber };
  if (['paid', 'refund_due', 'refunded', 'partially_refunded'].includes(order.paymentStatus)) {
    return { paid: true, cancelled: false, orderNumber: order.orderNumber };
  }
  const attempt = await db.paymentAttempt.findUnique({ where: { orderId: order.id } });
  if (attempt && /^order_/.test(attempt.providerOrderId) && gatewayConfigured()) {
    try {
      const payments = await provider.orderPayments(attempt.providerOrderId);
      const captured = payments.find((p) => p.status === 'captured');
      if (captured) {
        const res = await reconcilePayment(captured.id, provider);
        return { paid: res.paid, cancelled: false, orderNumber: order.orderNumber };
      }
    } catch {
      // Do not cancel if provider could not be verified safely
      return { paid: false, cancelled: false, orderNumber: order.orderNumber };
    }
  }
  if (order.status === 'PLACED' && order.paymentStatus === 'pending') {
    await changeOrderCore(
      order.id,
      {
        status: 'CANCELLED',
        expectedVersion: order.version,
        note: input.reason || 'Payment was not completed at checkout.',
      },
      { id: 'system', name: 'Checkout payment guard', role: 'owner' }
    );
    await logPaymentIssue('payment.aborted', order.id, {
      orderNumber: order.orderNumber,
      reason: input.reason || 'Dismissed or failed',
    });
    return { paid: false, cancelled: true, orderNumber: order.orderNumber };
  }
  return { paid: false, cancelled: false, orderNumber: order.orderNumber };
}

export async function expireUnpaidPayments(provider:Gateway=gateway){if(!gatewayConfigured())return;const orders=await db.order.findMany({where:{paymentMethod:'razorpay',paymentStatus:'pending',status:'PLACED',createdAt:{lt:new Date(Date.now()-20*60000)}},take:25});for(const order of orders){const attempt=await db.paymentAttempt.findUnique({where:{orderId:order.id}});try{if(attempt&&/^order_/.test(attempt.providerOrderId)){const payments=await provider.orderPayments(attempt.providerOrderId);const captured=payments.find(p=>p.status==='captured');if(captured){await reconcilePayment(captured.id,provider);continue;}}await changeOrderCore(order.id,{status:'CANCELLED',expectedVersion:order.version,note:'Payment was not confirmed within the reservation period.'},{id:'system',name:'Payment reservation timer',role:'owner'});}catch{/* Keep stock reserved until the provider can be checked safely. */}}}
