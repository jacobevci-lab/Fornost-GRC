import { relationFields } from './connected-grc-model';

// Only editable collections. Required business keys, audit pins and signed
// evidence keep their existing referential guards.
const collections = new Set([
  'existingControls',
  'controlRiskRefs',
  'supportingEvidenceRefs',
  'technologyRefs',
  'supplierRefs',
  'dependencyRefs',
  'vendorEvidenceRefs',
]);
export const canPrune = (field: string) => collections.has(field);
export const frozenSource = (column: string) => `(json_extract(${column},'$.reviewStatus')='approved'
 OR json_extract(${column},'$.approvalStatus')='approved'
 OR json_extract(${column},'$.status') IN ('Onaylandı','Kapalı','Kapatıldı','Arşivlendi','Kabul Edildi','approved','closed','archived'))`;

// Triggers run inside the guarded DELETE, before its code is released. A
// failed write rolls back the deletion and all associated changes.
export function collectionTriggers(module: string) {
  return [...collections]
    .filter((field) => relationFields[field].modules.includes(module))
    .map((field) => {
      const rule = relationFields[field],
        path = "'$." + field + "'";
      const tokens = `WITH RECURSIVE raw(value) AS (
    SELECT value FROM json_each(CASE WHEN json_type(data_json,${path})='array'
      THEN json_extract(data_json,${path}) ELSE json_array(json_extract(data_json,${path})) END) WHERE type='text'),
    parts(token,rest) AS (SELECT '',replace(replace(replace(replace(value,',',';'),'|',';'),char(10),';'),char(13),';')||';' FROM raw
      UNION ALL SELECT trim(substr(rest,1,instr(rest,';')-1)),substr(rest,instr(rest,';')+1) FROM parts WHERE rest<>'')`;
      const match = `(lower(token)=lower(OLD.id) OR lower(token) IN(SELECT lower(code) FROM simple_grc_record_codes WHERE record_id=OLD.id))`;
      const list = (a: string[]) => a.map((s) => "'" + s.replace(/'/g, "''") + "'").join(',');
      return `CREATE TRIGGER IF NOT EXISTS prune_collection_${field} AFTER DELETE ON simple_grc_records
    WHEN OLD.module IN (${list(rule.modules)}) BEGIN
    UPDATE simple_grc_records SET data_json=json_set(data_json,${path},
      CASE WHEN json_type(data_json,${path})='array'
       THEN json((${tokens} SELECT json_group_array(token) FROM parts WHERE token<>'' AND NOT ${match}))
       ELSE coalesce((${tokens} SELECT group_concat(token,'; ') FROM parts WHERE token<>'' AND NOT ${match}),'') END),
      updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')
    WHERE module IN (${list(rule.sources!)}) AND json_valid(data_json) AND json_type(data_json,${path}) IN('text','array')
      AND NOT coalesce(${frozenSource('data_json')},0)
      AND EXISTS(${tokens} SELECT 1 FROM parts WHERE ${match}); END`;
    });
}
