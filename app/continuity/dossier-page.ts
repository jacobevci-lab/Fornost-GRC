export type Dossier = {
  latest: {
    id: string;
    code: string;
    type: string;
    completedAt: string | null;
    scheduledDate: string;
    outcome: string | null;
    actualRecoveryHours: number | null;
    actualDataLossHours: number | null;
  } | null;
  gaps: { id: string; title: string; owner: string; dueDate: string }[];
  hasMore: boolean;
};
// The dossier endpoint returns zero-based windows and a continuation flag.
export async function readDossier(path: string, signal: AbortSignal): Promise<Dossier> {
  const url = new URL(path, location.origin);
  const size = Number(url.hash.slice(1));
  url.hash = '';
  const offset = Number(url.searchParams.get('page')) * size;
  const start = offset % 20;
  let windowIndex = Math.floor(offset / 20);
  const rows: Dossier['gaps'] = [];
  let part: Dossier;
  do {
    url.searchParams.set('page', String(windowIndex++));
    const response = await fetch(url, { signal, cache: 'no-store' });
    if (!response.ok) throw Error('read');
    part = await response.json();
    if (part.hasMore && part.gaps.length !== 20) throw Error('incomplete dossier window');
    rows.push(...part.gaps);
  } while (part.hasMore && rows.length < start + size);
  return {
    latest: part.latest,
    gaps: rows.slice(start, start + size),
    hasMore: part.hasMore || rows.length > start + size,
  };
}
