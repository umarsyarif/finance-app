import { describe, expect, it } from 'vitest';
import { groupDigits, parsePasted, typedAmount } from '@/lib/amount';

describe('groupDigits', () => {
  it('puts a comma after every three digits, and keeps decimals as they are', () => {
    expect(['', '500', '48500', '48500.5', '999999999999', '12345678901234567890'].map(groupDigits))
      .toEqual(['', '500', '48,500', '48,500.5', '999,999,999,999', '12,345,678,901,234,567,890']);
  });
});

describe('parsePasted', () => {
  it.each([
    ['48,500', '48500'], ['Rp 48.500', '48500'], ['Rp. 48.500', '48500'], ['48,500.00', '48500'], ['₩48,500', '48500'], ['1.000.000,00', '1000000'],
    ['1,234.5', '1234'], ['48,500.1234', '48500'], ['48,500.000', '48500'], [' 48 500원 ', '48500'], ['48500.', '48500'], ['48500', '48500'], ['abc', ''], ['', ''],
    // Only the first number, and a period after more than three digits is a decimal one
    ['Rp 48.500 (2x)', '48500'], ['₩48,500 x 2', '48500'], ['48,500원 2026-12-25', '48500'], ['12,500원 승인 14:20', '12500'], ['48500.000', '48500'], ['1 234 567,89', '1234567'], ['48,500 200', '48500'],
  ])('pasting "%s" gives "%s"', (text, amount) => expect(parsePasted(text)).toBe(amount));
});

describe('typedAmount', () => {
  it.each([
    ['a deleted digit, not decimals', '48,50', '48500', '4850'],
    ['a stray period', '48.,500', '48500', '48500'],
    ['a leading zero', '0500', '500', '500'],
    ['zero alone', '0', '', '0'],
    ['decimals go once the amount is edited', '148,500.5', '48500.5', '148500'],
    ['letters', '48,500x', '48500', '48500'],
    ['nothing left', '', '5', ''],
  ])('%s', (_, text, previous, amount) => expect(typedAmount(text, previous)).toBe(amount));
});
