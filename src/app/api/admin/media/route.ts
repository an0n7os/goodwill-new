import { requireAdmin } from '@/lib/adminGuard';
import { manager } from '@/lib/business/shared';
import { uploadProductImage } from '@/lib/business/media';
import { revalidatePath } from 'next/cache';

export const runtime = 'nodejs';

function isAllowedOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return true; // Same-origin non-CORS fetches may omit Origin
  try {
    const reqOrigin = new URL(request.url).origin;
    if (origin === reqOrigin) return true;
    const configured = process.env.BETTER_AUTH_URL || process.env.URL;
    if (configured && origin === new URL(configured).origin) return true;
    const host = new URL(origin).hostname;
    if (
      host === 'goodwillelectric.in' ||
      host === 'www.goodwillelectric.in' ||
      host.endsWith('.workers.dev') ||
      host === 'localhost' ||
      host === '127.0.0.1'
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  try {
    const actor = await requireAdmin();
    manager(actor);
    if (!isAllowedOrigin(request)) {
      return Response.json({ success: false, error: 'Invalid request origin.' }, { status: 403 });
    }

    const reader = request.body?.getReader();
    if (!reader) throw Error('No file uploaded.');
    const chunks: Uint8Array[] = [];
    let length = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > 9 * 1024 * 1024) {
        await reader.cancel();
        return Response.json({ success: false, error: 'Upload exceeds 8 MB.' }, { status: 413 });
      }
      chunks.push(value);
    }
    const body = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
      body.set(chunk, offset);
      offset += chunk.length;
    }

    const form = await new Request(request.url, {
      method: 'POST',
      headers: { 'content-type': request.headers.get('content-type') || '' },
      body,
    }).formData();

    const productId = String(form.get('productId') || '');
    const fit = form.get('fit') === 'cover' ? 'cover' : 'contain';
    const ratio = form.get('ratio') === 'landscape' ? 'landscape' : 'square';
    const alt = String(form.get('alt') || '');
    const dataUrl = String(form.get('dataUrl') || '').trim();
    const file = form.get('file');

    if (!dataUrl && !(file instanceof File)) throw Error('Select a photo.');

    const image = await uploadProductImage(
      dataUrl
        ? { productId, dataUrl, fit, ratio, alt }
        : { productId, bytes: new Uint8Array(await (file as File).arrayBuffer()), fit, ratio, alt },
      actor
    );

    revalidatePath('/', 'layout');
    return Response.json({ success: true, image });
  } catch (e) {
    console.error('Media upload failed:', e);
    return Response.json(
      {
        success: false,
        error:
          e instanceof Error && !/prisma|database|constraint/i.test(e.message)
            ? e.message
            : 'Could not save photo.',
      },
      { status: 400 }
    );
  }
}
