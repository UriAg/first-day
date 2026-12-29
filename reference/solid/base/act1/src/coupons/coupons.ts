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
