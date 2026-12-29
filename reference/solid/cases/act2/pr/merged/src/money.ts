export type FormatPrice = (amount: number) => string;

export function formatPesos(amount: number): string {
  return `$ ${String(amount).replace(/\B(?=(\d{3})+$)/g, '.')}`;
}

/** Prices include VAT: this is the part of an amount that is VAT. */
export function vatIncluded(amount: number): number {
  return amount - Math.round(amount / 1.21);
}
