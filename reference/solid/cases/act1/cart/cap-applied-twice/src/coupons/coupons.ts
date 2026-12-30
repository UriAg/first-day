export interface Coupon {
  code: string;
  percent: number;
}

const COUPONS: Coupon[] = [
  { code: 'VERANO20', percent: 20 },
  { code: 'BIENVENIDA10', percent: 10 },
];

export function findCoupon(code: string | null): Coupon | undefined {
  return COUPONS.find((coupon) => coupon.code === code);
}

export const MAX_COUPON_DISCOUNT = 5000;

export function percentageOf(subtotal: number, code: string | null): number {
  const coupon = findCoupon(code);
  return coupon ? Math.round((subtotal * coupon.percent) / 100) : 0;
}
