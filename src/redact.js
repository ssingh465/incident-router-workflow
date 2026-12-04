// Masks emails, phone numbers, long digit runs and token-like secrets.
// Order matters: secrets first, then email, long numbers, then phones, so a
// digit run is never counted twice.
function redact(input) {
  const counts = { email: 0, phone: 0, number: 0, secret: 0 };
  let text = typeof input === 'string' ? input : '';

  const mask = (pattern, label, key) => {
    text = text.replace(pattern, () => {
      counts[key] += 1;
      return label;
    });
  };

  // Auth headers, labelled secrets, known key prefixes, then 20+ char tokens that
  // mix letters and digits (base64-style characters / + = included).
  mask(/\b(?:Bearer|Basic)\s+\S+/g, '[SECRET]', 'secret');
  mask(/\b(?:token|secret|password|passwd|pwd|api[_-]?key|access[_-]?key)\s*[=:]\s*\S+/gi, '[SECRET]', 'secret');
  mask(/\b(?:sk|pk|rk)_[A-Za-z0-9_]+|\bAKIA[0-9A-Z]{16}\b|\bghp_[A-Za-z0-9]+/g, '[SECRET]', 'secret');
  mask(
    /(?<![A-Za-z0-9_\-/+=])(?=[A-Za-z0-9_\-/+=]*[A-Za-z])(?=[A-Za-z0-9_\-/+=]*\d)[A-Za-z0-9_\-/+=]{20,}(?![A-Za-z0-9_\-/+=])/g,
    '[SECRET]',
    'secret'
  );
  mask(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g, '[EMAIL]', 'email');
  // A leading "+" means an international phone number, which the phone rule handles.
  mask(/(?<!\+)\b\d(?:[ -]?\d){11,}\b/g, '[NUMBER]', 'number');
  mask(
    /(?:\+\d{1,3}[ .-]?)?(?:\(\d{2,4}\)|\b\d{2,4})[ .-]?\d{3,5}[ .-]?\d{3,5}\b/g,
    '[PHONE]',
    'phone'
  );

  return { text, counts };
}

if (typeof module !== 'undefined') module.exports = { redact };
