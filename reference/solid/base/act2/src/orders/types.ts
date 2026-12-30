export interface Customer {
  name: string;
  email: string;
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
}

export interface Order {
  id: number;
  placedAt: string;
  customer: Customer;
  lines: CartLine[];
  couponCode: string | null;
  discount: number;
  total: number;
}

export interface Email {
  to: string;
  subject: string;
  body: string;
}
