import type { ConnectedGrcRow as Row } from './connected-grc-model';
const terminal = new Set([
  'approved',
  'onaylandı',
  'closed',
  'kapalı',
  'kapatıldı',
  'kabul edildi',
  'retired',
  'offboarding',
  'offboarded',
  'sonlandırıldı',
  'çıkış sürecinde',
  'çıkış / sonlandırıldı',
  'emekli / eol',
  'archived',
  'arşivlendi',
  'published',
  'yürürlükte',
  'onay bekliyor',
  'submitted',
  'incelemede',
]);
export function bulkLocked(row: Row) {
  const d = row.data;
  return (
    !row.updatedAt ||
    terminal.has(String(d.status || '').toLocaleLowerCase('tr')) ||
    [d.reviewStatus, d.approvalStatus].some((v) =>
      ['approved', 'pending', 'submitted', 'pending-review', 'in-review'].includes(String(v).toLowerCase()),
    ) ||
    d.closureState === 'closed'
  );
}
export const bulkStatuses: Record<string, [string, string][]> = {
  'Risk Assessment': [
    ['Açık', 'Open'],
    ['Değerlendiriliyor', 'Under assessment'],
    ['Aksiyon Devam Ediyor', 'Action in progress'],
  ],
  BIA: [
    ['Taslak', 'Draft'],
    ['İncelemede', 'In review'],
  ],
  Kontroller: [
    ['Taslak', 'Draft'],
    ['Aktif', 'Active'],
    ['İyileştirme Gerekli', 'Improvement required'],
    ['Devre Dışı', 'Disabled'],
  ],
  'Varlık Envanteri': [
    ['Planlanan', 'Planned'],
    ['Aktif', 'Active'],
    ['Bakımda', 'Under maintenance'],
  ],
  'Denetim Yönetimi': [
    ['Başlanmadı', 'Not started'],
    ['Devam Ediyor', 'In progress'],
    ['İncelemede', 'In review'],
  ],
  Tedarikçiler: [
    ['Aktif', 'Active'],
    ['İncelemede', 'In review'],
    ['Askıda', 'Suspended'],
  ],
  Uyum: [
    ['Kısmi Uyumlu', 'Partly compliant'],
    ['Uyumlu Değil', 'Noncompliant'],
  ],
};
export function ownerData(row: Row, email: string, name: string) {
  return {
    ...row.data,
    owner: email,
    ...(['Risk Assessment', 'BIA', 'Varlık Envanteri', 'Kontroller'].includes(row.module)
      ? { owner: name || email, ownerEmail: email, ownerSource: 'directory' }
      : {}),
  };
}
