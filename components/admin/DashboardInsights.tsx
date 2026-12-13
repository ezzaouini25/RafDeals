import Link from 'next/link';
import ActivityList, { type ActivityRow } from '@/components/admin/ActivityList';
import MigrationNotice from '@/components/admin/MigrationNotice';
import type { Day, Period, RankedItem, Traffic } from '@/lib/dashboard-data';

// What is waiting, traffic for the last 7 and 30 days, the top ten lists and the latest
// actions. Every number comes from lib/dashboard-data.ts.

const BOX = 'rounded-none border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900';
const TITLE = 'text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white';
const EMPTY = 'text-xs font-medium text-slate-400';

export interface Waiting {
  items: number | null;
  reviews: number | null;
  testimonials: number | null;
  comments: number | null;
  messages: number | null;
}

export function WaitingPanel({ waiting }: { waiting: Waiting }) {
  const entries = [
    { label: 'Items to review', count: waiting.items, href: '/admin/review-queue' },
    { label: 'Reviews waiting', count: waiting.reviews, href: '/admin/members' },
    { label: 'Testimonials waiting', count: waiting.testimonials, href: '/admin/members' },
    { label: 'Comments waiting', count: waiting.comments, href: '/admin/members' },
    { label: 'Unread messages', count: waiting.messages, href: '/admin/contacts' },
  ].filter((entry) => entry.count !== null);

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {entries.map((entry) => (
        <Link key={entry.label} href={entry.href} className={`${BOX} hover:border-slate-400`}>
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">{entry.label}</p>
          <p className={`mt-1 text-2xl font-black ${entry.count ? 'text-amber-600 dark:text-amber-400' : 'text-slate-900 dark:text-white'}`}>
            {entry.count!.toLocaleString()}
          </p>
        </Link>
      ))}
    </div>
  );
}

function Trend({ days, pick, label, color }: { days: Day[]; pick: 'views' | 'clicks'; label: string; color: string }) {
  const values = days.map((day) => day[pick]);
  const max = Math.max(...values);
  if (!max) return <p className={`${EMPTY} flex h-14 items-center`}>No {label} recorded.</p>;

  const step = 300 / values.length;
  const points = values.map((value, i) => `${(i + 0.5) * step},${56 - (value / max) * 52}`).join(' ');

  return (
    <svg viewBox="0 0 300 60" preserveAspectRatio="none" className="h-14 w-full" role="img" aria-label={`${label} per day, highest ${max}`}>
      <line x1="0" y1="56" x2="300" y2="56" className="stroke-slate-200 dark:stroke-slate-700" vectorEffect="non-scaling-stroke" />
      <polyline points={points} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      {days.map((day, i) => (
        <rect key={day.date} x={i * step} y="0" width={step} height="60" fill="transparent">
          <title>{`${day.date}: ${day[pick]} ${label}`}</title>
        </rect>
      ))}
    </svg>
  );
}

function PeriodCard({ title, period, days }: { title: string; period: Period; days: Day[] }) {
  const figure = (label: string, value: string) => (
    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
      {label} <span className="ml-1 text-xl font-black normal-case text-slate-900 dark:text-white">{value}</span>
    </p>
  );

  return (
    <section className={BOX}>
      <h2 className={TITLE}>{title}</h2>
      <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="min-w-0">
          {figure('Views', period.views.toLocaleString())}
          <Trend days={days} pick="views" label="views" color="#3b82f6" />
        </div>
        <div className="min-w-0">
          {figure('Clicks', period.clicks.toLocaleString())}
          <Trend days={days} pick="clicks" label="clicks" color="#d97706" />
        </div>
      </div>
      <div className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-800">
        {figure('Click-through rate', period.clickRate === null ? '—' : `${period.clickRate}%`)}
        <p className={EMPTY}>Clicks per 100 views of offers and deals (articles have no click button).</p>
      </div>
    </section>
  );
}

export function TrafficPanel({ traffic }: { traffic: Traffic | null }) {
  if (!traffic) return <p className={`${BOX} ${EMPTY}`}>Daily statistics are not available, so only totals are shown.</p>;

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <PeriodCard title="Last 7 days" period={traffic.last7} days={traffic.days.slice(-7)} />
      <PeriodCard title="Last 30 days" period={traffic.last30} days={traffic.days} />
    </div>
  );
}

function ItemList({ title, items, show, empty }: { title: string; items: RankedItem[]; show?: 'views' | 'clicks'; empty: string }) {
  return (
    <section className={`${BOX} min-w-0`}>
      <h2 className={TITLE}>{title}</h2>
      {items.length === 0 ? (
        <p className={`${EMPTY} mt-3`}>{empty}</p>
      ) : (
        <ol className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
          {items.map((item, index) => (
            <li key={`${item.kind}-${item.id}`}>
              <Link href={`/admin/${item.kind}s/edit/${item.id}`} className="flex items-baseline gap-2 py-1.5 text-xs hover:text-amber-500">
                <span className="w-5 shrink-0 font-black text-slate-400">{index + 1}</span>
                <span className="min-w-0 flex-1 truncate font-semibold text-slate-800 dark:text-slate-200">{item.title}</span>
                <span className="shrink-0 text-[10px] uppercase text-slate-400">{item.kind}</span>
                {show && <span className="shrink-0 font-black tabular-nums text-slate-900 dark:text-white">{item[show].toLocaleString()}</span>}
              </Link>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function TopTenPanel({ traffic }: { traffic: Traffic | null }) {
  if (!traffic) return null;
  const { total, items } = traffic.quiet;

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
      <ItemList title="Top 10 by views, 30 days" items={traffic.topViews} show="views" empty="No views recorded in the last 30 days." />
      <ItemList title="Top 10 by clicks, 30 days" items={traffic.topClicks} show="clicks" empty="No clicks recorded in the last 30 days." />
      <ItemList
        title={`No views in 30 days (${total})`}
        items={items}
        empty="Every published item was viewed in the last 30 days."
      />
    </div>
  );
}

export function RecentActivity({ activity }: { activity: { ready: boolean; rows: ActivityRow[] } | null }) {
  if (!activity) return null;

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className={TITLE}>Latest actions</h2>
        <Link href="/admin/activity" className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
          Full log
        </Link>
      </div>
      {!activity.ready ? (
        <MigrationNotice what="The activity log" />
      ) : activity.rows.length === 0 ? (
        <p className={`${BOX} ${EMPTY}`}>Nothing has been recorded yet.</p>
      ) : (
        <ActivityList rows={activity.rows} />
      )}
    </section>
  );
}
