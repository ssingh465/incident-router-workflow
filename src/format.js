// Builds the plain-text summary a front-desk agent reads and acts on.
function format({ severity_hint, urgency, primary, secondary, first_action, adjusted, reasoning_short }) {
  const lines = [
    `Severity: ${String(severity_hint).toUpperCase()}`,
    `Urgency: ${urgency}`,
    `Contact team: ${primary.team}`,
  ];
  if (secondary) lines.push(`Also involve: ${secondary.team} (${secondary.escalation_channel})`);
  lines.push(
    `On-call: ${primary.on_call_contact}`,
    `Escalation channel: ${primary.escalation_channel}`,
    `Do this first: ${first_action}`
  );
  if (reasoning_short) lines.push(`Why: ${reasoning_short}`);
  if (adjusted && adjusted.length) lines.push(`Note: ${adjusted.join(' ')}`);
  return lines.join('\n');
}

if (typeof module !== 'undefined') module.exports = { format };
