import type { ShippingKind } from './shipping-kind';

const LABELS: { kind: ShippingKind; label: string }[] = [
  { kind: 'home', label: 'Envío a domicilio' },
  { kind: 'postOffice', label: 'Retiro en el correo' },
  { kind: 'storePickup', label: 'Retiro en el local' },
];

export function shippingLabel(kind: ShippingKind): string {
  return LABELS.find((row) => row.kind === kind)!.label;
}
