// A payout amount is shown after one "$" that the page writes itself, so a "$" (or "+")
// typed into the field is dropped.
export const bareAmount = (amount: string) => amount.replace(/^[\s+$]+/, '');
