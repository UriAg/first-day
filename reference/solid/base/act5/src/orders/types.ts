import type { ShippingKind } from '../shipping/shipping-kind';

export interface Customer {
  name: string;
  email: string;
  kind: 'person' | 'company';
  /** CUIL for a person, CUIT for a company. */
  taxNumber: string;
  address: string;
  wholesale: boolean;
}

export interface CartLine {
  name: string;
  price: number;
  quantity: number;
  onSale: boolean;
}

export interface Cart {
  customer: Customer;
  lines: CartLine[];
  couponCode: string | null;
  shipping: ShippingKind;
  gift: boolean;
}

export interface Order {
  id: number;
  placedAt: string;
  customer: Customer;
  lines: CartLine[];
  couponCode: string | null;
  shipping: ShippingKind;
  shippingPrice: number;
  gift: boolean;
  discount: number;
  total: number;
}

export interface Email {
  to: string;
  subject: string;
  body: string;
}
