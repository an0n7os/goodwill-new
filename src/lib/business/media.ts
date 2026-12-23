import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { db } from '../db';
import { audit, manager, transaction, type Actor } from './shared';

const MAX_DATA_URL_LENGTH = 3 * 1024 * 1024; // ~2.2 MB binary image max

export function mediaPath(name: string) {
  if (!/^[a-f0-9-]{36}\.webp$/.test(name)) throw Error('Invalid media name.');
  return path.resolve('.media', name);
}

function sniffImageMime(bytes: Uint8Array): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

async function saveImageRecord(productId: string, url: string, alt: string, actor: Actor) {
  return transaction(async (tx) => {
    const last = await tx.productImage.aggregate({
      where: { productId },
      _max: { sortOrder: true },
    });
    const image = await tx.productImage.create({
      data: {
        productId,
        url,
        alt: alt.trim().slice(0, 160),
        sortOrder: (last._max.sortOrder ?? -1) + 1,
      },
    });
    await audit(tx, actor, 'product.image.upload', productId, { imageId: image.id });
    return image;
  });
}

export async function uploadProductImage(
  input: {
    productId: string;
    bytes?: Uint8Array;
    dataUrl?: string;
    fit: 'contain' | 'cover';
    ratio: 'square' | 'landscape';
    alt: string;
  },
  actor: Actor
) {
  manager(actor);
  await db.product.findUniqueOrThrow({ where: { id: input.productId }, select: { id: true } });

  // Serverless-safe path: store client-compressed WebP/JPEG/PNG data URL directly in PostgreSQL
  // (works permanently on Cloudflare Workers AND local dev without native sharp or ephemeral disk).
  if (input.dataUrl) {
    if (!/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(input.dataUrl)) {
      throw Error('Upload a valid JPG, PNG or WebP photo.');
    }
    if (input.dataUrl.length > MAX_DATA_URL_LENGTH) {
      throw Error('Photo is too large after compression. Use a smaller image.');
    }
    return saveImageRecord(input.productId, input.dataUrl, input.alt, actor);
  }

  const bytes = input.bytes;
  if (!bytes || bytes.length === 0) throw Error('Select a photo first.');
  if (bytes.length > 8 * 1024 * 1024) throw Error('Use an image smaller than 8 MB.');

  const mime = sniffImageMime(bytes);
  if (!mime) throw Error('Upload a JPG, PNG or WebP photo.');

  // On serverless PostgreSQL (Cloudflare Workers), store directly as a base64 data URL
  const isPostgres = (process.env.DATABASE_URL || '').startsWith('postgres');
  if (!isPostgres) {
    try {
      const sharp = (await import('sharp')).default;
      const processor = sharp(bytes, { limitInputPixels: 24000000, animated: false });
      const name = randomUUID() + '.webp';
      const target = mediaPath(name);
      const url = '/api/media/' + name;
      await fs.mkdir(path.dirname(target), { recursive: true });
      await processor
        .rotate()
        .resize({
          width: 1200,
          height: input.ratio === 'landscape' ? 900 : 1200,
          fit: input.fit === 'cover' ? 'cover' : 'contain',
          background: '#ffffff',
          withoutEnlargement: false,
        })
        .webp({ quality: 88 })
        .toFile(target);
      try {
        return await saveImageRecord(input.productId, url, input.alt, actor);
      } catch (e) {
        await fs.unlink(target).catch(() => {});
        throw e;
      }
    } catch {
      // Fall through to data URL storage if sharp or filesystem is unavailable
    }
  }

  if (bytes.length > 2 * 1024 * 1024) {
    throw Error('Use an image smaller than 2 MB (or upload through the admin form so it auto-compresses).');
  }
  const dataUrl = `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`;
  return saveImageRecord(input.productId, dataUrl, input.alt, actor);
}

export async function reorderImages(productId: string, ids: string[], actor: Actor) {
  manager(actor);
  await transaction(async (tx) => {
    const current = await tx.productImage.findMany({ where: { productId }, select: { id: true } });
    if (ids.length !== current.length || new Set(ids).size !== ids.length || !current.every((i) => ids.includes(i.id)))
      throw Error('Gallery changed. Refresh first.');
    for (const [sortOrder, id] of ids.entries()) await tx.productImage.update({ where: { id }, data: { sortOrder } });
    await audit(tx, actor, 'product.images.order', productId, { ids });
  });
}
