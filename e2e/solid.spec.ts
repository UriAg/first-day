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

async function answer(page: Page, option: string) {
  await launch(page, 'Charla');
  await page.getByRole('button', { name: option }).click({ timeout: 30_000 });
}

/** Replaces the file that is open, as a paste: typing would close the brackets again. */
async function write(page: Page, name: string, text: string) {
  await openFile(page, name);
  await page.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.insertText(text);
}
const save = (page: Page) => page.getByRole('button', { name: 'Guardar y probar' }).click();

const rule = (today: string) => `import { storeDay } from '../dates/store-day';
import { linesTotal } from '../orders/lines-total';
import type { Cart } from '../orders/types';
import { findCoupon } from './coupons';

const MAX_COUPON_DISCOUNT = 5000;

export function couponDiscount(cart: Cart, now = new Date()): number {
  const coupon = findCoupon(cart.couponCode);
  if (!coupon) return 0;
  const today = ${today};
  if (coupon.lastDay && today > coupon.lastDay) return 0;
  const eligible = cart.lines.filter((line) => !line.onSale);
  const discount = Math.round((linesTotal(eligible) * coupon.percent) / 100);
  return Math.min(discount, MAX_COUPON_DISCOUNT);
}
`;
const TEST = `import { expect, test } from 'vitest';
import { sampleCart } from '../orders/samples';
import { couponDiscount } from './discount';

test('works on Sunday night', () => {
  const sunday = new Date('2027-01-17T22:00:00-03:00');
  expect(couponDiscount({ ...sampleCart, couponCode: 'VERANO20' }, sunday)).toBe(4000);
});
`;
const PANEL = `import { couponDiscount } from '../coupons/discount';
import { linesTotal } from '../orders/lines-total';
import type { Cart } from '../orders/types';

export function priceAt(cart: Cart, moment: Date): number {
  return linesTotal(cart.lines) - couponDiscount(cart, moment);
}
`;

/** Nothing scrolled the window from the inside: its title, its tabs and its foot are in place. */
async function windowIsWhole(page: Page) {
  const moved = await page.evaluate(() =>
    [...document.querySelectorAll('.desktop, .desktop__area, .window, .window *')]
      .filter((el) => el.scrollTop > 0 && /hidden|clip/.test(getComputedStyle(el).overflowY))
      .map((el) => el.className),
  );
  expect(moved).toEqual([]);
  await expect(page.getByRole('tab', { name: 'Código' })).toBeInViewport({ ratio: 1 });
}

for (const [width, height] of [
  [1366, 768],
  [1024, 640],
] as const) {
  test(`writes, reloads and reviews a pull request at ${width}x${height}`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width, height });
    await open(page, /empezar en el Acto 2$/);
    await openFile(page, 'discount.ts');
    await answer(page, 'A las 21 de acá, en UTC ya es lunes');
    await expect(page.getByText('sumá el tuyo').first()).toBeAttached({ timeout: 30_000 });

    // The test fails with the bug there, and passes after the fix.
    await write(page, 'discount.ts', rule('now.toISOString().slice(0, 10)'));
    await write(page, 'discount.test.ts', TEST);
    await save(page);
    await expect(page.getByText('Tu test falla con el error todavía ahí')).toBeVisible();
    await write(page, 'discount.ts', rule('storeDay(now)'));

    // What is not saved yet is there after a reload.
    await page.waitForTimeout(600);
    await open(page, /^Seguir/);
    await openFile(page, 'discount.ts');
    await expect(page.locator('.cm-content')).toContainText('const today = storeDay(now)');
    await save(page);
    await launch(page, 'Charla');
    await expect(page.getByText('Te dejé priceAt en').first()).toBeAttached({ timeout: 30_000 });

    await write(page, 'price-at.ts', PANEL);
    await save(page);
    const tab = page.getByRole('tab', { name: /Pull request de Nico/ });
    await tab.click({ timeout: 30_000 });
    await page
      .getByRole('button', { name: 'Ir a decidir' })
      .click({ timeout: 2_000 })
      .catch(() => undefined);
    await windowIsWhole(page);
    await page.locator('.pull').getByText('En las dos es lo mismo').click();
    await page.getByRole('button', { name: 'Es lo que creo' }).click();
    await windowIsWhole(page);
    await page.locator('.pull').getByRole('button', { name: 'Cerrar' }).click();
    await expect(page.getByText('Lo que pasó')).toBeVisible({ timeout: 15_000 });
    await windowIsWhole(page);
    await launch(page, 'Charla');
    await launch(page, 'Proyecto');
    await windowIsWhole(page);
    await page.getByRole('tab', { name: 'Código' }).click();
    await expect(page.getByRole('button', { name: 'Guardar y probar' })).toBeInViewport();
  });
}
