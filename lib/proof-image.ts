// Payment proof images of testimonials. The row stores the full address of the file in
// Vercel Blob (older rows may hold a path). The address is never written to a log.
import { del } from '@vercel/blob';

// The address to delete, only if it is in the site's own file storage
export function proofAddress(stored: string): string | null {
  const ownHost = process.env.BLOB_STORE_HOST;
  if (!/^https?:\/\//i.test(stored)) return ownHost ? `https://${ownHost}/${stored.replace(/^\/+/, '')}` : null;
  try {
    const { protocol, host, hostname } = new URL(stored);
    const ours = host === ownHost || hostname.endsWith('.blob.vercel-storage.com');
    return protocol === 'https:' && ours ? stored : null;
  } catch {
    return null;
  }
}

// true when the file is gone
export async function deleteProof(stored: string): Promise<boolean> {
  const address = proofAddress(stored);
  if (!address) {
    console.warn('A testimonial proof image is not in the site storage: not deleted');
    return false;
  }
  try {
    await del(address);
    return true;
  } catch (error) {
    // The message of a storage error can quote the address: log its kind only
    console.warn('Could not delete a testimonial proof image:', (error as Error).name);
    return false;
  }
}
