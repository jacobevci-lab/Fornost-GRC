/** Client-safe file policy shared by the initial upload and version form. */
export const EVIDENCE_MAX_BYTES = 10 * 1024 * 1024;
export const EVIDENCE_FILE_TYPES = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp',
  csv: 'text/csv', tsv: 'text/tab-separated-values', txt: 'text/plain', log: 'text/plain', json: 'application/json',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
} as const;
export const EVIDENCE_FILE_ACCEPT = Object.keys(EVIDENCE_FILE_TYPES).map(ext => `.${ext}`).join(',');
export const EVIDENCE_FILE_HELP = {
  tr: 'PDF, PNG/JPG/WebP, CSV/TSV, TXT/LOG, JSON, DOCX ve XLSX · en fazla 10 MB. Metin dosyaları UTF-8 olmalı. Office dosyaları şifresiz ve makrosuz olmalı; gömülü ikili nesneler desteklenmez.',
  en: 'PDF, PNG/JPG/WebP, CSV/TSV, TXT/LOG, JSON, DOCX and XLSX · up to 10 MB. Text files must use UTF-8. Office files must be unencrypted and macro-free; embedded binary objects are not supported.',
};
export const EVIDENCE_ALLOWED_TYPES = ["application/pdf", "image/png", "image/jpeg", "image/webp"] as const;
export const evidenceInlineType = (type: string) => EVIDENCE_ALLOWED_TYPES.some(allowed => allowed === type);
export function validateEvidenceFile(bytes: Uint8Array, declaredType: string) {
  if (!EVIDENCE_ALLOWED_TYPES.includes(declaredType as (typeof EVIDENCE_ALLOWED_TYPES)[number])) return false;
  const head = [...bytes.slice(0, 12)];
  if (declaredType === "application/pdf") return String.fromCharCode(...head.slice(0, 5)) === "%PDF-";
  if (declaredType === "image/png") return head.slice(0, 8).join(",") === "137,80,78,71,13,10,26,10";
  if (declaredType === "image/jpeg") return head[0] === 255 && head[1] === 216 && head[2] === 255;
  return String.fromCharCode(...head.slice(0, 4)) === "RIFF" && String.fromCharCode(...head.slice(8, 12)) === "WEBP";
}
export const EVIDENCE_METADATA_FIELDS = ['evidenceTitle', 'controlRef', 'controlRefs', 'controlTitle', 'owner', 'period', 'frameworks', 'sourceSystem', 'collectedAt', 'expiresAt', 'reviewer', 'sourceAssetRef', 'sourceVendorRef', 'notes'] as const;
