import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/** Into the course, by one of the buttons of its panel in the catalog. */
async function open(page: Page, button: string | RegExp) {
  await page.goto('/');
  await page.getByRole('button', { name: 'SOLID' }).first().click();
  await page
    .getByRole('region', { name: 'SOLID' })
    .getByRole('button', { name: button })
    .first()
    .click();
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
}

const launch = (page: Page, app: string) =>
  page
    .getByRole('button', { name: `Abrir ${app}` })
    .first()
    .click();

async function openFile(page: Page, name: string) {
  await launch(page, 'Editor');
  await page.getByRole('button', { name: 'Archivos', exact: true }).click();
  await page.getByRole('treeitem', { name: new RegExp(`^${name}`) }).click();
}

/** Replaces the file that is open, as a paste: typing would close the brackets again. */
async function write(page: Page, name: string, text: string) {
  await openFile(page, name);
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText(text);
}
const save = (page: Page) => page.getByRole('button', { name: 'Guardar', exact: true }).click();

const CART = (discount: string) => `import { couponDiscount } from '../checkout/create-order';
import { linesTotal } from '../orders/lines-total';
import type { Cart } from '../orders/types';

export interface CartSummary {
  subtotal: number;
  discount: number;
  total: number;
}

export function cartSummary(cart: Cart): CartSummary {
  const subtotal = linesTotal(cart.lines);
  const discount = ${discount};
  return { subtotal, discount, total: subtotal - discount };
}
`;

async function goTo(page: Page, url: string) {
  await launch(page, 'Navegador');
  await page.getByRole('textbox', { name: 'Dirección' }).fill(url);
  await page.getByRole('textbox', { name: 'Dirección' }).press('Enter');
}
async function publish(page: Page, message: string) {
  await launch(page, 'Editor');
  await page.getByRole('button', { name: /^Cambios/ }).click();
  await page.getByLabel('Mensaje del commit').fill(message);
  await page.getByRole('button', { name: /^Commit y push/ }).click();
}

const chat = async (page: Page, who: string) => {
  await launch(page, 'Charla');
  await page.getByRole('complementary', { name: 'Conversaciones' }).getByText(who).first().click();
};

/** The Prologue, up to the first ticket. */
async function welcome(page: Page) {
  await launch(page, 'Charla');
  await page.getByRole('link', { name: /wiki/ }).click({ timeout: 20_000 });
  await expect(page.getByRole('heading', { name: 'Equipo API: bienvenida' })).toBeVisible();
  await launch(page, 'Editor');
  await launch(page, 'Charla');
  await page.getByRole('button', { name: 'Sí, ya está' }).click({ timeout: 20_000 });
  await expect(page.getByText('Caro · Tickets').first()).toBeVisible({ timeout: 25_000 });
}

async function startStore(page: Page) {
  await launch(page, 'Editor');
  await page.locator('.xterm').click();
  await page.keyboard.type('npm run dev\n');
  await expect(page.getByText('Local apagado')).toBeHidden({ timeout: 10_000 });
}

/** The cap and its sum, written again in the cart. */
const COPY = readFileSync(
  'reference/solid/cases/act1/cart/copied-cap/src/cart/cart-summary.ts',
  'utf8',
);

// Until the other acts come back (`ACTS_OFFERED`), the pull request of Act 2 has no e2e: nobody can
// reach it. Its desktop is still tested in src/desktop/SolidDesktop.test.tsx.
test('the first ticket, from its picture to production: a copy is sent back, and the rule is approved', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1366, height: 768 });
  await open(page, /^(Empezar|Iniciar)/);
  await welcome(page);
  await chat(page, 'Tickets');
  await expect(page.getByRole('button', { name: /^Abrir carrito-ana\.png/ })).toBeVisible();
  await page
    .getByRole('dialog', { name: 'Charla' })
    .getByRole('link', { name: 'https://lumen.example/carrito/7f3k' })
    .click();
  await expect(page.getByRole('region', { name: 'Resumen' })).toContainText('$ 40.000', {
    timeout: 30_000,
  });
  await expect(page.getByRole('button', { name: /^Comprar/ })).toHaveCount(0);

  await startStore(page);
  await write(page, 'cart-summary.ts', COPY);
  await save(page);
  await goTo(page, 'localhost:3000/carrito/7f3k');
  await page
    .getByRole('button', { name: 'Comprar con la tarjeta de prueba' })
    .click({ timeout: 30_000 });
  await expect(page.getByText('Pedido 2072 · 14 de enero de 2027')).toBeVisible();

  await publish(page, 'api: tope en el carrito');
  await page.getByRole('button', { name: 'Abrir PR', exact: true }).click();
  const changes = page.getByRole('region', { name: 'Marina pidió cambios' });
  await expect(changes).toContainText('el tope está escrito acá y también en', { timeout: 60_000 });
  await expect(changes).toBeInViewport();

  await write(page, 'cart-summary.ts', CART('couponDiscount(cart)'));
  await publish(page, 'api: el carrito le pide la regla al checkout');
  await expect(page.getByRole('region', { name: 'Marina aprobó los cambios' })).toBeVisible({
    timeout: 60_000,
  });
  const whatIf = page.getByRole('region', { name: '¿Y si mañana Ventas sube el tope a $ 8.000?' });
  await expect(whatIf).toContainText('Tu primera versión');
  await page.getByRole('button', { name: 'Mergear en main' }).click();
  await expect(page.getByText('Deploy listo:')).toBeVisible({ timeout: 30_000 });
  await goTo(page, 'lumen.example/carrito/7f3k');
  await expect(page.getByRole('region', { name: 'Resumen' })).toContainText('$ 45.000', {
    timeout: 30_000,
  });
  await launch(page, 'Primer Día');
  await expect(page.getByRole('heading', { name: 'La factura dice ¡Ahorraste!' })).toBeVisible();
});

test('goes on in the CI after a reload, on a small screen', async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1024, height: 640 });
  await open(page, /^(Empezar|Iniciar)/);
  await welcome(page);
  await write(page, 'cart-summary.ts', CART('cuponDiscount(cart)'));
  await publish(page, 'api: el carrito le pide la regla al checkout');
  await page.getByRole('button', { name: 'Abrir PR', exact: true }).click();
  await expect(page.getByText('CI corriendo').first()).toBeVisible();
  await page.waitForTimeout(600);
  await open(page, /^Seguir/);
  await goTo(page, 'git.lumen.example/lumen/lumen/pulls/318');
  await expect(page.getByText('error TS2552')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('El CI quedó en rojo: no compila.')).toBeVisible();
  // Nothing scrolled the windows from the inside.
  await launch(page, 'Editor');
  await expect(page.getByRole('button', { name: 'Guardar', exact: true })).toBeInViewport({
    ratio: 1,
  });
});
