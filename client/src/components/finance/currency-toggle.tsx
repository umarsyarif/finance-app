import { FilterChips } from './filter-chips';

// The currency switch of Home's Total card and of Assets; hidden when every wallet uses the same currency
export function CurrencyToggle({ currencies, value, onChange, onCard }: {
  currencies: string[];
  value: string;
  onChange: (c: string) => void;
  onCard?: boolean; // inside a card: no scrolling to the screen's edge
}) {
  if (currencies.length < 2) return null;
  return (
    <FilterChips
      label="Currency"
      options={currencies.map((c) => ({ value: c, label: c }))}
      value={value}
      onChange={onChange}
      onCard={onCard}
      className={onCard ? 'mx-0 overflow-visible px-0 pb-0' : undefined}
    />
  );
}
