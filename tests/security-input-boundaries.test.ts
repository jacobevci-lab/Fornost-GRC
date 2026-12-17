import assert from 'node:assert/strict';
import test from 'node:test';
import { coreWriteGuard } from '../app/core-reference-write';
import { observedExecutionGuard } from '../app/evidence/execution-guard';
import { sourceAssetGuard } from '../app/evidence/connector-governance';
import { validateEvidenceFile } from '../app/evidence/file-types';
import { policyImportForm } from '../app/policy-lifecycle/import-store';

test('reference, reviewer and observed source values cannot change SQL text', () => {
  const marker = "o'neal@example.test";
  for (const build of [
    (value:string) => sourceAssetGuard(JSON.stringify({assetRef:value})),
    (value:string) => coreWriteGuard('Kanıtlar', [{id:'EVD-1',data:{owner:value,reviewer:value}}]),
    (value:string) => observedExecutionGuard('source', {id:value, config_json:value}, 's'),
    (value:string) => observedExecutionGuard('rule', {id:value, expected:value}, 'r'),
  ]) {
    const guard = build(marker);
    assert.equal(guard.sql, build('normal@example.test').sql);
    assert.equal(guard.sql.includes(marker), false);
    assert.ok(JSON.stringify(guard.values).includes(marker));
  }
});

test('active documents cannot be previewed as inline images or PDF by MIME alone', () => {
  const markup = new TextEncoder().encode('<html><body>fixture</body></html>');
  for (const type of ['text/html','image/svg+xml','image/png','image/webp','image/jpeg','application/pdf'])
    assert.equal(validateEvidenceFile(markup, type), false);
});

test('policy import rejects ambiguous multipart boundaries before persistence', async () => {
  for (const type of ['text/plain', 'multipart/form-data; boundary=a; boundary=b',
      'multipart/form-data; boundary='+'x'.repeat(71)]) {
    const request = new Request('https://example.test', {method:'POST', body:'--a--',headers:{'content-type':type}});
    await assert.rejects(policyImportForm(request), {code:'file'});
  }
});
