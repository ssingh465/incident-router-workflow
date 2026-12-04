// Assembles workflow/incident-router.json from the tested src/*.js files.
// Usage: node build/build-workflow.js   (set SHEET_ID to embed a real sheet id)
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8').trimEnd();
const SHEET_ID = process.env.SHEET_ID || 'REPLACE_ME';

const sheetRef = {
  authentication: 'serviceAccount',
  documentId: { __rl: true, mode: 'id', value: SHEET_ID },
  sheetName: { __rl: true, mode: 'name', value: 'Team Directory' },
};
const gsCred = { googleApi: { id: 'REPLACE_ME', name: 'Google service account' } };

const redactCode = `${read('src/redact.js')}

const item = $input.first().json;
const summary = redact(item.error_summary);
const specific = redact(item.specific_error);
return [{ json: {
  error_summary: summary.text,
  specific_error: specific.text,
  users_affected: item.users_affected,
  minutes_since_start: item.minutes_since_start,
  redaction_counts: {
    email: summary.counts.email + specific.counts.email,
    phone: summary.counts.phone + specific.counts.phone,
    number: summary.counts.number + specific.counts.number,
    secret: summary.counts.secret + specific.counts.secret,
  },
} }];`;

const enrichCode = `${read('src/enrich.js')}

const item = $input.first().json;
return [{ json: { ...item, ...enrich(item) } }];`;

const validateCode = `${read('src/validate.js')}

const directory = $input.all().map((i) => i.json);
const agent = $('Incident Routing Agent').first().json.output;
const enriched = $('Enrich').first().json;
const result = validate({ agent, severity_hint: enriched.severity_hint, urgency: enriched.urgency, directory });
return [{ json: { ...result, severity_hint: enriched.severity_hint, urgency: enriched.urgency } }];`;

const finalCode = `${read('src/format.js')}

return [{ json: { summary: format($input.first().json) } }];`;

const agentPrompt = [
  '=Incident report (personal details are already masked):',
  '- What was reported: {{ $json.error_summary }}',
  "- Exact error customers see: {{ $json.specific_error || 'none given' }}",
  '- Customers affected (rough): {{ $json.users_affected }}',
  '- Minutes since first report: {{ $json.minutes_since_start }}',
  '- Derived severity: {{ $json.severity_hint }}',
  '- Derived urgency: {{ $json.urgency }}',
].join('\n');

const outputSchema = {
  type: 'object',
  properties: {
    primary_team: { type: 'string', description: 'Exact team name from the Team Directory' },
    secondary_team: { type: ['string', 'null'], description: 'Optional additional team, exact name, or null' },
    first_action: { type: 'string', description: 'One plain-language action for the front desk' },
    action_type: { type: 'string', enum: ['monitor', 'investigate', 'escalate_now'] },
    tone: { type: 'string', enum: ['acknowledge', 'apologetic_update'] },
    reasoning_short: { type: 'string', description: 'One sentence on why this team' },
  },
  required: ['primary_team', 'first_action', 'action_type', 'tone', 'reasoning_short'],
};

const code = (name, jsCode, position) => ({
  parameters: { jsCode }, name, type: 'n8n-nodes-base.code', typeVersion: 2, position,
});

const nodes = [
  { parameters: {}, name: 'When clicking Execute workflow', type: 'n8n-nodes-base.manualTrigger', typeVersion: 1, position: [0, 200] },
  {
    parameters: {
      assignments: {
        assignments: [
          { id: 'a1', name: 'error_summary', type: 'string', value: 'Several customers say checkout keeps failing at the payment step and a few were charged twice. One of them, jane.doe@example.com, called on 98765 43210.' },
          { id: 'a2', name: 'specific_error', type: 'string', value: 'Payment could not be processed. Please try again later.' },
          { id: 'a3', name: 'users_affected', type: 'number', value: 120 },
          { id: 'a4', name: 'minutes_since_start', type: 'number', value: 25 },
        ],
      },
      options: {},
    },
    name: 'Incident input', type: 'n8n-nodes-base.set', typeVersion: 3.4, position: [220, 200],
  },
  code('Redact', redactCode, [440, 200]),
  code('Enrich', enrichCode, [660, 200]),
  {
    parameters: {
      promptType: 'define',
      text: agentPrompt,
      hasOutputParser: true,
      options: { systemMessage: read('prompts/system-prompt.md') },
    },
    name: 'Incident Routing Agent', type: '@n8n/n8n-nodes-langchain.agent', typeVersion: 3.1, position: [880, 200],
    // If the model or parser fails, keep going: Validate then falls back to the front desk lead.
    onError: 'continueRegularOutput',
  },
  {
    parameters: { model: 'openai/gpt-oss-120b', options: { temperature: 0.1 } },
    name: 'Groq Chat Model', type: '@n8n/n8n-nodes-langchain.lmChatGroq', typeVersion: 1, position: [800, 440],
    credentials: { groqApi: { id: 'REPLACE_ME', name: 'Groq account' } },
  },
  {
    parameters: {
      descriptionType: 'manual',
      toolDescription:
        'Look up ShopNow teams in the Team Directory sheet. Returns every team with what it owns, the symptoms it typically handles, its on-call contact and escalation channel. Always call this before choosing a team.',
      resource: 'sheet',
      operation: 'read',
      ...sheetRef,
      options: {},
    },
    name: 'Team Directory lookup', type: 'n8n-nodes-base.googleSheetsTool', typeVersion: 4.7, position: [980, 440],
    credentials: { ...gsCred },
  },
  {
    parameters: { schemaType: 'manual', inputSchema: JSON.stringify(outputSchema, null, 2) },
    name: 'Structured Output Parser', type: '@n8n/n8n-nodes-langchain.outputParserStructured', typeVersion: 1.3, position: [1160, 440],
  },
  {
    parameters: { resource: 'sheet', operation: 'read', ...sheetRef, options: {} },
    name: 'Read directory', type: 'n8n-nodes-base.googleSheets', typeVersion: 4.7, position: [1240, 200],
    credentials: { ...gsCred },
  },
  code('Validate', validateCode, [1460, 200]),
  code('Final summary', finalCode, [1680, 200]),
];

const main = (to) => ({ main: [[{ node: to, type: 'main', index: 0 }]] });
const ai = (type, to) => ({ [type]: [[{ node: to, type, index: 0 }]] });
const connections = {
  'When clicking Execute workflow': main('Incident input'),
  'Incident input': main('Redact'),
  Redact: main('Enrich'),
  Enrich: main('Incident Routing Agent'),
  'Incident Routing Agent': main('Read directory'),
  'Read directory': main('Validate'),
  Validate: main('Final summary'),
  'Groq Chat Model': ai('ai_languageModel', 'Incident Routing Agent'),
  'Team Directory lookup': ai('ai_tool', 'Incident Routing Agent'),
  'Structured Output Parser': ai('ai_outputParser', 'Incident Routing Agent'),
};

const workflow = { name: 'Incident Router', nodes, connections, active: false, settings: { executionOrder: 'v1' } };
fs.mkdirSync(path.join(root, 'workflow'), { recursive: true });
fs.writeFileSync(path.join(root, 'workflow', 'incident-router.json'), JSON.stringify(workflow, null, 2) + '\n');
console.log(`wrote workflow/incident-router.json (${nodes.length} nodes, sheet id ${SHEET_ID})`);
