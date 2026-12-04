const test = require('node:test');
const assert = require('node:assert');
const { validate } = require('../src/validate.js');
const { loadDirectory } = require('./helpers.js');

const directory = loadDirectory();
const row = (name) => directory.find((r) => r.team === name);
const good = {
  primary_team: 'Payments backend',
  secondary_team: null,
  first_action: 'Page the on-call engineer now and tell your lead.',
  action_type: 'escalate_now',
  tone: 'acknowledge',
  reasoning_short: 'Checkout failing.',
};
const run = (agent, severity_hint = 'high', urgency = 'new') => validate({ agent, severity_hint, urgency, directory });

test('a valid agent answer passes unchanged', () => {
  const r = run(good);
  assert.strictEqual(r.primary.team, 'Payments backend');
  assert.strictEqual(r.first_action, good.first_action);
  assert.deepStrictEqual(r.adjusted, []);
});

test('team name with different case and spacing resolves to the sheet row', () => {
  const r = run({ ...good, primary_team: '  payments   BACKEND ' });
  assert.strictEqual(r.primary, row('Payments backend'));
});

test('unknown team falls back to the front desk lead row and is flagged', () => {
  const r = run({ ...good, primary_team: 'Wizards' });
  assert.strictEqual(r.primary.team, 'Unclear / Front desk lead');
  assert.ok(r.adjusted.length > 0);
});

test('contact and channel come from the sheet, not the agent', () => {
  const r = run({ ...good, on_call_contact: 'fake@evil.example', escalation_channel: '#fake' });
  assert.strictEqual(r.primary.on_call_contact, 'payments-oncall@shopnow.example');
  assert.strictEqual(r.primary.escalation_channel, '#payments-oncall');
});

test('high severity with a monitor action is replaced by an escalation', () => {
  const r = run({ ...good, action_type: 'monitor', first_action: 'Keep an eye on it.' }, 'high');
  assert.match(r.first_action, /on-call/i);
  assert.ok(r.adjusted.length > 0);
});

test('low severity with escalate_now is replaced by a monitor action', () => {
  const r = run({ ...good, action_type: 'escalate_now' }, 'low');
  assert.match(r.first_action, /log it/i);
  assert.ok(r.adjusted.length > 0);
});

test('prolonged urgency forces an apologetic tone and is flagged', () => {
  const r = run({ ...good, tone: 'acknowledge' }, 'high', 'prolonged');
  assert.strictEqual(r.tone, 'apologetic_update');
  assert.ok(r.adjusted.length > 0);
});

test('new urgency forces an acknowledge tone', () => {
  const r = run({ ...good, tone: 'apologetic_update' }, 'high', 'new');
  assert.strictEqual(r.tone, 'acknowledge');
});

test('secondary equal to primary is dropped', () => {
  const r = run({ ...good, secondary_team: 'payments backend' });
  assert.strictEqual(r.secondary, null);
});

test('a valid secondary team resolves to its sheet row', () => {
  const r = run({ ...good, secondary_team: 'Platform and infrastructure' });
  assert.strictEqual(r.secondary, row('Platform and infrastructure'));
});

test('fallback primary has no secondary team', () => {
  const r = run({ ...good, primary_team: 'Unclear / Front desk lead', secondary_team: 'Security' });
  assert.strictEqual(r.primary.team, 'Unclear / Front desk lead');
  assert.strictEqual(r.secondary, null);
});

test('null or malformed agent output yields the fallback row and a templated action without throwing', () => {
  for (const agent of [null, undefined, 'oops', {}]) {
    const r = run(agent);
    assert.strictEqual(r.primary.team, 'Unclear / Front desk lead');
    assert.ok(r.first_action.length > 0);
    assert.ok(r.adjusted.length > 0);
  }
});

test('fallback primary always uses the standard action and drops the agent reason', () => {
  const r = run({ ...good, primary_team: 'Payments team', first_action: 'Call Bob on 555-0100', reasoning_short: 'Matches Payments backend.' });
  assert.strictEqual(r.primary.team, 'Unclear / Front desk lead');
  assert.doesNotMatch(r.first_action, /Bob|555/);
  assert.strictEqual(r.reasoning_short, '');
});

test('a first action containing contact details is replaced by the standard action', () => {
  for (const action of ['Email ceo@shopnow.example now.', 'Post in #random-channel.', 'Call 555 010 0199 right away.']) {
    const r = run({ ...good, first_action: action });
    assert.doesNotMatch(r.first_action, /ceo@|#random|0199/, action);
    assert.ok(r.adjusted.length > 0, action);
  }
});

test('a valid team keeps the agent reason', () => {
  assert.strictEqual(run(good).reasoning_short, 'Checkout failing.');
});
