// Derives severity_hint and urgency from the raw numbers and the text.
//
// Severity: base from users_affected (<50 low, 50-499 medium, >=500 high),
// raised one level (capped at high) when the text mentions money or security,
// because those incidents hurt more than the head-count suggests.
// Urgency: <15 min new, 15-60 ongoing, >60 prolonged.
const LEVELS = ['low', 'medium', 'high'];
const RISK_WORDS = /\b(charged|refund\w*|payment\w*|checkout|card\w*|breach\w*|hack\w*|data leak\w*|leak\w*)\b/i;

function toNumber(value, field) {
  const n = typeof value === 'number' ? value : Number(String(value ?? '').replace(/,/g, '').trim());
  if (String(value ?? '').trim() === '' || !Number.isFinite(n) || n < 0) {
    throw new Error(`Invalid input: ${field} must be a non-negative number (got "${value}")`);
  }
  return n;
}

function enrich(input) {
  const users = toNumber(input.users_affected, 'users_affected');
  const minutes = toNumber(input.minutes_since_start, 'minutes_since_start');

  let level = users >= 500 ? 2 : users >= 50 ? 1 : 0;
  const text = `${input.error_summary || ''} ${input.specific_error || ''}`;
  if (RISK_WORDS.test(text)) level = Math.min(level + 1, 2);

  const urgency = minutes < 15 ? 'new' : minutes <= 60 ? 'ongoing' : 'prolonged';
  return { severity_hint: LEVELS[level], urgency, users_affected: users, minutes_since_start: minutes };
}

if (typeof module !== 'undefined') module.exports = { enrich };
