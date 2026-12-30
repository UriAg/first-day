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
  await launch(page, 'Proyecto');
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
  await launch(page, 'Navegador web');
  await page.getByRole('textbox', { name: 'Dirección' }).fill(url);
  await page.getByRole('textbox', { name: 'Dirección' }).press('Enter');
}
async function publish(page: Page, message: string) {
  await launch(page, 'Proyecto');
  await page.getByRole('button', { name: /^Cambios/ }).click();
  await page.getByLabel('Mensaje del commit').fill(message);
  await page.getByRole('button', { name: /^Commit y push/ }).click();
}

// Until the other acts come back (`ACTS_OFFERED`), the pull request of Act 2 has no e2e: nobody can
// reach it. Its desktop is still tested in src/desktop/SolidDesktop.test.tsx.
for (const [width, height] of [
  [1366, 768],
  [1024, 640],
] as const) {
  test(`takes a change to the CI, through a reload, at ${width}x${height}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height });
    await open(page, /^(Empezar|Iniciar)/);
    await launch(page, 'Proyecto');
    await page.locator('.xterm').click();
    await page.keyboard.type('npm run dev\n');
    await expect(page.getByRole('button', { name: /^Local/ })).toBeVisible();
    await expect(page.getByText('Local apagado')).toBeHidden({ timeout: 10_000 });

    await write(page, 'cart-summary.ts', CART('couponDiscount(cart)'));
    await save(page);
    await goTo(page, 'localhost:3000/carrito/7f3k');
    await expect(page.getByText('$ 45.000')).toBeVisible({ timeout: 30_000 });
    await goTo(page, 'lumen.example/carrito/7f3k');
    await expect(page.getByText('$ 40.000')).toBeVisible();

    await write(page, 'cart-summary.ts', CART('cuponDiscount(cart)'));
    await publish(page, 'api: el carrito le pide la regla al cobro');
    await page.getByRole('button', { name: 'Abrir PR', exact: true }).click();
    await expect(page.getByText('CI corriendo').first()).toBeVisible();
    await page.waitForTimeout(600);
    await open(page, /^Seguir/);
    await goTo(page, 'git.lumen.example/lumen/lumen/pulls/318');
    await expect(page.getByText('error TS2552')).toBeVisible({ timeout: 30_000 });
    // Nothing scrolled the windows from the inside.
    await launch(page, 'Proyecto');
    await expect(page.getByRole('button', { name: 'Guardar', exact: true })).toBeInViewport({
      ratio: 1,
    });
  });
}
