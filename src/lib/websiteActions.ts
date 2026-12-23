'use server';
import {db} from './db';import {requireAdmin,requireOwner} from './adminGuard';import {manager,audit,transaction} from './business/shared';import {revalidatePath} from 'next/cache';import {businessMessage} from './business/errors';import {reorderImages} from './business/media';import {createQuotation,acceptQuotation,convertQuotation,emailQuotation,quoteLink,type QuoteInput} from './business/quotations';import {sendNotification,orderNotification} from './business/notifications';import {prepareRecoveryCopy,mirrorBackup,restoreMirroredBundle} from './business/restore';import {listBackups,createDatabaseBackup} from './business/backup';import {testSite} from './site';
const refresh=()=>revalidatePath('/','layout');const failure=(e:unknown)=>({success:false as const,error:businessMessage(e)});
export async function getWebsiteTools(section?: string) {
  const actor = await requireAdmin();
  manager(actor);
  const needProducts = !section || section === 'Quotations';
  const needQuotes = !section || section === 'Quotations';
  const needPayments = actor.role === 'owner' && (!section || section === 'Online payments');
  const needNotifications = actor.role === 'owner' && (!section || section === 'Notifications');
  const needBackups = actor.role === 'owner' && (!section || section === 'Recovery & launch');
  const needErrors = !section || section === 'Recovery & launch';
  const needAuditLogs = actor.role === 'owner' && (!section || section === 'Recovery & launch');
  const [products, quotes, enquiries, errors, paymentOrders, refunds, notifications, backups, auditLogs, logNotifications] = await Promise.all([
    needProducts
      ? db.product.findMany({
          include: { images: { orderBy: { sortOrder: 'asc' }, take: 1 }, variants: true },
          omit: { costPrice: true },
          orderBy: { name: 'asc' },
        })
      : Promise.resolve([]),
    needQuotes
      ? db.quotation.findMany({ include: { items: true }, orderBy: { createdAt: 'desc' }, take: 100 })
      : Promise.resolve([]),
    needQuotes
      ? db.bulkEnquiry.findMany({ orderBy: { createdAt: 'desc' }, take: 100 })
      : Promise.resolve([]),
    needErrors
      ? db.siteError.findMany({ orderBy: { createdAt: 'desc' }, take: 50 })
      : Promise.resolve([]),
    needPayments
      ? db.order.findMany({
          where: { paymentMethod: 'razorpay' },
          include: { items: true, returnEntries: true },
          orderBy: { createdAt: 'desc' },
          take: 100,
        })
      : Promise.resolve([]),
    needPayments
      ? db.paymentRefund.findMany({ orderBy: { createdAt: 'desc' }, take: 100 })
      : Promise.resolve([]),
    needNotifications
      ? db.notification.findMany({ orderBy: { createdAt: 'desc' }, take: 100 })
      : Promise.resolve([]),
    needBackups ? listBackups() : Promise.resolve([]),
    needAuditLogs
      ? db.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 50 })
      : Promise.resolve([]),
    needAuditLogs
      ? db.notification.findMany({
          orderBy: { createdAt: 'desc' },
          take: 50,
          select: {
            id: true,
            recipient: true,
            subject: true,
            status: true,
            attempts: true,
            lastError: true,
            sentAt: true,
            createdAt: true,
          },
        })
      : Promise.resolve([]),
  ]);
  return {
    actor,
    products,
    paymentOrders,
    refunds,
    auditLogs,
    logNotifications,
    quotes: quotes.map((q) => ({
      id: q.id,
      number: q.number,
      name: q.name,
      total: q.total,
      status: q.status,
      validUntil: q.validUntil,
      email: q.email,
      orderId: q.orderId,
      link: quoteLink(q.id),
    })),
    enquiries,
    errors,
    notifications: notifications.map((n) => ({ ...n, html: testSite() ? n.html : '' })),
    backups,
    test: testSite(),
    readiness: {
      email: Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL),
      google: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) && !testSite(),
      mirror: Boolean(process.env.GOODWILL_BACKUP_MIRROR_DIR && process.env.GOODWILL_BACKUP_ENCRYPTION_KEY),
      paymentTest: Boolean(
        process.env.RAZORPAY_KEY_ID?.startsWith('rzp_test_') &&
          process.env.RAZORPAY_KEY_SECRET &&
          process.env.RAZORPAY_WEBHOOK_SECRET
      ),
      paymentLive: Boolean(
        process.env.RAZORPAY_KEY_ID?.startsWith('rzp_live_') &&
          process.env.RAZORPAY_KEY_SECRET &&
          process.env.RAZORPAY_WEBHOOK_SECRET
      ),
      paymentKeys: Boolean(
        (process.env.RAZORPAY_KEY_ID?.startsWith('rzp_test_') ||
          process.env.RAZORPAY_KEY_ID?.startsWith('rzp_live_')) &&
          process.env.RAZORPAY_KEY_SECRET
      ),
      paymentWebhook: Boolean(process.env.RAZORPAY_WEBHOOK_SECRET),
      paymentMode: process.env.RAZORPAY_KEY_ID?.startsWith('rzp_live_')
        ? ('live' as const)
        : process.env.RAZORPAY_KEY_ID?.startsWith('rzp_test_')
        ? ('test' as const)
        : ('unconfigured' as const),
      publicUrl: Boolean((process.env.BETTER_AUTH_URL || process.env.URL || '').startsWith('https://')),
    },
  };
}
export async function saveProductDetails(input:{id:string;specifications:string;metaTitle:string;metaDesc:string}){try{const actor=await requireAdmin();manager(actor);const entries=input.specifications.split('\n').filter(l=>l.trim()).map(line=>{const colon=line.indexOf(':');if(colon<1)throw Error('Use one specification per line: Name: Value.');const key=line.slice(0,colon).trim(),value=line.slice(colon+1).trim();if(key.length>80||!value||value.length>500)throw Error('Check specification names and values.');return [key,value];});if(entries.length>50||new Set(entries.map(([k])=>k.toLowerCase())).size!==entries.length)throw Error('Use up to 50 unique specifications.');await transaction(async tx=>{await tx.product.update({where:{id:input.id},data:{specs:JSON.stringify(Object.fromEntries(entries)),metaTitle:input.metaTitle.trim().slice(0,120)||null,metaDesc:input.metaDesc.trim().slice(0,320)||null}});await audit(tx,actor,'product.details',input.id,{specificationCount:entries.length});});refresh();return {success:true as const};}catch(e){return failure(e);}}
export async function arrangeProductImages(productId:string,ids:string[]){try{await reorderImages(productId,ids,await requireAdmin());refresh();return {success:true as const};}catch(e){return failure(e);}}
export async function unlinkProductImage(id:string){try{const actor=await requireAdmin();manager(actor);await transaction(async tx=>{const image=await tx.productImage.delete({where:{id}});await audit(tx,actor,'product.image.unlink',image.productId,{image});});refresh();return {success:true as const};}catch(e){return failure(e);}}
export async function createQuoteAction(input:QuoteInput){try{const q=await createQuotation(input,await requireAdmin());refresh();return {success:true as const,id:q.id,link:quoteLink(q.id)};}catch(e){return failure(e);}}
export async function acceptQuoteAction(token:string){try{await acceptQuotation(token);refresh();return {success:true as const};}catch(e){return failure(e);}}
export async function convertQuoteAction(id:string){try{const order=await convertQuotation(id,await requireAdmin());await orderNotification(order.id,'PLACED').catch(()=>{});refresh();return {success:true as const,number:order.orderNumber};}catch(e){return failure(e);}}
export async function sendQuoteAction(id:string){try{manager(await requireAdmin());await emailQuotation(id);refresh();return {success:true as const};}catch(e){return failure(e);}}
export async function retryNotification(id:string){try{await requireOwner();const result=await sendNotification(id);refresh();return result.sent?{success:true as const}:{success:false as const,error:result.reason||'Could not send notification.'};}catch(e){return failure(e);}}
export async function prepareRecoveryAction(name:string){try{const actor=await requireOwner();const result=await prepareRecoveryCopy(name);await db.auditLog.create({data:{actorId:actor.id,actorName:actor.name,action:'backup.restore.verified',entityId:result.name,details:JSON.stringify(result)}});return {success:true as const,...result};}catch(e){return failure(e);}}
export async function makeBackupAction(){try{const actor=await requireOwner();const saved=await createDatabaseBackup();const mirrored=await mirrorBackup(saved.name);await db.auditLog.create({data:{actorId:actor.id,actorName:actor.name,action:'backup.manual',entityId:saved.name,details:JSON.stringify({bytes:saved.size,mirrored:mirrored.copied})}});refresh();return {success:true as const};}catch(e){return failure(e);}}
export async function getSystemLogs(){try{await requireOwner();const [auditLogs,errors,notifications]=await Promise.all([db.auditLog.findMany({orderBy:{createdAt:'desc'},take:50}),db.siteError.findMany({orderBy:{createdAt:'desc'},take:50}),db.notification.findMany({orderBy:{createdAt:'desc'},take:50,select:{id:true,recipient:true,subject:true,status:true,attempts:true,lastError:true,sentAt:true,createdAt:true}})]);return {success:true as const,auditLogs,errors,notifications};}catch(e){return failure(e);}}

export async function resolveSiteError(id:string){try{const actor=await requireAdmin();manager(actor);await db.siteError.update({where:{id},data:{resolved:true}});refresh();return {success:true as const};}catch(e){return failure(e);}}

export async function rehearseMirrorRecovery(name:string){try{const actor=await requireOwner();const result=await restoreMirroredBundle(name);await db.auditLog.create({data:{actorId:actor.id,actorName:actor.name,action:'backup.mirror.restore.verified',entityId:result.directory,details:JSON.stringify(result)}});return {success:true as const,...result};}catch(e){return failure(e);}}
