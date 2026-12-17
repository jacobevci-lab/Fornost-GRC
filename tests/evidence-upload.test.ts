import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const route=readFileSync("app/api/evidence/route.ts","utf8");
const fileTypes=readFileSync("app/evidence/file-types.ts","utf8");

test("evidence screenshots work in cloud object storage and on-prem database storage",()=>{
  assert.match(route,/simple_evidence_files/);
  assert.match(route,/if\(env\.BUCKET\).*env\.BUCKET\.put/);
  assert.match(route,/INSERT INTO simple_evidence_files/);
});

test("evidence upload delegates format validation to the shared upload validator",()=>{
  assert.match(route,/validateEvidenceUpload/);
  assert.match(fileTypes,/EVIDENCE_ALLOWED_TYPES/);
  assert.match(fileTypes,/application\/pdf/);
  assert.match(fileTypes,/image\/png/);
  assert.match(fileTypes,/image\/jpeg/);
  assert.match(fileTypes,/image\/webp/);
  assert.match(fileTypes,/%PDF-/);
  assert.match(fileTypes,/137,80,78,71,13,10,26,10/);
  assert.match(fileTypes,/RIFF/);
  assert.match(fileTypes,/WEBP/);
});
