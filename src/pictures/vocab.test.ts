import { describe, expect, it } from 'vitest';
import { CATEGORY_FALLBACK, matchPicture, VOCAB } from './vocab';

describe('picture vocabulary', () => {
  it('has unique ids, and every fallback exists', () => {
    const ids = VOCAB.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of Object.values(CATEGORY_FALLBACK)) expect(ids).toContain(id);
  });

  it('never puts letter-like details in a scene', () => {
    for (const p of VOCAB) expect(p.scene).not.toMatch(/£\d|\d{3,}|@/);
  });
});

describe('matchPicture (lines seen from Nano)', () => {
  it.each([
    ['You need to pay £1051.14.', 'pay-bill'],
    ['You pay monthly with Direct Debit.', 'direct-debit'],
    ['Your blood test is on Tuesday 2 December 2026.', 'blood-test'],
    ['Do not eat anything for 10 to 12 hours.', 'no-food'],
    ['You can drink water before the test.', 'water'],
    ['Call 0100 000 0001 at least 24 hours before.', 'phone-call'],
    ['We might install a prepayment meter.', 'meter'],
    ['You might get a fine if you do not tell us.', 'fine-penalty'],
    ['Your 2024/25 balance is £232.00.', 'owe-money'],
    ['There is a 25% discount for single occupancy.', 'discount'],
    ['Citizens Advice can help you.', 'help-advice'],
    ['Bring a list of all your medicines.', 'medicine'],
    ['The time is 8:40am.', 'time'],
    ['Exampleton Council sent you a bill.', 'bill'],
    ['If you cannot come, call the surgery.', 'missed'],
    ['Call the surgery if you miss it.', 'missed'],
    ['Missing the test can delay your treatment.', 'missed'],
    // QA: money was read as a time, and a title as a missed appointment.
    ['Your payment is £57.45 a week.', 'pay-bill'],
    ['It is about Miss Smith.', 'letter'],
    ['We are open 8am to 6pm.', 'time'],
  ])('%s -> %s', (text, id) => {
    expect(matchPicture(text, 'other')).toBe(id);
  });

  it('falls back to the category picture', () => {
    expect(matchPicture('Thank you for reading.', 'health')).toBe('doctor');
  });
});
