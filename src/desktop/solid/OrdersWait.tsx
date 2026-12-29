/** «Pedidos» while there is nothing from the code yet: which orders come, and what to do meanwhile. */
import { ORDER_TITLES } from '../../chapters/solid';

interface Action {
  label: string;
  onClick: () => void;
}

export function OrdersWait({
  orders,
  why,
  actions,
}: {
  /** The ones that will come, by id. */
  orders: readonly string[];
  why: 'loading' | 'failed' | 'endless';
  /** What the player can do meanwhile, or to try again. */
  actions: readonly Action[];
}) {
  const known = orders.flatMap((id) => ORDER_TITLES[id] ?? []);
  return (
    <div className="orders-wait">
      {why === 'loading' && (
        <ul aria-label="Pedidos que se están armando">
          {known.map(({ title, detail }) => (
            <li key={title}>
              <strong>{title}</strong>
              <span>{detail}</span>
              <i aria-hidden="true" />
            </li>
          ))}
        </ul>
      )}
      <p role="status">{TEXT[why]}</p>
      <div>
        {actions.map(({ label, onClick }) => (
          <button key={label} type="button" onClick={onClick}>
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

const TEXT = {
  loading:
    'Armando los pedidos con el código del proyecto. La primera vez hay que traer el compilador, y con una conexión lenta tarda un rato. Mientras tanto podés ir leyendo.',
  failed: 'No pudimos traer el compilador, así que no hay pedidos para mostrar.',
  endless: 'Tu código no terminaba, así que no hay pedidos para mostrar.',
};
