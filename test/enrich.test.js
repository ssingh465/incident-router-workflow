const test = require('node:test');
const assert = require('node:assert');
const { enrich } = require('../src/enrich.js');

const base = { error_summary: 'page looks odd', specific_error: '', users_affected: 10, minutes_since_start: 5 };
const sev = (users, summary = base.error_summary) =>
  enrich({ ...base, users_affected: users, error_summary: summary }).severity_hint;
const urg = (minutes) => enrich({ ...base, minutes_since_start: minutes }).urgency;

test('severity boundaries follow users_affected', () => {
  assert.strictEqual(sev(49), 'low');
  assert.strictEqual(sev(50), 'medium');
  assert.strictEqual(sev(499), 'medium');
  assert.strictEqual(sev(500), 'high');
});

test('money words raise severity one level', () => {
  assert.strictEqual(sev(10, 'customers charged twice'), 'medium');
});

test('security words raise severity one level', () => {
  assert.strictEqual(sev(300, 'possible data leak'), 'high');
});

test('severity never goes above high', () => {
  assert.strictEqual(sev(600, 'customers charged twice'), 'high');
});

test('urgency boundaries follow minutes_since_start', () => {
  assert.strictEqual(urg(14), 'new');
  assert.strictEqual(urg(15), 'ongoing');
  assert.strictEqual(urg(60), 'ongoing');
  assert.strictEqual(urg(61), 'prolonged');
});

test('numeric strings with commas are accepted', () => {
  const r = enrich({ ...base, users_affected: '1,200' });
  assert.strictEqual(r.users_affected, 1200);
  assert.strictEqual(r.severity_hint, 'high');
});

test('non-numeric or negative numbers throw a clear message', () => {
  assert.throws(() => enrich({ ...base, users_affected: 'about 200' }), /^Error: Invalid input:/);
  assert.throws(() => enrich({ ...base, users_affected: -5 }), /^Error: Invalid input:/);
  assert.throws(() => enrich({ ...base, minutes_since_start: 'soon' }), /^Error: Invalid input:/);
});
