export interface Coupon {
  code: string;
  percent: number;
  maxDiscount: number;
}

const COUPONS: Coupon[] = [
  { code: 'VERANO20', percent: 20, maxDiscount: 5000 },
  { code: 'BIENVENIDA10', percent: 10, maxDiscount: 5000 },
];

export function discountFor(code: string | null, subtotal: number): number {
  const coupon = COUPONS.find((coupon) => coupon.code === code);
  if (!coupon) return 0;
  return Math.min(Math.round((subtotal * coupon.percent) / 100), coupon.maxDiscount);
}
