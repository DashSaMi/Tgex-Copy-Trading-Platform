import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeLanguage, detectLanguagePriority } from './languageDetection';

test('language normalization maps supported tags and rejects unknown values', () => {
  assert.equal(normalizeLanguage('fa'), 'fa');
  assert.equal(normalizeLanguage('fa-IR'), 'fa');
  assert.equal(normalizeLanguage('FA_IR'), 'fa');
  assert.equal(normalizeLanguage('persian'), 'fa');
  assert.equal(normalizeLanguage('farsi'), 'fa');
  assert.equal(normalizeLanguage('en'), 'en');
  assert.equal(normalizeLanguage('en-US'), 'en');
  assert.equal(normalizeLanguage('EN_GB'), 'en');
  assert.equal(normalizeLanguage('english'), 'en');
  assert.equal(normalizeLanguage('de-DE'), null);
  assert.equal(normalizeLanguage(''), null);
  assert.equal(normalizeLanguage(null), null);
  assert.equal(normalizeLanguage(undefined), null);
});

test('language priority: saved preference always wins over URL, browser and timezone', () => {
  assert.equal(
    detectLanguagePriority({
      savedLanguage: 'en',
      urlLanguage: 'fa',
      browserLanguages: ['fa-IR'],
      timeZone: 'Asia/Tehran'
    }),
    'en'
  );
  assert.equal(
    detectLanguagePriority({
      savedLanguage: 'fa',
      urlLanguage: 'en',
      browserLanguages: ['en-US'],
      timeZone: 'Europe/Berlin'
    }),
    'fa'
  );
});

test('language priority: explicit URL choice beats browser and timezone when nothing is saved', () => {
  assert.equal(
    detectLanguagePriority({
      urlLanguage: 'fa',
      browserLanguages: ['en-US'],
      timeZone: 'Europe/Berlin'
    }),
    'fa'
  );
  assert.equal(
    detectLanguagePriority({
      urlLanguage: 'en',
      browserLanguages: ['fa-IR'],
      timeZone: 'Asia/Tehran'
    }),
    'en'
  );
});

test('language priority: browser preference beats geographic fallback', () => {
  assert.equal(
    detectLanguagePriority({
      browserLanguages: ['en-US', 'fa-IR'],
      timeZone: 'Asia/Tehran'
    }),
    'en'
  );
  assert.equal(
    detectLanguagePriority({
      browserLanguages: ['fa-IR', 'en-US'],
      timeZone: 'Europe/Berlin'
    }),
    'fa'
  );
  assert.equal(
    detectLanguagePriority({
      browserLanguages: ['de-DE', 'fa-IR', 'en-US'],
      timeZone: 'Europe/Berlin'
    }),
    'fa'
  );
  assert.equal(
    detectLanguagePriority({
      browserLanguages: 'de-DE, en-GB, fa-IR',
      timeZone: 'Asia/Tehran'
    }),
    'en'
  );
});

test('language priority: timezone is only a secondary fallback, English is final default', () => {
  assert.equal(detectLanguagePriority({ browserLanguages: ['de-DE'], timeZone: 'Asia/Tehran' }), 'fa');
  assert.equal(detectLanguagePriority({ browserLanguages: ['de-DE'], timeZone: 'Europe/Berlin' }), 'en');
  assert.equal(detectLanguagePriority({ browserLanguages: [], timeZone: 'Asia/Tehran' }), 'fa');
  assert.equal(detectLanguagePriority({ browserLanguages: [], timeZone: '' }), 'en');
  assert.equal(detectLanguagePriority({}), 'en');
});
