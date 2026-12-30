export interface Customer {
  name: string;
  email: string;
}

export interface CartLine {
  name: string;
  price: number;
  quantity: number;
}

export interface Cart {
  customer: Customer;
  lines: CartLine[];
  couponCode: string | null;
}

/** A purchase, as it was saved the day it was made. */
export interface Order extends Cart {
  id: number;
  /** For example, '2027-01-13'. */
  placedAt: string;
  discount: number;
  total: number;
}

export interface Email {
  to: string;
  subject: string;
  body: string;
}
