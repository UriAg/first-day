import { linesTotal } from '../orders/lines-total';
import type { Cart } from '../orders/types';
import { findCoupon } from './coupons';

const THOUSAND = 1000;

export const couponDiscount = ({ lines, couponCode }: Cart): number => {
  const { percent } = findCoupon(couponCode) ?? { percent: 0 };
  let discount = Math.round(linesTotal(lines) * percent * 0.01);
  if (discount > 5 * THOUSAND) {
    discount = 5 * THOUSAND;
  }
  return discount;
};
