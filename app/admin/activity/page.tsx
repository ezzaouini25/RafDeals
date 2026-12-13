'use client';

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import ActivityList, { type ActivityRow } from '@/components/admin/ActivityList';
import MigrationNotice from '@/components/admin/MigrationNotice';

interface Log {
  ready: boolean;
  rows: ActivityRow[];
  total: number;
  totalPages: number;
  users: { id: number; username: string }[];
  actions: string[];
}

const field = 'px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10';

export default function ActivityPage() {
  const [filter, setFilter] = useState({ days: '90', user: '', action: '', page: 1 });
  const [log, setLog] = useState<Log | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let current = true; // a slower answer to an older filter is dropped
    const query = new URLSearchParams({ days: filter.days, user: filter.user, action: filter.action, page: String(filter.page) });
    fetch(`/api/admin/activity?${query}`, { cache: 'no-store' })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error();
        if (current) {
          setLog(data);
          setError('');
        }
      })
      .catch(() => current && setError('The activity log could not be loaded.'));
    return () => {
      current = false;
    };
  }, [filter]);

  const choose = (change: Partial<typeof filter>) => setFilter({ ...filter, page: 1, ...change });

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">Activity</h1>
        <p className="text-sm text-slate-500 dark:text-white/50">Who did what and when, newest first.</p>
      </div>

      {error && <p role="alert" className="p-3 border border-rose-500/30 text-sm text-rose-600 dark:text-rose-400">{error}</p>}

      {!log ? (
        !error && <Loader2 size={28} className="animate-spin text-yellow mx-auto" />
      ) : !log.ready ? (
        <MigrationNotice what="The activity log" />
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <select aria-label="Period" className={field} value={filter.days} onChange={(e) => choose({ days: e.target.value })}>
              <option value="7">Last 7 days</option>
              <option value="30">Last 30 days</option>
              <option value="90">Last 90 days</option>
              <option value="365">Last 365 days</option>
            </select>
            <select aria-label="User" className={field} value={filter.user} onChange={(e) => choose({ user: e.target.value })}>
              <option value="">All users</option>
              {log.users.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.username}
                </option>
              ))}
            </select>
            <select aria-label="Action" className={field} value={filter.action} onChange={(e) => choose({ action: e.target.value })}>
              <option value="">All actions</option>
              {log.actions.map((action) => (
                <option key={action}>{action}</option>
              ))}
            </select>
          </div>

          {log.rows.length === 0 ? (
            <p className="p-6 border border-slate-200 dark:border-white/10 text-sm text-slate-500 dark:text-white/50">
              Nothing recorded for this choice.
            </p>
          ) : (
            <ActivityList rows={log.rows} />
          )}

          <div className="flex items-center justify-between text-sm text-slate-500">
            <span>
              {log.total} {log.total === 1 ? 'entry' : 'entries'} · page {filter.page} of {log.totalPages}
            </span>
            <span className="flex gap-2">
              <button className={`${field} disabled:opacity-40`} disabled={filter.page <= 1} onClick={() => setFilter({ ...filter, page: filter.page - 1 })}>
                Newer
              </button>
              <button className={`${field} disabled:opacity-40`} disabled={filter.page >= log.totalPages} onClick={() => setFilter({ ...filter, page: filter.page + 1 })}>
                Older
              </button>
            </span>
          </div>
        </>
      )}
    </div>
  );
}
