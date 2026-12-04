// Checks the agent's answer against the Team Directory rows and the derived
// severity/urgency. Contact and channel always come from the sheet row.
function validate({ agent, severity_hint, urgency, directory }) {
  const norm = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
  const find = (name) => directory.find((r) => norm(r.team) === norm(name)) || null;
  const fallback = directory.find((r) => norm(r.team).startsWith('unclear'));
  const adjusted = [];
  const a = agent && typeof agent === 'object' ? agent : {};

  let primary = find(a.primary_team);
  if (!primary) {
    adjusted.push(a.primary_team ? `"${a.primary_team}" is not in the Team Directory, so the front desk lead is the contact.` : 'The assistant gave no usable team, so the front desk lead is the contact.');
    primary = fallback;
  }
  const isFallback = primary === fallback;

  let secondary = isFallback ? null : find(a.secondary_team);
  if (secondary === primary) secondary = null;

  const templates = {
    high: `Escalate to the on-call contact (${primary.on_call_contact}) now and tell your lead.`,
    medium: `Post in ${primary.escalation_channel} and confirm how many customers are affected.`,
    low: 'Log it and watch for more reports.',
  };
  const needsEscalation = severity_hint === 'high' && a.action_type !== 'escalate_now';
  const wrongEscalation = severity_hint === 'low' && a.action_type === 'escalate_now';
  let first_action = a.first_action;
  // The model must not hand out contact details: those come from the sheet only.
  const hasContact = /@|#\w|\+?\d[\d\s().-]{6,}\d/.test(first_action || '');
  if (isFallback || hasContact || !first_action || !a.action_type || needsEscalation || wrongEscalation) {
    if (hasContact) adjusted.push('The suggested first action contained contact details, so a standard one is used.');
    else if (!isFallback && first_action && a.action_type) adjusted.push(`The suggested first action did not fit a ${severity_hint} severity incident, so a standard one is used.`);
    first_action = templates[severity_hint] || templates.medium;
  }

  let tone = a.tone;
  const wanted = urgency === 'prolonged' ? 'apologetic_update' : urgency === 'new' ? 'acknowledge' : tone;
  if (tone && wanted !== tone) adjusted.push(`The tone was changed to suit a ${urgency} incident.`);
  tone = wanted || 'acknowledge';

  // The agent's reasoning describes the team it chose, so it is dropped when we fell back.
  const reasoning_short = isFallback ? '' : String(a.reasoning_short || '');
  return { primary, secondary, first_action, tone, reasoning_short, adjusted };
}

if (typeof module !== 'undefined') module.exports = { validate };
