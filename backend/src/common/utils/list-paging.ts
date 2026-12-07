/**
 * `page` and `limit` of a paged list: whatever cannot be read falls back to the defaults, and neither can run away
 * (a page number of 10^12 times the page size is not a number the database accepts as an offset).
 */
export const listPaging = (query: any, defaultLimit = 20, maxLimit = 200, maxPage = 100_000) => {
  const whole = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? parseInt(String(v), 10) : NaN);
  const page = Math.min(maxPage, Math.max(1, whole(query?.page) || 1));
  const limit = Math.min(maxLimit, Math.max(1, whole(query?.limit) || defaultLimit));
  return { skip: (page - 1) * limit, take: limit };
};
