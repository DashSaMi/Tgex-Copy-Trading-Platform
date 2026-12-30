import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeEmailAddress,
  isValidEmailAddress,
  MAX_EMAIL_LENGTH
} from './emailService';

test('email address normalization preserves full 26-char .com addresses without truncation', () => {
  const raw = 'Teamupai.Support@Gmail.com';
  assert.equal(raw.length, 26);
  const normalized = normalizeEmailAddress(raw);
  assert.equal(normalized, 'teamupai.support@gmail.com');
  assert.equal(normalized.length, 26);
  assert.equal(normalized.endsWith('.com'), true);
  assert.equal(isValidEmailAddress(normalized), true);
});

test('email validation accepts standard addresses and rejects missing TLD/whitespace/overlong values', () => {
  assert.equal(isValidEmailAddress('teamupai.support@gmail.com'), true);
  assert.equal(isValidEmailAddress('user.name+tag@sub.domain.co'), true);
  assert.equal(isValidEmailAddress('teamupai.support@gmail'), false);
  assert.equal(isValidEmailAddress('teamupai.support @gmail.com'), false);
  assert.equal(isValidEmailAddress(`${'a'.repeat(MAX_EMAIL_LENGTH)}@x.com`), false);
  assert.equal(isValidEmailAddress(''), false);
});
