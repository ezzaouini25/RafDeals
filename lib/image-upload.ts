import { randomBytes } from 'crypto';
import { put } from '@vercel/blob';
import sharp from 'sharp';

// The one place where an uploaded file is checked and stored.
// The sender never chooses the extension, the content type or the path:
// every accepted file is re-encoded to WebP and gets a name made here.

// SVG is deliberately not in this list: it can carry scripts.
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];

// 4 MB — safe under Vercel's 4.5 MB function limit
const MAX_FILE_SIZE = 4 * 1024 * 1024;

// The only folders that can be written under uploads/
const UPLOAD_FOLDERS = [
  'articles',
  'authors',
  'deals',
  'legal-pages',
  'offers',
  'testimonials',
  'users',
] as const;

export type UploadFolder = (typeof UPLOAD_FOLDERS)[number];

export type StoredImage =
  | { ok: true; url: string; path: string }
  | { ok: false; error: string };

// The declared type comes from the browser and can be faked,
// so also check the file's own signature (magic bytes).
function detectImageType(buffer: Buffer): string | null {
  const ascii = (start: number, end: number) => buffer.toString('latin1', start, end);

  if (ascii(0, 3) === '\xff\xd8\xff') return 'image/jpeg';
  if (ascii(0, 8) === '\x89PNG\r\n\x1a\n') return 'image/png';
  if (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a') return 'image/gif';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';

  // AVIF: an "ftyp" box that names an avif brand (major or compatible)
  if (ascii(4, 8) === 'ftyp') {
    const boxEnd = Math.min(buffer.readUInt32BE(0), buffer.length);
    for (let offset = 8; offset + 4 <= boxEnd; offset += 4) {
      const brand = ascii(offset, offset + 4);
      if (brand === 'avif' || brand === 'avis') return 'image/avif';
    }
  }

  return null;
}

/**
 * Checks a file, re-encodes it to WebP and stores it in uploads/<folder>/.
 * `namePrefix` starts the file name. It must come from server code, never from the request.
 *
 * A rejected file gives { ok: false, error }, and the message can be shown to the sender.
 * A storage failure throws.
 *
 * `url` is the Blob address. `path` is the same file through the /uploads rewrite.
 */
export async function storeImage(
  file: File,
  folder: UploadFolder,
  namePrefix: string,
): Promise<StoredImage> {
  if (!UPLOAD_FOLDERS.includes(folder)) {
    return { ok: false, error: 'Unknown upload folder.' };
  }

  if (!ALLOWED_TYPES.includes(file.type)) {
    return {
      ok: false,
      error: 'File type not allowed. Please upload a JPEG, PNG, WebP, GIF or AVIF image.',
    };
  }

  if (file.size > MAX_FILE_SIZE) {
    return { ok: false, error: 'File too large. Max 4MB allowed.' };
  }

  const buffer = Buffer.from(await file.arrayBuffer());

  if (!detectImageType(buffer)) {
    return { ok: false, error: 'File content is not a valid JPEG, PNG, WebP, GIF or AVIF image.' };
  }

  let webp: Buffer;
  try {
    webp = await sharp(buffer)
      .autoOrient() // phone photos stay the right way up after their metadata is dropped
      .resize({ width: 1200, withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer();
  } catch (error) {
    console.error('Image could not be processed:', error);
    return { ok: false, error: 'The image could not be read. Please try another file.' };
  }

  const filename = `${namePrefix}_${Date.now()}_${randomBytes(4).toString('hex')}.webp`;
  const blob = await put(`uploads/${folder}/${filename}`, webp, {
    access: 'public',
    addRandomSuffix: false,
    contentType: 'image/webp',
  });

  return { ok: true, url: blob.url, path: `/uploads/${folder}/${filename}` };
}
