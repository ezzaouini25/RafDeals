// Queries that feed cached pages throw on error, so a failed refresh keeps the last good
// page. `next build` is the one exception: there is no older page to keep, and the build
// must finish without a database. The page then fills in at its first revalidation.
export function emptyDuringBuild<A extends unknown[], T>(
  label: string,
  empty: T,
  load: (...args: A) => Promise<T>
) {
  return async (...args: A): Promise<T> => {
    try {
      return await load(...args);
    } catch (error) {
      if (process.env.NEXT_PHASE !== 'phase-production-build') throw error;
      const code = (error as { code?: string }).code ?? 'query failed';
      console.warn(`Build without database: ${label} left empty (${code})`);
      return empty;
    }
  };
}
