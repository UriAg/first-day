import { expect, test, type Page } from '@playwright/test';

/** Types a line in the open Terminal and presses Return. */
async function run(page: Page, line: string) {
  await page.keyboard.type(line);
  await page.keyboard.press('Enter');
}

const terminalText = (page: Page) => page.locator('.console .xterm-rows');

// Any error in the page (an exception, a console error) fails the test.
const errors = new WeakMap<Page, string[]>();
test.beforeEach(({ page }) => {
  const list: string[] = [];
  errors.set(page, list);
  page.on('pageerror', (e) => list.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') list.push(m.text());
  });
});
test.afterEach(({ page }) => {
  expect(errors.get(page)).toEqual([]);
});

test('the catalog shows Docker and its acts', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '¿Qué querés practicar hoy?' })).toBeVisible();
  await page.getByRole('button', { name: 'Docker' }).click();
  const docker = page.getByRole('region', { name: 'Docker' });
  await expect(docker.getByRole('button', { name: 'Empezar', exact: true })).toBeVisible();
  await docker.getByRole('button', { name: /Acto 3/ }).click();
  await expect(docker.getByRole('button', { name: 'Empezar en el Acto 3' })).toBeVisible();
});

test('a first day: log in, Lucía writes, the Terminal reaches prod-01', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Docker' }).click();
  await page.getByRole('button', { name: 'Empezar', exact: true }).click();
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();

  // Lucía's first message arrives as a notification.
  await expect(page.getByRole('list', { name: 'Notificaciones' })).toContainText('Lucía', {
    timeout: 15_000,
  });

  await page.getByRole('button', { name: 'Abrir Terminal' }).click();
  await expect(terminalText(page)).toContainText('$');
  await page.locator('.console').click();
  await run(page, 'ssh prod-01');
  await expect(terminalText(page)).toContainText('dev@prod-01');
  await run(page, 'docker ps');
  await expect(terminalText(page)).toContainText('lumen-api');
  await expect(terminalText(page)).toContainText('lumen-web');
});

test('jumping to Act 3 opens its day with Caro writing', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Docker' }).click();
  const docker = page.getByRole('region', { name: 'Docker' });
  await docker.getByRole('button', { name: /Acto 3/ }).click();
  await docker.getByRole('button', { name: 'Empezar en el Acto 3' }).click();
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  const notifications = page.getByRole('list', { name: 'Notificaciones' });
  await expect(notifications).toContainText('Acto 3');
  // Lucía's recap comes first (D246); the rest of the chat waits until it is opened.
  await expect(notifications).toContainText('Lucía', { timeout: 15_000 });
  await page.getByRole('button', { name: /Abrir Charla/ }).click();
  await expect(notifications).toContainText('Caro', { timeout: 30_000 });
});

test('nano takes the keyboard, saves with Ctrl+O and closes with Ctrl+X', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Docker' }).click();
  await page.getByRole('button', { name: 'Empezar', exact: true }).click();
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.getByRole('button', { name: 'Abrir Terminal' }).click();
  await expect(terminalText(page)).toContainText('$');
  await page.locator('.console').click();
  await run(page, 'nano notas.txt');
  const editor = page.getByRole('dialog', { name: /^Editor:/ });
  await expect(editor).toBeVisible();
  // A click on its bars, or a script that goes for the shell behind, does not take the keyboard.
  await editor.getByText('GNU nano 7.2').click();
  await page.evaluate(() =>
    document.querySelector<HTMLElement>('.console .xterm-helper-textarea')?.focus(),
  );
  await page.keyboard.type('hola');
  await expect(editor.getByRole('textbox')).toHaveValue('hola');
  await page.keyboard.press('Control+O');
  await expect(editor.getByRole('status')).toContainText('Wrote 1 line');
  await page.keyboard.press('Control+X');
  await expect(editor).toBeHidden();
  await run(page, 'cat notas.txt');
  await expect(terminalText(page)).toContainText('hola');
});
