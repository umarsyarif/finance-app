// An amount in a form is a plain string such as "48500" or "48500.5". Typing gives whole amounts only; decimals come from
// the server (a photo, a synced row) and stay until the amount is edited.

/** For display: "48500.5" gives "48,500.5". On the string: Number would change very long amounts. */
export const groupDigits = (amount: string): string => {
  const [whole, ...decimals] = amount.split('.');
  return [whole.replace(/\B(?=(\d{3})+$)/g, ','), ...decimals].join('.');
};

const wholeDigits = (text: string) => text.replace(/\D/g, '').replace(/^0+(?=\d)/, '');

/** The first amount in a pasted text, in any notation, without its decimals; '' when it holds no digit */
export function parsePasted(text: string): string {
  // "48 500" is one number, "48,500 200" is two
  const amount = (text.match(/\d{1,3}(?:\s\d{3})+(?!\d)(?:[.,]\d+)?|\d[\d.,]*/)?.[0] ?? '').replace(/\s|[.,]+$/g, '');
  const last = Math.max(amount.lastIndexOf('.'), amount.lastIndexOf(','));
  const both = amount.includes('.') && amount.includes(',');
  // The last separator starts decimals when it is the second kind ("1.000,00"), when no three digits follow ("48.5"),
  // or when more than three come before the first one ("48500.000")
  const decimals = last !== -1 && (both || amount.length - last - 1 !== 3 || /^\d{4}/.test(amount));
  return wholeDigits(decimals ? amount.slice(0, last) : amount);
}

/** The part of the field's text that counts: decimals go once the amount is edited */
export const editable = (text: string, previous: string): string => (previous.includes('.') ? text.split('.')[0] : text);

/** The field's new text gives the new amount. A comma is only ever a separator here: "48,50" is 4850. */
export const typedAmount = (text: string, previous: string): string => wholeDigits(editable(text, previous));
