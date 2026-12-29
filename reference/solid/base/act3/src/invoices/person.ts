import type { InvoiceKind } from './invoice';

export const personInvoice: InvoiceKind = {
  letter: 'B',
  buyer: (customer) => `Cliente: ${customer.name}`,
};
