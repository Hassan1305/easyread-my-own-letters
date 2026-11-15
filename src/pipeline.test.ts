import { describe, expect, it } from 'vitest';
import { bestSource, parseStreamLine } from './pipeline';

describe('parseStreamLine', () => {
  it('reads "category | text"', () => {
    expect(parseStreamLine('money | You need to pay £45.00.')).toEqual({ category: 'money', text: 'You need to pay £45.00.' });
  });
  it('strips list markers and maps unknown categories to other', () => {
    expect(parseStreamLine('- 1. Bills | Pay it.')).toEqual({ category: 'other', text: 'Pay it.' });
  });
  it('ignores an echo of the format header', () => {
    expect(parseStreamLine('category | line')).toBeNull();
  });
  it('ignores rows without a bar', () => {
    expect(parseStreamLine('Here is your letter:')).toBeNull();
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
