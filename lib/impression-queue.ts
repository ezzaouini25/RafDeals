// Collects the sponsor impressions of every slot on the page and sends them in one beacon.
const WAIT_MS = 1000;
const MAX_PER_REQUEST = 20;

let pending: number[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

export function flushImpressions() {
  if (timer) clearTimeout(timer);
  timer = null;
  while (pending.length > 0) {
    const sponsorIds = pending.splice(0, MAX_PER_REQUEST);
    navigator.sendBeacon?.('/api/public/sponsor/impression', JSON.stringify({ sponsorIds }));
  }
}

export function queueImpression(sponsorId: number) {
  pending.push(sponsorId);
  timer ??= setTimeout(flushImpressions, WAIT_MS);
}

if (typeof window !== 'undefined') window.addEventListener('pagehide', flushImpressions);
