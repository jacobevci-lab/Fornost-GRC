import test from 'node:test';
import assert from 'node:assert/strict';
import { readFair, moments, simulate, type Estimate } from '../app/fair-pert';
const e: Estimate = { tef: 4, vulnerability: 25, minimum: 10, likely: 20, maximum: 60, currency: 'TRY' };
test('annual loss uses frequency, including multiple events per year, and PERT mean', () => {
  assert.deepEqual(moments({ ...e, tef: 12 }), { lef: 3, sle: 25, ale: 75 });
  for (const patch of [
    { tef: '' },
    { vulnerability: 101 },
    { minimum: 30 },
    { maximum: 19 },
    { currency: 'xxx' },
    { likely: null },
  ])
    assert.equal(readFair({ ...e, ...patch }), null);
  assert.equal(simulate([{ id: 'a', estimate: { ...e, vulnerability: 0 } }])[0].p95, 0);
});
test('Poisson portfolio percentile is computed on joint annual losses by currency', () => {
  const estimate = { ...e, minimum: 100, likely: 100, maximum: 100 };
  const a = { id: 'a', estimate },
    b = { id: 'b', estimate };
  assert.equal(simulate([a])[0].p95, 300);
  assert.equal(simulate([a, b])[0].p95, 500);
  assert.deepEqual(simulate([a, b]), simulate([b, a]));
  assert.equal(simulate([a, { id: 'c', estimate: { ...e, currency: 'USD' } }]).length, 2);
  assert.deepEqual(simulate([{ id: 'r', estimate: e }]), simulate([{ id: 'r', estimate: e }]));
});
