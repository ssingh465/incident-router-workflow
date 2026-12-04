const test = require('node:test');
const assert = require('node:assert');
const { format } = require('../src/format.js');
const { loadDirectory } = require('./helpers.js');

const directory = loadDirectory();
const row = (name) => directory.find((r) => r.team === name);
const base = {
  severity_hint: 'high',
  urgency: 'new',
  primary: row('Payments backend'),
  secondary: null,
  first_action: 'Escalate now and tell your lead.',
  adjusted: [],
  reasoning_short: 'Checkout is failing for many customers.',
};

test('summary has every labelled line with sheet values', () => {
  const out = format(base);
  assert.match(out, /^Severity: HIGH$/m);
  assert.match(out, /^Urgency: new$/m);
  assert.match(out, /^Contact team: Payments backend$/m);
  assert.match(out, /^On-call: payments-oncall@shopnow\.example$/m);
  assert.match(out, /^Escalation channel: #payments-oncall$/m);
  assert.match(out, /^Do this first: Escalate now and tell your lead\.$/m);
  assert.match(out, /^Why: Checkout is failing for many customers\.$/m);
});

test('no Also involve line when there is no secondary team', () => {
  assert.doesNotMatch(format(base), /Also involve/);
});

test('Also involve line names the secondary team with its channel', () => {
  const out = format({ ...base, secondary: row('Platform and infrastructure') });
  assert.match(out, /^Also involve: Platform and infrastructure \(#platform-infra\)$/m);
});

test('Note line appears only when something was adjusted', () => {
  assert.doesNotMatch(format(base), /^Note:/m);
  assert.match(format({ ...base, adjusted: ['The tone was changed.'] }), /^Note: The tone was changed\.$/m);
});

test('output is short plain text without JSON braces', () => {
  const out = format({ ...base, secondary: row('Security'), adjusted: ['x'] });
  assert.ok(out.split('\n').length < 12);
  assert.ok(!out.includes('{'));
});
