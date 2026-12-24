// Unit tests for display formatting helpers. Run: npm test
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { formatDuration, relativeDayLabel } from '../lib/types.ts';

describe('formatDuration', () => {
  it('minutes under an hour', () => {
    assert.equal(formatDuration(30), '30 דק׳');
    assert.equal(formatDuration(45), '45 דק׳');
  });
  it('whole and half hours in Hebrew', () => {
    assert.equal(formatDuration(60), 'שעה');
    assert.equal(formatDuration(90), 'שעה וחצי');
    assert.equal(formatDuration(120), 'שעתיים');
    assert.equal(formatDuration(180), '3 שעות');
  });
  it('mixed hours and minutes', () => {
    assert.equal(formatDuration(75), 'שעה ו־15 דק׳');
    assert.equal(formatDuration(150), 'שעתיים ו־30 דק׳');
  });
});

describe('relativeDayLabel (Israel calendar day)', () => {
  const now = new Date('2026-12-24T08:00:00Z'); // 10:00 in Israel
  it('today / tomorrow / yesterday', () => {
    assert.equal(relativeDayLabel('2026-12-24T15:00:00Z', now), 'היום');
    assert.equal(relativeDayLabel('2026-12-25T08:00:00Z', now), 'מחר');
    assert.equal(relativeDayLabel('2026-12-23T08:00:00Z', now), 'אתמול');
    assert.equal(relativeDayLabel('2026-12-28T08:00:00Z', now), null);
  });
  it('uses the Jerusalem date, not UTC', () => {
    const lateEvening = new Date('2026-12-24T21:30:00Z'); // 23:30 in Israel, Dec 24
    assert.equal(relativeDayLabel('2026-12-24T22:30:00Z', lateEvening), 'מחר'); // 00:30 Dec 25 in Israel
  });
});
