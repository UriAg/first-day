export interface Coupon {
  code: string;
  percent: number;
  /** The last day it works, as 2027-01-17. `null` if it never ends. */
  lastDay: string | null;
}

const COUPONS: Coupon[] = [
  { code: 'VERANO20', percent: 20, lastDay: '2027-01-17' },
  { code: 'VUELTA10', percent: 10, lastDay: '2027-01-21' },
  { code: 'BIENVENIDA10', percent: 10, lastDay: null },
];

export function findCoupon(code: string | null): Coupon | undefined {
  return COUPONS.find((coupon) => coupon.code === code);
}
