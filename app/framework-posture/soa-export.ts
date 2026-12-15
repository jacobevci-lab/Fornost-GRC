import type { Matrix } from './types';
const scope = {
  required: ['Zorunlu', 'Required'],
  undecided: ['Karar bekliyor', 'Undecided'],
  included: ['Kapsamda', 'Included'],
  excluded: ['Kapsam dışı', 'Excluded'],
};
export function soaRows(matrix: Matrix, tr: boolean): string[][] {
  const controls = new Map(matrix.controls.map((c) => [c.id, c.code]));
  return [
    [
      tr ? 'Madde kodu' : 'Clause code',
      tr ? 'Başlık' : 'Title',
      tr ? 'SoA kapsam durumu' : 'SoA scope',
      tr ? 'Hariç tutma gerekçesi' : 'Exclusion rationale',
      tr ? 'Bağlı kontroller' : 'Linked controls',
      tr ? 'Onaylı kanıt kodları' : 'Approved evidence codes',
    ],
    ...matrix.requirements.map((r) => {
      const evidence = [
        ...r.links.flatMap((l) => (matrix.pins[l.id] || []).map((p) => p.code)),
        ...(r.direct?.sources || []).filter((s) => s.kind === 'evidence' && s.eligible).map((s) => s.code),
      ];
      return [
        r.ref,
        r.title,
        scope[r.applicability][tr ? 0 : 1],
        r.applicability === 'excluded' ? r.reason : '',
        r.links.map((l) => controls.get(l.id) || '—').join('; '),
        [...new Set(evidence.filter(Boolean))].join('; '),
      ];
    }),
  ];
}
export function soaCsv(matrix: Matrix, tr: boolean) {
  const cell = (s: string) => '"' + (/^\s*[=+@-]/.test(s) ? "'" + s : s).replace(/"/g, '""') + '"';
  return (
    '\uFEFF' +
    soaRows(matrix, tr)
      .map((r) => r.map(cell).join(','))
      .join('\r\n')
  );
}
export function soaHtml(matrix: Matrix, tr: boolean) {
  const escape = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
  const [head, ...rows] = soaRows(matrix, tr);
  return (
    '<!doctype html><html lang="' +
    (tr ? 'tr' : 'en') +
    '"><meta charset="utf-8"><title>' +
    escape(matrix.name) +
    ' · SoA</title><body><h1>' +
    escape(matrix.name) +
    ' · ' +
    (tr ? 'Uygulanabilirlik Bildirgesi' : 'Statement of Applicability') +
    '</h1><p>' +
    new Date().toISOString() +
    '</p><table border="1"><thead><tr>' +
    head.map((s) => '<th scope="col">' + escape(s) + '</th>').join('') +
    '</tr></thead><tbody>' +
    rows.map((r) => '<tr>' + r.map((s) => '<td>' + escape(s) + '</td>').join('') + '</tr>').join('') +
    '</tbody></table></body></html>'
  );
}
export function downloadSoa(matrix: Matrix, tr: boolean, format: 'csv' | 'html') {
  const url = URL.createObjectURL(
    new Blob([format === 'csv' ? soaCsv(matrix, tr) : soaHtml(matrix, tr)], {
      type: 'text/' + format + ';charset=utf-8',
    }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = matrix.name.replace(/[^\p{L}\p{N}._-]+/gu, '-') + '-SoA.' + format;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
