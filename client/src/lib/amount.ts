// An amount in a form is a plain string such as "48500" or "48500.5". Typing gives whole amounts only; decimals come from
// the server (a photo, a synced row) and stay until the amount is edited.

/** For display: "48500.5" gives "48,500.5". On the string: Number would change very long amounts. */
export const groupDigits = (amount: string): string => {
  const [whole, ...decimals] = amount.split('.');
  return [whole.replace(/\B(?=(\d{3})+$)/g, ','), ...decimals].join('.');
};

const wholeDigits = (text: string) => text.replace(/\D/g, '').replace(/^0+(?=\d)/, '');

/** A pasted amount in any notation, without its decimals; '' when it holds no digit */
export function parsePasted(text: string): string {
  const amount = text.replace(/[^\d.,]/g, '').replace(/^[.,]+|[.,]+$/g, '');
  const last = Math.max(amount.lastIndexOf('.'), amount.lastIndexOf(','));
  const both = amount.includes('.') && amount.includes(',');
  // The last separator starts decimals when it is the second kind ("1.000,00") or no three digits follow ("48.5")
  const decimals = last !== -1 && (both || amount.length - last - 1 !== 3);
  return wholeDigits(decimals ? amount.slice(0, last) : amount);
}

/** The part of the field's text that counts: decimals go once the amount is edited */
export const editable = (text: string, previous: string): string => (previous.includes('.') ? text.split('.')[0] : text);

/** The field's new text gives the new amount. A comma is only ever a separator here: "48,50" is 4850. */
export const typedAmount = (text: string, previous: string): string => wholeDigits(editable(text, previous));
