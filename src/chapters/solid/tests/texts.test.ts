import { describe, expect, it } from 'vitest';
import { STEPS } from '../../../../reference/solid/checks/index.ts';
import { actManual } from '../../../engine';
import {
  CHECK_LABELS,
  explain,
  EXPLANATIONS,
  explainReason,
  manualEntry,
  ORDER_TITLES,
  SAMPLES,
  solidContent,
  wikiPages,
} from '..';

describe('the words read from the script', () => {
  it('has a label for every check that can block, and one for each when they share a row', () => {
    const required = STEPS.flatMap(({ checks }) =>
      checks.filter(({ level }) => level === 'required').map(({ id }) => id),
    );
    expect(required.filter((id) => !CHECK_LABELS[id])).toEqual([]);
    expect(CHECK_LABELS['cart-equals-charge']).toBe('El carrito dice lo que se cobra');
    expect(CHECK_LABELS['old-label']).toBe('Los envíos que ya estaban: nombre');
    expect(CHECK_LABELS['email-is-watched']).toBe('Texto del mail');
    expect(Object.values(CHECK_LABELS).filter((label) => label === '')).toEqual([]);
  });

  it('explains the compiler’s errors, and says so when it does not', () => {
    expect(explain(2307)).toMatch(/^No hay ningún archivo en esa ruta/);
    expect(explain(18048)).toBe(explain(2532));
    expect(explain(9999)).toMatch(/^Este no lo tenemos explicado/);
    for (const text of Object.values(EXPLANATIONS)) expect(text).toMatch(/^[^«|]+$/);
  });

  it('says what was expected only when a player can read it', () => {
    expect(explainReason('the cart: expected [5000,45000], got [10000,40000]')).toBe(
      'En el carrito, esperábamos $ 5.000 y $ 45.000 y da $ 10.000 y $ 40.000.',
    );
    expect(
      explainReason(
        'cart against charge (2 Taza y 1 Manta en oferta, VERANO20): expected 45000, got 46000',
      ),
    ).toBe(
      'Con 2 Taza y 1 Manta en oferta, VERANO20: el carrito dice $ 46.000 y se cobran $ 45.000.',
    );
    expect(explainReason('the charge of express: expected 59000, got 50900')).toBe(
      'En el cobro con `express`, esperábamos $ 59.000 y da $ 50.900.',
    );
    expect(explainReason('21:00: expected [45000,45000], got [50000,50000]')).toBe(
      'El domingo a las 21:00, esperábamos $ 45.000 y da $ 50.000.',
    );
    expect(explainReason('it breaks: TypeError: Vn(...).deliveryTimeFor is not a function')).toBe(
      'Tu código se cortó: no está `deliveryTimeFor`, y el resto de Lumen la llama',
    );
    expect(explainReason('it compiles, and it answers "undefined"')).toBe(
      'Compila, y responde «undefined».',
    );
    expect(explainReason('it breaks: Error: boom')).toBe('Tu código se cortó: boom');
    expect(explainReason('calls: expected [{"url":"x"}], got []')).toBeUndefined();
    expect(explainReason('no test was seen failing')).toBeUndefined();
  });

  it('has every entry that the chapter unlocks, with the compiler’s table in its own', () => {
    for (const act of solidContent.chapter.acts)
      for (const id of actManual(act)) expect(manualEntry(id)?.body, id).toBeTruthy();
    expect(manualEntry('compiler-errors')?.body).toContain('| TS2307 |');
    expect(manualEntry('what-is-solid')?.act).toBe(0);
    expect(manualEntry('srp')?.act).toBe(1);
  });

  it('names every order', () => {
    expect(Object.keys(ORDER_TITLES).sort()).toEqual(Object.keys(SAMPLES).sort());
  });
});

describe('the Wiki', () => {
  const page = (act: number, done: string[] = [], mission?: string) =>
    wikiPages({ act, done, mission })[0]?.source ?? '';

  it('grows with the acts, and the cap appears once M1.1 closes', () => {
    expect(page(1)).toContain('viewCart');
    expect(page(1)).not.toMatch(/tope|`pay\(|priceAt|retryPay|PAGE/);
    expect(page(1, ['M1.1'])).toContain('con un tope de $ 5.000');
    expect(page(2)).toContain('`pay(order)`');
    expect(page(2)).not.toContain('priceAt');
    expect(page(2, [], 'M2.3')).toContain('priceAt');
    expect(page(5)).toMatch(/`pay\(order, method\)`[^]*retryPay/);
  });

  it('has the providers from Act 4, and the new answer of one in M5.3', () => {
    expect(wikiPages({ act: 3, done: [] })).toHaveLength(1);
    const providers = (done: string[]) => wikiPages({ act: 5, done })[1]?.source;
    expect(providers([])).not.toContain('in_review');
    expect(providers(['M5.3'])).toContain('in_review');
  });
});
