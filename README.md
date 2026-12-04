# Incident Router (n8n)

An n8n workflow for ShopNow's front desk. A support agent types what they know about a production incident, and the workflow answers two questions: **which team should handle it, and what should the front desk do first?**

Example output:

```
Severity: HIGH
Urgency: ongoing
Contact team: Payments backend
On-call: payments-oncall@shopnow.example
Escalation channel: #payments-oncall
Do this first: Immediately contact the Payments backend on-call team to report the issue.
Why: The problem is checkout failures and double charges, which match Payments backend responsibilities.
```

## How it works

```
Manual Trigger -> Incident input -> Redact -> Enrich -> Incident Routing Agent -> Read directory -> Validate -> Final summary
                                                          |- Groq Chat Model
                                                          |- Team Directory lookup (Google Sheets tool)
                                                          '- Structured Output Parser
```

| Step | What it does |
|---|---|
| Incident input | Four editable fields: `error_summary`, `specific_error` (optional), `users_affected`, `minutes_since_start`. Ships with a sample incident. |
| Redact | Masks emails (`[EMAIL]`), phone numbers (`[PHONE]`), 12+ digit runs such as card numbers (`[NUMBER]`) and token-like strings (`[SECRET]`) before anything reaches the model. Names and order IDs are not masked. |
| Enrich | Derives `severity_hint` and `urgency` (thresholds below). |
| Incident Routing Agent | Groq `openai/gpt-oss-120b` with a Google Sheets tool on the "Team Directory" tab. Chooses one team (plus at most one more), one first action, and a tone. |
| Read directory | Reads the whole Team Directory once, for validation. |
| Validate | Takes team names, contact and channel from the sheet rows, never from the model. Unknown or missing teams fall back to the front desk lead. Checks the action fits the severity and the tone fits the urgency, replacing it with a standard one and adding a note if not. |
| Final summary | Plain-text summary for a non-technical reader. |

### Thresholds

- **Severity** from customers affected: under 50 = low, 50-499 = medium, 500+ = high. Raised one level (never above high) when the report mentions money or security words (charged, refund, payment, checkout, card, breach, hacked, leak), because those hurt more than the head-count suggests.
- **Urgency** from minutes since the first report: under 15 = new, 15-60 = ongoing, over 60 = prolonged.
- **Fit rules:** high severity must escalate now; low must not. Prolonged needs an apologetic update tone; new needs an acknowledging one.

## Setup

1. **Sheet.** Create a Google Sheet with a tab named `Team Directory`, and import `data/team_directory.csv` into it. All teams, addresses and channels are fictional; edit freely.
2. **Google access.** In Google Cloud, enable the Google Sheets API, create a service account and a JSON key, and share the sheet with the service account's `client_email` as Viewer.
3. **Run n8n locally.** `docker compose up -d`, then open http://localhost:5678.
4. **Credentials in n8n.** Add a *Google Service Account API* credential (email and private key from the JSON key) and a *Groq* credential (API key).
5. **Import** `workflow/incident-router.json` (Workflows -> Import from file). On the Groq model node, the two Google Sheets nodes and the sheet tool, pick your credentials, and set the sheet ID on the two Sheets nodes (or run `SHEET_ID=<id> npm run build` before importing).
6. Click **Execute workflow**. Edit the *Incident input* node to try other incidents.

## Development

```
npm test                       # unit tests for redact, enrich, validate, format and the workflow file
npm run build                  # regenerates workflow/incident-router.json from src/*.js and prompts/
node scripts/run-scenarios.js  # runs six scenarios through the local n8n container (needs credentials)
```

The logic lives in small pure functions in `src/`, each unit-tested, and `build/build-workflow.js` embeds them into the workflow's Code nodes. The agent's job description is `prompts/system-prompt.md`.

Credentials are never stored in the workflow file; it carries `REPLACE_ME` placeholders. Keep service-account key files out of version control (they are listed in `.gitignore`).
