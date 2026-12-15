// Fetch only overlapping pages from existing endpoints, including when
// switching sizes or when a deletion moves the requested page past the end.
export async function pageRange<T>(
  requested: number,
  size: number,
  windowSize: number,
  read: (page: number) => Promise<T>,
  meta: (data: T) => { page: number; total: number },
) {
  const first = await read(Math.floor(((requested - 1) * size) / windowSize) + 1);
  const { total, page: firstPage } = meta(first);
  const pages = Math.max(1, Math.ceil(total / size)),
    page = Math.min(requested, pages);
  const offset = (page - 1) * size,
    from = Math.floor(offset / windowSize) + 1;
  const to = Math.max(from, Math.ceil(Math.min(page * size, total) / windowSize));
  const parts = await Promise.all(
    Array.from({ length: to - from + 1 }, (_, i) => (firstPage === from + i ? first : read(from + i))),
  );
  if (parts.some((d, i) => meta(d).total !== total || meta(d).page !== from + i)) throw Error('page changed');
  function slice<R extends { id: string }>(rows: R[]) {
    if (new Set(rows.map((r) => r.id)).size !== rows.length) throw Error('page changed');
    return rows.slice(offset % windowSize, (offset % windowSize) + size);
  }
  return {
    first,
    parts,
    slice,
    pagination: { page, pages, total, start: total ? offset + 1 : 0, end: Math.min(total, offset + size) },
  };
}
