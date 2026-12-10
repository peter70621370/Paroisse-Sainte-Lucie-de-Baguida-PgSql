import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStorage, type Storage } from '../src/services/storage.js';
import { storeUpload } from '../src/services/media.js';

// Photos d'iPhone (HEIC) et AVIF : acceptées et converties en WebP comme les autres images (sans base de données).
describe('envoi de photos HEIC et AVIF', () => {
  let dir: string;
  let storage: Storage;

  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'heic-'));
    storage = createStorage({ uploadDir: dir });
  });

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it.each([
    ['photo-iphone.heic', 'IMG_0001.HEIC', 320, 240],
    ['photo.avif', 'photo.avif', 640, 480],
  ])('%s devient une image WebP et sa miniature', async (fixture, name, width, height) => {
    const buffer = await readFile(path.join(import.meta.dirname, 'fixtures', fixture));
    const stored = await storeUpload(storage, buffer, name);

    expect(stored.mimeType).toBe('image/webp');
    expect(stored.filename).toMatch(/\.webp$/);
    const main = await sharp(await readFile(path.join(dir, stored.storagePath))).metadata();
    expect([main.format, main.width, main.height]).toEqual(['webp', width, height]);
    const thumb = await sharp(await readFile(path.join(dir, stored.storagePath.replace(/\.webp$/, '.thumb.webp')))).metadata();
    expect(thumb.format).toBe('webp');
  });

  it('un faux fichier HEIC est refusé proprement', async () => {
    const fake = Buffer.concat([(await readFile(path.join(import.meta.dirname, 'fixtures', 'photo-iphone.heic'))).subarray(0, 200), Buffer.alloc(500)]);
    await expect(storeUpload(storage, fake, 'casse.heic')).rejects.toMatchObject({ statusCode: expect.any(Number) });
  });
});
