const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const wf = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'workflow', 'incident-router.json'), 'utf8'));
const node = (name) => wf.nodes.find((n) => n.name === name);
const next = (name, type = 'main') => (wf.connections[name]?.[type]?.[0] || []).map((c) => c.node);

test('main chain runs trigger to final summary in order', () => {
  const chain = ['When clicking Execute workflow', 'Incident input', 'Redact', 'Enrich', 'Incident Routing Agent', 'Read directory', 'Validate', 'Final summary'];
  for (let i = 0; i < chain.length - 1; i++) {
    assert.ok(node(chain[i]), `missing node ${chain[i]}`);
    assert.deepStrictEqual(next(chain[i]), [chain[i + 1]], `${chain[i]} should connect to ${chain[i + 1]}`);
  }
});

test('agent has a Groq model, a Sheets tool and an output parser attached', () => {
  const agent = 'Incident Routing Agent';
  const into = (type) => Object.entries(wf.connections).filter(([, c]) => c[type]?.[0]?.some((x) => x.node === agent)).map(([n]) => n);
  assert.deepStrictEqual(into('ai_languageModel'), ['Groq Chat Model']);
  assert.deepStrictEqual(into('ai_tool'), ['Team Directory lookup']);
  assert.deepStrictEqual(into('ai_outputParser'), ['Structured Output Parser']);
  assert.strictEqual(node('Groq Chat Model').parameters.model, 'openai/gpt-oss-120b');
  assert.match(node('Team Directory lookup').parameters.toolDescription, /Team Directory/);
});

test('code nodes embed the tested source functions', () => {
  assert.match(node('Redact').parameters.jsCode, /function redact\(/);
  assert.match(node('Enrich').parameters.jsCode, /function enrich\(/);
  assert.match(node('Validate').parameters.jsCode, /function validate\(/);
  assert.match(node('Final summary').parameters.jsCode, /function format\(/);
});

test('agent prompt only uses redacted fields, never the raw input node', () => {
  const prompt = node('Incident Routing Agent').parameters.text;
  assert.doesNotMatch(prompt, /Incident input/);
  assert.match(prompt, /\$json\.error_summary/);
  assert.match(prompt, /severity_hint/);
});

test('credentials and sheet id are placeholders', () => {
  const text = JSON.stringify(wf);
  assert.match(text, /REPLACE_ME/);
  for (const n of wf.nodes) {
    for (const c of Object.values(n.credentials || {})) assert.strictEqual(c.id, 'REPLACE_ME');
  }
});

test('both Google Sheets nodes authenticate with the service account', () => {
  for (const name of ['Read directory', 'Team Directory lookup']) {
    assert.strictEqual(node(name).parameters.authentication, 'serviceAccount', name);
    assert.ok(node(name).credentials.googleApi, name);
  }
});

test('the agent node continues on error so Validate can fall back', () => {
  assert.strictEqual(node('Incident Routing Agent').onError, 'continueRegularOutput');
});
