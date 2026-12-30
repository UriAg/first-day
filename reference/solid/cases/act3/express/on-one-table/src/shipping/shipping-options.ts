import type { ShippingKind } from './shipping-kind';

interface ShippingOption {
  price: number;
  label: string;
  arrival: string;
}

export const SHIPPING: Record<ShippingKind, ShippingOption> = {
  home: {
    price: 4500,
    label: 'Envío a domicilio',
    arrival: 'Tu pedido llega a tu domicilio.',
  },
  postOffice: {
    price: 3000,
    label: 'Retiro en el correo',
    arrival: 'Retiralo en la sucursal del correo con tu DNI.',
  },
  storePickup: {
    price: 0,
    label: 'Retiro en el local',
    arrival: 'Te avisamos cuando lo puedas retirar en el local.',
  },
  express: {
    price: 9000,
    label: 'Envío express',
    arrival: 'Tu pedido llega en 24 horas con envío express.',
  },
};
