import { pageRange } from '../register-page-range';
import type { Data, RegulatoryDetail } from './workspace';

// The endpoint serves 20 rows. Combine only overlapping server pages, keeping
// their evidence pins together. The local page size never goes over the wire.
async function windows<T extends Data | RegulatoryDetail>(path: string, signal: AbortSignal) {
  const url = new URL(path, location.origin);
  const size = Number(url.hash.slice(1)),
    requested = Number(url.searchParams.get('page'));
  url.hash = '';
  async function get(page: number): Promise<T> {
    const target = new URL(url);
    target.searchParams.set('page', String(page));
    const response = await fetch(target, { signal, cache: 'no-store' });
    if (!response.ok) throw Error('read');
    return response.json();
  }
  const {
    first,
    parts,
    slice,
    pagination: { page, pages, total },
  } = await pageRange(requested, size, 20, get, (d) => d.pagination);
  const shared = {
    ...first,
    pagination: { page, pages, pageSize: size, total },
    evidencePins: parts.flatMap((d) => d.evidencePins || []),
    impacts: slice(parts.flatMap((d) => d.impacts)),
  };
  return { shared, parts, slice };
}

export async function readDetailPage(path: string, signal: AbortSignal): Promise<RegulatoryDetail> {
  return (await windows<RegulatoryDetail>(path, signal)).shared;
}

export async function readRegisterPage(path: string, signal: AbortSignal): Promise<Data> {
  const { shared, parts, slice } = await windows<Data>(path, signal);
  return {
    ...shared,
    sources: slice(parts.flatMap((d) => d.sources)),
    changes: slice(parts.flatMap((d) => d.changes)),
  };
}
