// Uploaded pictures are saved as WebP, at most 1200px wide (lib/image-upload.ts), so they are
// served as they are. Set this to false to send them through /_next/image again.
export const SERVE_UPLOADS_UNOPTIMIZED = true;

// Only WebP files under /uploads: an older JPEG or PNG upload is still optimized.
export function isUploadedWebp(src: unknown): boolean {
  return typeof src === 'string' && /^\/uploads\/[^?#]+\.webp$/i.test(src);
}

export function skipsOptimizer(src: unknown): boolean {
  return SERVE_UPLOADS_UNOPTIMIZED && isUploadedWebp(src);
}
