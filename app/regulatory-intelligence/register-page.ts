import type { Data } from './workspace';

// The endpoint serves 20 rows. Combine only overlapping server pages, keeping
// their evidence pins together. The local page size never goes over the wire.
export async function readRegisterPage(path: string, signal: AbortSignal): Promise<Data> {
  const url = new URL(path, location.origin);
  const size = Number(url.hash.slice(1)),
    requested = Number(url.searchParams.get('page'));
  url.hash = '';
  async function get(page: number): Promise<Data> {
    const target = new URL(url);
    target.searchParams.set('page', String(page));
    const response = await fetch(target, { signal, cache: 'no-store' });
    if (!response.ok) throw Error('read');
    return response.json();
  }
  const first = await get(Math.floor(((requested - 1) * size) / 20) + 1);
  const { total, pageSize } = first.pagination;
  const pages = Math.max(1, Math.ceil(total / size)),
    page = Math.min(requested, pages);
  const offset = (page - 1) * size,
    from = Math.floor(offset / pageSize) + 1;
  const to = Math.max(from, Math.ceil(Math.min(page * size, total) / pageSize));
  const parts = await Promise.all(
    Array.from({ length: to - from + 1 }, (_, i) => (first.pagination.page === from + i ? first : get(from + i))),
  );
  if (parts.some((d, i) => d.pagination.total !== total || d.pagination.page !== from + i))
    throw Error('page changed');
  function slice<T extends { id: string }>(rows: T[]) {
    if (new Set(rows.map((r) => r.id)).size !== rows.length) throw Error('page changed');
    return rows.slice(offset % pageSize, (offset % pageSize) + size);
  }
  return {
    ...first,
    pagination: { page, pages, pageSize: size, total },
    evidencePins: parts.flatMap((d) => d.evidencePins || []),
    sources: slice(parts.flatMap((d) => d.sources)),
    changes: slice(parts.flatMap((d) => d.changes)),
    impacts: slice(parts.flatMap((d) => d.impacts)),
  };
}
