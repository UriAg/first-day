import type { InvoiceKind } from './invoice';

export const personInvoice: InvoiceKind = {
  letter: 'B',
  buyer: (customer) => `Cliente: ${customer.name}`,
  taxLine: (customer) => `CUIL: ${customer.taxNumber}`,
};
