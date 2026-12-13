// An editor's dashboard: the items they created, with their status. Read-only.

export interface MyItem {
  id: number;
  type: 'offer' | 'deal' | 'article';
  title: string;
  is_active: number | boolean;
  review_status: string;
  review_note: string | null;
  created_at: string;
}

export function itemStatus(item: Pick<MyItem, 'is_active' | 'review_status' | 'review_note'>) {
  if (item.is_active) return { label: 'Published', style: 'text-emerald-600 dark:text-emerald-400 border-emerald-500/30' };
  if (item.review_status === 'pending') return { label: 'Waiting for review', style: 'text-amber-600 dark:text-amber-400 border-amber-500/30' };
  if (item.review_status === 'draft' && item.review_note) return { label: 'Returned', style: 'text-rose-600 dark:text-rose-400 border-rose-500/30' };
  if (item.review_status === 'approved') return { label: 'Approved, not published', style: 'text-blue-600 dark:text-blue-400 border-blue-500/30' };
  return { label: 'Draft', style: 'text-slate-500 border-slate-500/30' };
}

export default function MyItems({ items }: { items: MyItem[] }) {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">My items</h1>
        <p className="text-sm text-slate-500 dark:text-white/50">
          What you create is saved unpublished. An owner or admin reviews it.
        </p>
      </div>
      {items.length === 0 ? (
        <p className="p-6 border border-slate-200 dark:border-white/10 text-sm text-slate-500 dark:text-white/50">
          You have not created anything yet.
        </p>
      ) : (
        <ul className="border border-slate-200 dark:border-white/10 divide-y divide-slate-200 dark:divide-white/10 bg-white dark:bg-white/5">
          {items.map((item) => {
            const status = itemStatus(item);
            return (
              <li key={`${item.type}-${item.id}`} className="p-4 flex flex-col sm:flex-row sm:items-start gap-2 justify-between">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white break-words">{item.title}</p>
                  <p className="text-xs text-slate-500 dark:text-white/40">
                    {item.type} · created {new Date(item.created_at).toLocaleDateString()}
                  </p>
                  {!item.is_active && item.review_note && (
                    <p className="mt-1 text-xs text-rose-600 dark:text-rose-400 break-words">Reason: {item.review_note}</p>
                  )}
                </div>
                <span className={`self-start shrink-0 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider border ${status.style}`}>
                  {status.label}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
