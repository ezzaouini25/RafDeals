'use client';

import { useCallback, useEffect, useState } from 'react';
import { safeMessage } from '@/lib/safe-error';
import Link from 'next/link';
import { Loader2 } from 'lucide-react';
import MigrationNotice from '@/components/admin/MigrationNotice';

interface QueueItem {
  id: number;
  type: 'offer' | 'deal' | 'article';
  title: string;
  editor: string | null;
  created_at: string;
}

const button = 'px-3 py-1.5 text-xs font-bold border transition-colors disabled:opacity-50';

export default function ReviewQueuePage() {
  const [items, setItems] = useState<QueueItem[]>([]);
  const [ready, setReady] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [rejecting, setRejecting] = useState('');
  const [reason, setReason] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/review-queue', { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setReady(data.ready);
      setItems(data.items);
    } catch {
      setError('The review queue could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the data
    load();
  }, [load]);

  const send = async (item: QueueItem, url: string, method: string, body: object) => {
    setBusy(`${item.type}-${item.id}`);
    setError('');
    try {
      const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'That did not work.');
      setRejecting('');
      setReason('');
    } catch (err) {
      setError(safeMessage(err, 'That did not work.'));
    }
    await load();
    setBusy('');
  };

  const review = (item: QueueItem, action: string) =>
    send(item, '/api/admin/review-queue', 'POST', { type: item.type, id: item.id, action, reason });

  const remove = (item: QueueItem) => {
    if (window.confirm(`Delete "${item.title}"? This cannot be undone.`)) {
      send(item, `/api/admin/${item.type}s`, 'DELETE', { id: item.id });
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">Review queue</h1>
        <p className="text-sm text-slate-500 dark:text-white/50">Items editors created that are not published yet.</p>
      </div>

      {error && <p role="alert" className="p-3 border border-rose-500/30 text-sm text-rose-600 dark:text-rose-400">{error}</p>}

      {loading ? (
        <Loader2 size={28} className="animate-spin text-yellow mx-auto" />
      ) : !ready ? (
        <MigrationNotice what="The review queue" />
      ) : items.length === 0 ? (
        <p className="p-6 border border-slate-200 dark:border-white/10 text-sm text-slate-500 dark:text-white/50">
          Nothing is waiting for review.
        </p>
      ) : (
        <ul className="border border-slate-200 dark:border-white/10 divide-y divide-slate-200 dark:divide-white/10 bg-white dark:bg-white/5">
          {items.map((item) => {
            const key = `${item.type}-${item.id}`;
            return (
              <li key={key} className="p-4 space-y-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white break-words">{item.title}</p>
                  <p className="text-xs text-slate-500 dark:text-white/40">
                    {item.type} · by {item.editor ?? 'a deleted account'} · {new Date(item.created_at).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link href={`/admin/${item.type}s/edit/${item.id}`} className={`${button} border-slate-300 dark:border-white/20`}>
                    Open and edit
                  </Link>
                  <button disabled={busy === key} onClick={() => review(item, 'publish')} className={`${button} border-emerald-500 bg-emerald-500 text-white`}>
                    Approve and publish
                  </button>
                  <button disabled={busy === key} onClick={() => review(item, 'approve')} className={`${button} border-emerald-500/40 text-emerald-600 dark:text-emerald-400`}>
                    Approve
                  </button>
                  <button
                    disabled={busy === key}
                    onClick={() => {
                      setRejecting(rejecting === key ? '' : key);
                      setReason('');
                    }}
                    className={`${button} border-amber-500/40 text-amber-600 dark:text-amber-400`}
                  >
                    Reject
                  </button>
                  <button disabled={busy === key} onClick={() => remove(item)} className={`${button} border-rose-500/40 text-rose-600 dark:text-rose-400`}>
                    Delete
                  </button>
                </div>
                {rejecting === key && (
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      maxLength={500}
                      placeholder="Short reason the editor will read"
                      aria-label="Reason for rejecting"
                      className="flex-1 px-3 py-2 text-sm bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10"
                    />
                    <button disabled={busy === key || !reason.trim()} onClick={() => review(item, 'reject')} className={`${button} border-amber-500 bg-amber-500 text-white`}>
                      Send back
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
