// Page and page size of an admin list. Both are whole numbers inside a fixed range, so they
// can be written into the SQL text as LIMIT and OFFSET. They are never bound values: MySQL
// refuses a bound LIMIT in a prepared statement.

export const MAX_PAGE = 100_000;
export const MAX_PAGE_SIZE = 100;

const whole = (value: string | null, fallback: number, max: number) => {
  const number = Math.floor(Number(value));
  return Number.isFinite(number) && number >= 1 ? Math.min(number, max) : fallback;
};

// "size" is the page size. With clientSize the address may ask for another one (?limit=).
export function pageWindow(search: URLSearchParams, size: number, clientSize = false) {
  const limit = clientSize ? whole(search.get('limit'), size, MAX_PAGE_SIZE) : size;
  const page = whole(search.get('page'), 1, MAX_PAGE);
  return { page, limit, offset: (page - 1) * limit };
}
