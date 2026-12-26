import { Label } from '../ui/label';
import { editable, groupDigits, parsePasted, typedAmount } from '@/lib/amount';
import { cn } from '@/lib/utils';

const CURRENCY_SYMBOL: Record<string, string> = { KRW: '₩', IDR: 'Rp' };

// The big amount of the Add, Edit and transfer forms: separators while typing, a plain string for the form
export function AmountField({ id, label, currency, value, onChange, ref }: {
  id: string;
  label: string;
  currency?: string;
  value: string;
  onChange: (amount: string) => void;
  ref?: React.Ref<HTMLInputElement>;
}) {
  // Shows `text` with its separators and the cursor behind the same digit as before
  const edit = (field: HTMLInputElement, text: string, cursor: number) => {
    // With the period deleted, what follows the cursor were decimals
    if (value.includes('.') && !text.includes('.')) text = text.slice(0, cursor);
    const amount = typedAmount(text, value);
    const shown = groupDigits(amount);
    let at = shown.length;
    for (let right = editable(text, value).slice(cursor).replace(/\D/g, '').length; right > 0 && at > 0; at--) if (shown[at - 1] !== ',') right--;
    if (shown[at - 1] === ',') at--;
    // Set here, before React does: it would put the cursor at the end
    field.value = shown;
    field.setSelectionRange(at, at);
    if (amount !== value) onChange(amount);
  };

  // Deleting a separator would change nothing: step over it, and the browser deletes the digit behind it
  const onKeyDown = ({ key, currentTarget: field }: React.KeyboardEvent<HTMLInputElement>) => {
    const at = field.selectionStart ?? 0;
    if (at !== field.selectionEnd) return;
    const isSeparator = (i: number) => /[,.]/.test(field.value.charAt(i));
    if (key === 'Backspace' && isSeparator(at - 1)) field.setSelectionRange(at - 1, at - 1);
    if (key === 'Delete' && isSeparator(at)) field.setSelectionRange(at + 1, at + 1);
  };

  const onPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = parsePasted(e.clipboardData.getData('text'));
    if (!pasted) return;
    const field = e.currentTarget;
    const before = field.value.slice(0, field.selectionStart ?? undefined) + pasted;
    edit(field, before + field.value.slice(field.selectionEnd ?? undefined), before.length);
  };

  return (
    <div>
      <Label htmlFor={id} className="text-xs text-muted-foreground">{label}</Label>
      <div className="mt-1 flex items-baseline gap-2">
        {/* Keeps its place until the wallet has loaded, or the amount would jump aside */}
        <span className={cn('text-2xl font-bold text-muted-foreground', !currency && 'invisible')}>{CURRENCY_SYMBOL[currency ?? 'KRW'] ?? ''}</span>
        <input
          ref={ref}
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="0"
          required
          value={groupDigits(value)}
          onChange={(e) => edit(e.target, e.target.value, e.target.selectionStart ?? e.target.value.length)}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          className="w-full bg-transparent text-[32px] font-bold leading-tight tracking-tight tabular-nums outline-none placeholder:text-muted-foreground/50"
        />
      </div>
    </div>
  );
}
