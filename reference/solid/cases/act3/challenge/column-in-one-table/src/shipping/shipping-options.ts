import type { ShippingKind } from './shipping-kind';

interface ShippingOption {
  price: number;
  label: string;
  arrival: string;
  time: string;
}

export const SHIPPING: Record<ShippingKind, ShippingOption> = {
  home: {
    price: 4500,
    label: 'Envío a domicilio',
    arrival: 'Tu pedido llega a tu domicilio.',
    time: '3 a 5 días',
  },
  postOffice: {
    price: 3000,
    label: 'Retiro en el correo',
    arrival: 'Retiralo en la sucursal del correo con tu DNI.',
    time: '2 a 4 días',
  },
  storePickup: {
    price: 0,
    label: 'Retiro en el local',
    arrival: 'Te avisamos cuando lo puedas retirar en el local.',
    time: 'En el día',
  },
  express: {
    price: 9000,
    label: 'Envío express',
    arrival: 'Tu pedido llega en 24 horas con envío express.',
    time: '24 horas',
  },
};
