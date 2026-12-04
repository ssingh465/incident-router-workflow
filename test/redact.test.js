const test = require('node:test');
const assert = require('node:assert');
const { redact } = require('../src/redact.js');

test('redact masks an email address', () => {
  const r = redact('customer jane.doe@example.com says checkout fails');
  assert.strictEqual(r.text, 'customer [EMAIL] says checkout fails');
  assert.strictEqual(r.counts.email, 1);
});

test('redact masks two emails in one string', () => {
  const r = redact('a@x.com and b.c@y.org');
  assert.strictEqual(r.text, '[EMAIL] and [EMAIL]');
  assert.strictEqual(r.counts.email, 2);
});

test('redact masks an international phone number', () => {
  const r = redact('call +91 98765 43210 back');
  assert.strictEqual(r.text, 'call [PHONE] back');
  assert.strictEqual(r.counts.phone, 1);
});

test('redact masks a bracketed phone number', () => {
  const r = redact('reach me on (555) 123-4567');
  assert.strictEqual(r.text, 'reach me on [PHONE]');
});

test('redact masks a card-like number', () => {
  const r = redact('card 4111 1111 1111 1111 was declined');
  assert.strictEqual(r.text, 'card [NUMBER] was declined');
  assert.strictEqual(r.counts.number, 1);
});

test('redact masks key-like tokens', () => {
  for (const secret of ['sk_live_abc123def456ghi789jkl', 'AKIAIOSFODNN7EXAMPLE', 'Bearer abc.def']) {
    const r = redact(`error with ${secret} shown`);
    assert.strictEqual(r.text, 'error with [SECRET] shown', secret);
    assert.strictEqual(r.counts.secret, 1);
  }
});

test('redact returns empty text and zero counts for empty or undefined input', () => {
  for (const input of ['', undefined, null]) {
    const r = redact(input);
    assert.strictEqual(r.text, '');
    assert.deepStrictEqual(r.counts, { email: 0, phone: 0, number: 0, secret: 0 });
  }
});

test('redact leaves ordinary text unchanged', () => {
  const text = 'checkout fails for 200 customers on order 48213 since 10:45';
  const r = redact(text);
  assert.strictEqual(r.text, text);
  assert.deepStrictEqual(r.counts, { email: 0, phone: 0, number: 0, secret: 0 });
});

test('redact masks a phone number written with dots', () => {
  assert.strictEqual(redact('call 555.123.4567 now').text, 'call [PHONE] now');
});

test('redact masks secrets containing slash, plus or equals characters', () => {
  assert.strictEqual(redact('key wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY shown').text, 'key [SECRET] shown');
  assert.strictEqual(redact('header Basic dXNlcjpwYXNzd29yZA== shown').text, 'header [SECRET] shown');
});

test('redact masks a value given after a secret-like label even when it is only letters', () => {
  assert.strictEqual(redact('error token=abcdefghijklmnopqrstuvwxyzABCD shown').text, 'error [SECRET] shown');
});

test('redact masks short keys with a known prefix', () => {
  assert.strictEqual(redact('saw sk_live_x1 in the error').text, 'saw [SECRET] in the error');
});
