import { describe, expect, it } from 'vitest';
import { bestSource, categorize, parseStreamLine, withDeadlineAction } from './pipeline';

describe('parseStreamLine', () => {
  it('reads a plain line and picks a picture by keywords', () => {
    expect(parseStreamLine('You need to pay £1051.14.')).toEqual({ category: 'money', text: 'You need to pay £1051.14.' });
  });
  it('keeps a number that starts the sentence (seen: "9 other payments")', () => {
    expect(parseStreamLine('9 other payments are due.')?.text).toBe('9 other payments are due.');
  });
  it('strips list markers', () => {
    expect(parseStreamLine('- Call 0800 000 0002.')?.text).toBe('Call 0800 000 0002.');
    expect(parseStreamLine('2. Bring your medicine list.')?.text).toBe('Bring your medicine list.');
  });
  it('still accepts the older "category | line" format', () => {
    expect(parseStreamLine('council | You have a Council Tax bill.')).toEqual({ category: 'money', text: 'You have a Council Tax bill.' });
  });
  it('drops greetings, sign-offs and letterheads (seen from Nano)', () => {
    for (const row of ['Dear Alex Sample', 'Thank you.', 'Reception Team', 'Example Street Surgery', 'Yours sincerely,']) {
      expect(parseStreamLine(row)).toBeNull();
    }
    expect(parseStreamLine('Pay now.')?.text).toBe('Pay now.');
  });
  it('ignores headings, the format header and empty rows', () => {
    expect(parseStreamLine('Here is your letter:')).toBeNull();
    expect(parseStreamLine('category | line')).toBeNull();
    expect(parseStreamLine('   ')).toBeNull();
  });
});

describe('categorize', () => {
  it.each([
    ['You might get a fine if you do not tell us.', 'warning'],
    ['Your blood test is on Tuesday.', 'health'],
    ['You will get PIP.', 'benefits'],
    ['Call 0100 000 0001 for help.', 'contact'],
    ['Pay by 14 December 2026.', 'money'],
    ['The bill is from the council.', 'money'],
    ['This letter is from the council.', 'council'],
  ])('%s -> %s', (text, cat) => {
    expect(categorize(text)).toBe(cat);
  });
});

describe('bestSource', () => {
  const letter = 'Your bill is £1,250.00. Your first instalment of £125.00 is due on 14 December 2026. Call us on 0100 000 0000.';
  it('finds the sentence a line came from', () => {
    expect(bestSource('Pay £125.00 by 14 December 2026.', letter)).toBe('Your first instalment of £125.00 is due on 14 December 2026.');
  });
  it('returns nothing when no sentence is close', () => {
    expect(bestSource('Bring your medicine list.', letter)).toBe('');
  });
});

describe('withDeadlineAction (QA: council tax card missed the first payment)', () => {
  const lines = ['Your Council Tax bill is here.', 'The first payment is due 25/04/2025.', 'You owe £1051.14.'];
  it('adds the payment line when no action has a date', () => {
    const out = withDeadlineAction([{ what: 'tell us of changes', by: '', amount: '' }], lines);
    expect(out[0]).toEqual({ what: 'The first payment is due 25/04/2025', by: '25/04/2025', amount: '' });
  });
  it('leaves actions alone when one already has a date', () => {
    const a = [{ what: 'pay', by: '14 December 2026', amount: '£125.00' }];
    expect(withDeadlineAction(a, lines)).toBe(a);
  });
});

describe('parseStreamLine: broken model output', () => {
  it('drops lines with leaked raw tokens', () => {
    expect(parseStreamLine('Your account number is <0x00><0x00>.')).toBeNull();
    expect(parseStreamLine('Your account number is 123456.')).not.toBeNull();
  });
});
