// The visitor's address, for rate limits and abuse records.
//
// Cloudflare sends it in cf-connecting-ip. Without Cloudflare, use what the
// proxy says. These headers can be forged by someone who calls the *.vercel.app
// address directly, so the site should stay behind Cloudflare, and no address
// here proves who someone is.

const ADDRESS = /^[0-9a-f:.]{2,45}$/i; // the shape of an IPv4 or IPv6 address

export function clientIp(headers: Headers): string {
  const candidates = [
    headers.get('cf-connecting-ip'),
    headers.get('x-real-ip'),
    headers.get('x-forwarded-for')?.split(',')[0],
  ];
  return candidates.map((value) => value?.trim() ?? '').find((value) => ADDRESS.test(value)) ?? 'unknown';
}
