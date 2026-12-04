// Runs each scenario through the local n8n container and checks the results.
// Needs: docker compose up -d, workflow imported once, credentials created
// (see README). Usage: node scripts/run-scenarios.js [scenario-name-fragment]
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { loadDirectory } = require('../test/helpers.js');

const root = path.join(__dirname, '..');
const tmp = path.join(root, '.tmp');
fs.mkdirSync(tmp, { recursive: true });
const dc = (args, opts = {}) => execFileSync('docker', ['compose', ...args], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...opts });
const n8n = (args, env = []) => dc(['exec', '-T', ...env.flatMap((e) => ['-e', e]), 'n8n', 'n8n', ...args], { stdio: ['ignore', 'pipe', 'pipe'] });

const wfId = n8n(['list:workflow']).split('\n').map((l) => l.trim()).find((l) => l.endsWith('|Incident Router')).split('|')[0];
const base = JSON.parse(fs.readFileSync(path.join(root, 'workflow', 'incident-router.json'), 'utf8').replace(/"googleApi": \{\s*"id": "REPLACE_ME"/g, '"googleApi": {"id": "gsheetsSA0001"').replace(/"groqApi": \{\s*"id": "REPLACE_ME"/g, '"groqApi": {"id": "groqapi000001"'));
const directory = loadDirectory();
const scenarios = JSON.parse(fs.readFileSync(path.join(root, 'scenarios', 'scenarios.json'), 'utf8'));
const only = process.argv[2];

function runScenario(s) {
  const wf = JSON.parse(JSON.stringify(base));
  wf.id = wfId;
  const set = wf.nodes.find((n) => n.name === 'Incident input').parameters.assignments.assignments;
  for (const a of set) a.value = s.input[a.name];
  fs.writeFileSync(path.join(tmp, 'wf.json'), JSON.stringify(wf));
  dc(['cp', path.join(tmp, 'wf.json'), 'n8n:/home/node/wf.json']);
  n8n(['import:workflow', '--input=/home/node/wf.json']);
  const out = n8n(['execute', `--id=${wfId}`], ['N8N_RUNNERS_BROKER_PORT=5690', 'N8N_PORT=5691']);
  const json = JSON.parse(out.slice(out.indexOf('{\n  "data"'), out.lastIndexOf('}') + 1));
  if (!out.includes('Execution was successful')) throw new Error('execution failed');
  return json.data.resultData.runData;
}

const first = (rd, name) => rd[name][0].data.main[0][0].json;
let failed = 0;
for (const s of scenarios.filter((x) => !only || x.name.includes(only))) {
  const checks = [];
  const check = (label, ok) => checks.push([label, ok]);
  let rd;
  try {
    rd = runScenario(s);
    const enrich = first(rd, 'Enrich');
    const val = first(rd, 'Validate');
    const summary = first(rd, 'Final summary').summary;
    const e = s.expect;
    if (e.primary_team) check(`team is ${e.primary_team}`, val.primary.team === e.primary_team);
    if (e.severity_hint) check(`severity is ${e.severity_hint}`, enrich.severity_hint === e.severity_hint);
    if (e.urgency) check(`urgency is ${e.urgency}`, enrich.urgency === e.urgency);
    if (e.tone) check(`tone is ${e.tone}`, val.tone === e.tone);
    if (e.no_emergency_action) check('first action is not an emergency', !/\b(now|immediately|urgent\w*)\b/i.test(val.first_action));
    const row = directory.find((r) => r.team === val.primary.team);
    check('contact and channel match the sheet', !!row && summary.includes(`On-call: ${row.on_call_contact}`) && summary.includes(`Escalation channel: ${row.escalation_channel}`));
    check('call to the sheet tool happened', (rd['Team Directory lookup'] || []).length > 0);
    if (s.raw_must_not_reach_agent) {
      const seen = JSON.stringify({ ...rd, 'Incident input': undefined });
      check('no raw personal details after the redact step', s.raw_must_not_reach_agent.every((x) => !seen.includes(x)));
      check('placeholders were used', /\[(EMAIL|PHONE|NUMBER|SECRET)\]/.test(JSON.stringify(first(rd, 'Redact'))));
    }
    console.log(`\n=== ${s.name} ===\n${summary}`);
  } catch (err) {
    check(`ran without error (${String(err.message).slice(0, 120)})`, false);
  }
  for (const [label, ok] of checks) console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (checks.some(([, ok]) => !ok)) failed += 1;
}
console.log(`\n${failed === 0 ? 'ALL SCENARIOS PASSED' : failed + ' scenario(s) FAILED'}`);
process.exit(failed === 0 ? 0 : 1);
