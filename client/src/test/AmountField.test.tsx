import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AmountField } from '@/components/finance/amount-field';

const onChange = vi.fn();
afterEach(() => onChange.mockClear());

// The field as a form uses it, with the cursor (or a selection) at `from`..`to`
function show(start: string, from?: number, to = from) {
  const Form = () => {
    const [value, setValue] = useState(start);
    return <AmountField id="a" label="Amount" currency="KRW" value={value} onChange={(v) => { onChange(v); setValue(v); }} />;
  };
  render(<Form />);
  const field = screen.getByLabelText<HTMLInputElement>('Amount');
  field.focus();
  if (from !== undefined) field.setSelectionRange(from, to!);
  return field;
}
// "48|9,500": the text with its cursor
const look = (f: HTMLInputElement) => `${f.value.slice(0, f.selectionStart!)}|${f.value.slice(f.selectionEnd!)}`;

describe('AmountField', () => {
  it('shows the currency and separators while typing, and gives a plain amount', async () => {
    const field = show('');
    await userEvent.keyboard('48500');
    expect(look(field)).toBe('48,500|');
    expect(onChange).toHaveBeenLastCalledWith('48500');
    expect(screen.getByText('₩')).toBeInTheDocument();
    expect(field).toHaveAttribute('inputmode', 'numeric');
  });

  it.each([
    ['typing 9 after 48', '48500', 2, '9', '489|,500'],
    ['typing 1 in front', '48500', 0, '1', '1|48,500'],
    ['Backspace right after the comma', '48500', 3, '{Backspace}', '4|,500'],
    ['Delete right before the comma', '48500', 2, '{Delete}', '4,8|00'],
    ['a letter changes nothing', '48500', 2, 'x', '48|,500'],
    ['Backspace right after the period takes the digit before it', '48500.5', 7, '{Backspace}', '4,850|'],
    ['typing before the decimals drops them', '48500.5', 0, '1', '1|48,500'],
  ])('%s', async (_, start, at, keys, result) => {
    const field = show(start, at);
    await userEvent.keyboard(keys);
    expect(look(field)).toBe(result);
  });

  it('typing over a selection that holds the period does not turn decimals into digits', async () => {
    const field = show('48500.5', 4, 7);
    await userEvent.keyboard('9');
    expect(field.value).toBe('4,859');
  });

  it('a paste replaces the selection; one without digits changes nothing', async () => {
    const field = show('48500', 0, 6);
    await userEvent.paste('Rp 1.250.000,00');
    expect(look(field)).toBe('1,250,000|');
    onChange.mockClear();
    await userEvent.paste('abc');
    expect(look(field)).toBe('1,250,000|');
    expect(onChange).not.toHaveBeenCalled();
  });
});
