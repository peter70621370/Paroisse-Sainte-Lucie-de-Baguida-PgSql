import { randomUUID } from 'node:crypto';
import path from 'node:path';
import sharp from 'sharp';
import { fileTypeFromBuffer } from 'file-type';
import decodeHeic from 'heic-decode';
import { HttpError } from '../utils/errors.js';
import type { Storage } from './storage.js';

// Photos d'iPhone (HEIC/HEIF) : décodées à part, puis converties en WebP comme les autres images.
const HEIC_TYPES = new Set(['image/heic', 'image/heif', 'image/heic-sequence', 'image/heif-sequence']);
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', ...HEIC_TYPES]);

export type StoredFile = { storagePath: string; mimeType: string; size: number; filename: string };

export const thumbPathOf = (storagePath: string) =>
  storagePath.endsWith('.webp') ? storagePath.replace(/\.webp$/, '.thumb.webp') : null;

function cleanName(name: string, forceExt?: string) {
  const base = path.basename(name).replace(/[^\w.\- ()àâäéèêëîïôöùûüç]/gi, '_').slice(0, 200) || 'fichier';
  return forceExt ? base.replace(/\.[^.]*$/, '') + forceExt : base;
}

/**
 * Vérifie le vrai type du fichier (octets), optimise les images en WebP et l'enregistre (disque ou Vercel Blob).
 * `at` : emplacement d'un fichier déjà connu de la base, à réécrire à l'identique (fichier disparu du disque).
 */
export async function storeUpload(storage: Storage, buffer: Buffer, originalName: string, at?: string): Promise<StoredFile> {
  const type = await fileTypeFromBuffer(buffer);
  if (!type || (!IMAGE_TYPES.has(type.mime) && type.mime !== 'application/pdf')) {
    throw new HttpError(415, 'Type de fichier non autorisé (images JPG, PNG, WebP, GIF, HEIC, AVIF ou PDF uniquement)');
  }

  const now = new Date();
  const dir = at ? path.posix.dirname(at) : `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const id = at ? path.posix.basename(at).replace(/\.[^.]*$/, '') : randomUUID();

  if (type.mime === 'application/pdf') {
    const storagePath = `${dir}/${id}.pdf`;
    await storage.save(storagePath, buffer, 'application/pdf');
    return { storagePath, mimeType: 'application/pdf', size: buffer.length, filename: cleanName(originalName) };
  }

  const animated = type.mime === 'image/gif';
  let main: Buffer;
  let thumb: Buffer;
  try {
    let source: (opts?: { animated?: boolean }) => sharp.Sharp;
    if (HEIC_TYPES.has(type.mime)) {
      // Première image du fichier, déjà tournée dans le bon sens par le décodeur (pas de .rotate()).
      const img = await decodeHeic({ buffer });
      const raw = Buffer.from(img.data.buffer, img.data.byteOffset, img.data.byteLength);
      source = () => sharp(raw, { raw: { width: img.width, height: img.height, channels: 4 } });
    } else {
      source = (opts) => sharp(buffer, opts).rotate();
    }
    main = await source({ animated })
      .resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
    thumb = await source()
      .resize({ width: 400, height: 400, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 75 })
      .toBuffer();
  } catch {
    throw new HttpError(422, 'Image illisible ou corrompue');
  }

  const storagePath = `${dir}/${id}.webp`;
  await storage.save(storagePath, main, 'image/webp');
  await storage.save(thumbPathOf(storagePath)!, thumb, 'image/webp');
  return { storagePath, mimeType: 'image/webp', size: main.length, filename: cleanName(originalName, '.webp') };
}

export async function removeStoredFiles(storage: Storage, storagePath: string) {
  await storage.remove([storagePath, thumbPathOf(storagePath)].filter((f): f is string => !!f));
}
