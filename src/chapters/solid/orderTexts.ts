/**
 * How each order, each document and each mark is called. Acts 2 to 5 need them when they come back:
 * their pages are still to be made (`actCards.ts`, `ACTS_OFFERED`).
 */
import type { MismatchCode, RowId } from './views';

/** A function that the story left for the player to write: it is not that their code broke. */
export const isNotWritten = (message: string): boolean => / is not written yet$/.test(message);

/** By the order's id in `SAMPLES`: its name in the list, and what makes it different. */
export const ORDER_TITLES: Readonly<Record<string, { title: string; detail: string }>> = {
  // Act 1
  'ana-cart': { title: 'Carrito de Ana Ríos', detail: '2 Lámpara · cupón VERANO20' },
  'order-1893': { title: 'Pedido 1893', detail: '2 Lámpara · cupón VERANO20' },
  'order-1907': { title: 'Pedido 1907', detail: '3 Silla · cupón VERANO20' },
  'order-1931': { title: 'Pedido 1931', detail: '1 Manta' },
  'order-1985': { title: 'Pedido 1985', detail: '2 Taza · cupón VERANO20' },
  'order-2064': { title: 'Pedido 2064', detail: '4 Silla · cupón VERANO20' },
  'order-2071': { title: 'Pedido 2071', detail: '2 Lámpara · cupón VERANO20' },
  // Act 2
  'sunday-20-59': { title: 'Domingo, 20:59', detail: 'cupón VERANO20' },
  'sunday-21-00': { title: 'Domingo, 21:00', detail: 'cupón VERANO20' },
  'sunday-22-00': { title: 'Domingo, 22:00', detail: 'cupón VERANO20' },
  'sunday-23-59': { title: 'Domingo, 23:59', detail: 'cupón VERANO20' },
  'monday-00-00': { title: 'Lunes, 00:00', detail: 'cupón VERANO20' },
  'monday-10-00': { title: 'Ahora, lunes 10:00', detail: 'cupón VERANO20, vencido' },
  'panel-today': { title: 'Panel de Ventas: hoy', detail: '1 Silla · cupón VUELTA10' },
  'panel-thursday': {
    title: 'Panel de Ventas: jueves, 22:00',
    detail: '1 Silla · cupón VUELTA10',
  },
  'panel-friday': { title: 'Panel de Ventas: viernes', detail: '1 Silla · cupón VUELTA10' },
  'unshipped-approved': { title: 'Tarjeta aprobada', detail: 'Pedido 1042' },
  'unshipped-declined': { title: 'Tarjeta rechazada', detail: 'Pedido 1042' },
  // Act 3
  home: { title: 'Envío a domicilio', detail: 'Pedido 1042' },
  'post-office': { title: 'Envío al correo', detail: 'Pedido 1042' },
  'store-pickup': { title: 'Retiro en el local', detail: 'Pedido 1042' },
  express: { title: 'Envío express', detail: 'Pedido 1042' },
  person: { title: 'Ana Ríos', detail: 'Una persona, con CUIL' },
  company: { title: 'Bar El Faro', detail: 'Una empresa, con CUIT' },
  // Act 4
  'card-approved': { title: 'Tarjeta aprobada', detail: 'El proveedor contesta approved' },
  'card-declined': { title: 'Tarjeta rechazada', detail: 'El proveedor contesta declined' },
  'qr-credited': { title: 'QR pagado', detail: 'El proveedor contesta CREDITED' },
  'qr-pending': { title: 'QR sin pagar', detail: 'El proveedor contesta PENDING' },
  'qr-expired': { title: 'QR vencido', detail: 'El proveedor contesta EXPIRED' },
  'cancelled-card': { title: 'Cancelar, pagado con tarjeta', detail: 'Pedido 1042' },
  'cancelled-qr': { title: 'Cancelar, pagado con QR', detail: 'Pedido 1042' },
  // Act 5
  normal: { title: 'Un pedido común', detail: 'Pedido 1042' },
  gift: { title: 'Un regalo', detail: 'Pedido 1042' },
  pickup: { title: 'Un retiro en el local', detail: 'Pedido 1042' },
  'company-paid': { title: 'Una empresa', detail: 'Bar El Faro' },
  'card-in-review': {
    title: 'Tarjeta en revisión',
    detail: 'El proveedor contesta in_review',
  },
  wholesale: { title: 'Bar El Faro, mayorista', detail: 'Compra de hoy' },
  'wholesale-december': { title: 'Bar El Faro, en diciembre', detail: 'Pedido 1003' },
  retail: { title: 'Ana Ríos, no es mayorista', detail: 'Compra de hoy' },
};

export const ROW_TITLES: Readonly<Record<RowId, string>> = {
  cart: 'El carrito dice',
  charge: 'Se cobró',
  reminder: 'Mail del carrito abandonado',
  confirmation: 'Mail de la compra',
  payment: 'Pago',
  retry: 'Reintentar el pago',
  emails: 'Mails',
  invoice: 'Factura',
  'packing-slip': 'Papel del paquete',
  'delivery-time': 'Llega en',
  cancellation: 'Cancelar',
  'sales-price': 'El panel dice',
};

/** The words of the code that go out of it: `paid`, `waiting`. Any other is shown as it is. */
export const PAYMENT_WORDS: Readonly<Record<string, string>> = {
  paid: 'Pagado',
  rejected: 'Rechazado',
  pending: 'Pendiente',
  preparing: 'En preparación',
  waiting: 'En espera',
  cancelled: 'Cancelado',
};

/** Null: the wrong text is there to be read, and nobody points at it (M3.1). */
export const MARKS: Readonly<Record<MismatchCode, string | null>> = {
  'not-what-is-charged': 'No coincide con el cobro',
  'not-what-was-charged': 'No es lo que se cobró',
  'not-how-it-arrives': null,
  'gift-shows-price': 'Se ve el precio',
  'no-money': 'La plata no entró',
  'money-may-come': 'Todavía se puede pagar',
  'money-ignored': 'La plata entró',
  'confirmed-with-no-money': 'Confirma sin que haya plata',
  'money-kept': 'Nadie devuelve la plata',
  'refund-not-asked': 'Al proveedor no le llegó',
};
