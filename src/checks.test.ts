import { describe, expect, it } from 'vitest';
import { appearsIn, checkValues, findDates, findMissed, findMoney, lintLine, restoreValues, disputedValues, findAmounts } from './checks';

const letter = `Dear Sam Example,
Your council tax bill for 2026 to 2027 is £1,250.00.
You must pay your first instalment of £125.00 by 14 December 2026.
If you do not pay by 14/12/2026 we may add a fee of £70.`;

describe('findDates', () => {
  it('finds written and numeric dates, keeping the longest match', () => {
    expect(findDates(letter)).toEqual(['14 December 2026', '14/12/2026']);
  });
  it('finds US style dates', () => {
    expect(findDates('Pay by December 4, 2026.')).toEqual(['December 4, 2026']);
  });
});

describe('real bill formats (council tax sample)', () => {
  const bill = 'Date of issue: 05-FEB-2025\nAmount you must pay 1051.14\nCharge £\n25% Reduction';
  it('finds DD-MON-YYYY dates', () => {
    expect(findDates(bill)).toEqual(['05-FEB-2025']);
  });
  it('does not join a £ sign to a number on the next line', () => {
    expect(findMoney(bill)).toEqual([]);
  });
  it('accepts £ added to an amount printed without it, with exact digits', () => {
    expect(checkValues(bill, 'You must pay £1051.14.')[0].ok).toBe(true);
    expect(checkValues(bill, 'You must pay £1051.').map((c) => c.ok)).toEqual([false]);
  });
});

describe('findMoney', () => {
  it('finds pound amounts without rounding', () => {
    expect(findMoney(letter)).toEqual(['£1,250.00', '£125.00', '£70']);
  });
});

describe('checkValues', () => {
  it('passes values copied exactly', () => {
    const out = checkValues(letter, 'Pay £125.00 by 14 December 2026.');
    expect(out.every((c) => c.ok)).toBe(true);
  });
  it('flags a wrong deadline', () => {
    const out = checkValues(letter, 'Pay by 4 December 2026.');
    expect(out).toEqual([{ value: '4 December 2026', kind: 'date', ok: false }]);
  });
  it('flags a rounded amount', () => {
    const out = checkValues(letter, 'The bill is £1,250.');
    expect(out[0].ok).toBe(false);
  });
});

describe('findMissed', () => {
  it('lists letter values the output never mentions', () => {
    expect(findMissed(letter, 'Pay £125.00 by 14 December 2026.')).toEqual(['14/12/2026', '£1,250.00', '£70']);
  });
});

describe('appearsIn', () => {
  it('ignores case and spacing', () => {
    expect(appearsIn(letter, '14   december 2026')).toBe(true);
  });
});

describe('restoreValues', () => {
  it('swaps re-formatted values for the letter wording (seen from Nano)', () => {
    const r = restoreValues(letter, 'First payment is due on December 14, 2026. It is £1250.00.');
    expect(r.text).toBe('First payment is due on 14 December 2026. It is £1,250.00.');
    expect(checkValues(letter, r.text).every((c) => c.ok)).toBe(true);
  });
  it('leaves a wrong value alone so it is still flagged', () => {
    const r = restoreValues(letter, 'Pay by 4 December 2026. It is £1,250.50.');
    expect(r.fixes).toEqual([]);
    expect(checkValues(letter, r.text).some((c) => !c.ok)).toBe(true);
  });
});

describe('disputedValues', () => {
  it('flags values where two reads of the photo disagree (seen on a blurry photo)', () => {
    const transcript = 'Your bill is £3,250. Pay £125.00 by 14 December 2026. Fee £75.';
    const second = { dates: ['14 December 2026'], amounts: ['£1,250.00', '£125.00', '£70'] };
    expect(disputedValues(transcript, second)).toEqual(['£3,250', '£75']);
  });
  it('accepts the same value written differently', () => {
    expect(disputedValues('Pay £125.00 by 14/12/2026.', { dates: ['14 December 2026'], amounts: ['£125'] })).toEqual([]);
  });
});

describe('findAmounts', () => {
  it('finds bare amounts with pence but not dates', () => {
    expect(findAmounts('BALANCE IS 232.00 on 14.12.2026. Pay £125.00 or 1,051.14')).toEqual(['£125.00', '232.00', '1,051.14']);
  });
  it('cross-checks bare amounts (seen: 232.00 read as 232.20 on a real bill)', () => {
    const transcript = 'YOUR 2024/25 COUNCIL TAX ACCOUNT BALANCE IS 232.20';
    expect(disputedValues(transcript, { dates: [], amounts: ['232.00'] })).toEqual(['232.20']);
    expect(disputedValues(transcript, { dates: [], amounts: ['£232.20'] })).toEqual([]);
  });
});

describe('phone numbers (QA: a wrong digit means a wrong call)', () => {
  const letter = 'Call us free on 0800 000 0002. Clinic (01234) 567890.';
  it('accepts numbers copied exactly, in any spacing', () => {
    expect(checkValues(letter, 'Call 0800 000 0002.').every((c) => c.ok)).toBe(true);
    expect(checkValues(letter, 'Call 01234 567890.').every((c) => c.ok)).toBe(true);
  });
  it('flags a number with a wrong digit', () => {
    expect(checkValues(letter, 'Call 0800 000 0012.')).toEqual([{ value: '0800 000 0012', kind: 'phone', ok: false }]);
  });
});

describe('lintLine', () => {
  it('accepts a good Easy Read line', () => {
    expect(lintLine('You need to pay £125.00.')).toEqual([]);
  });
  it('flags long lines', () => {
    expect(lintLine('one two three four five six seven eight nine ten eleven twelve thirteen')[0].rule).toBe('too-long');
  });
  it('flags colons and brackets', () => {
    expect(lintLine('Pay this: now (please)')[0].rule).toBe('punctuation');
  });
  it('flags two ideas on one line (seen from Nano)', () => {
    expect(lintLine('The test is on Tuesday 2 December 2026. The time is 8:40am.').map((i) => i.rule)).toEqual(['two-ideas']);
  });
  it('allows a colon inside a time', () => {
    expect(lintLine('Your appointment is at 8:40am.')).toEqual([]);
  });
  it('flags false reassurance', () => {
    expect(lintLine('You do not need to do anything.').map((i) => i.rule)).toContain('banned-phrase');
  });
});
