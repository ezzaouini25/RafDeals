// Rows of the activity log, for the Activity page and the dashboard

export interface ActivityRow {
  id: number;
  username: string;
  role: string;
  action: string;
  entity_type: string | null;
  entity_id: number | null;
  summary: string | null;
  created_at: string;
}

export default function ActivityList({ rows }: { rows: ActivityRow[] }) {
  return (
    <ul className="border border-slate-200 dark:border-white/10 divide-y divide-slate-200 dark:divide-white/10 bg-white dark:bg-white/5">
      {rows.map((row) => (
        <li key={row.id} className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-3">
          <time className="text-xs text-slate-400 dark:text-white/30 shrink-0 sm:w-40">
            {new Date(row.created_at).toLocaleString()}
          </time>
          <p className="text-sm text-slate-700 dark:text-white/70 min-w-0 break-words">
            <span className="font-semibold text-slate-900 dark:text-white">{row.username || 'Unknown account'}</span>
            {row.role && <span className="text-xs text-slate-400"> ({row.role})</span>} · {row.action}
            {row.entity_type && ` · ${row.entity_type}`}
            {row.entity_id ? ` #${row.entity_id}` : ''}
            {row.summary && ` · ${row.summary}`}
          </p>
        </li>
      ))}
    </ul>
  );
}
