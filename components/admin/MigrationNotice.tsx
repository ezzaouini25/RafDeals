// Shown by the pages that need the tables or columns of the roles migration
export default function MigrationNotice({ what }: { what: string }) {
  return (
    <p className="p-4 border border-amber-500/30 bg-amber-500/10 text-sm text-amber-700 dark:text-amber-300">
      {what} needs a database update: run the migration first
      (docs/migrations/2026-12-roles-audit-stats.sql), then redeploy the site.
    </p>
  );
}
