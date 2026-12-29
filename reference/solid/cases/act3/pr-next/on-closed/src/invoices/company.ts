import type { InvoiceKind } from './invoice';

export const companyInvoice: InvoiceKind = {
  letter: 'A',
  buyer: (customer) => `Razón social: ${customer.name}`,
  taxLine: (customer) => `CUIT: ${customer.taxNumber}`,
};
