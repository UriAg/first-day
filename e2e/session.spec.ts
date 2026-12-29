import { expect, test, type Page } from '@playwright/test';

/** Act 5 from the catalog, where the user edits files; `Seguir` when it was already started. */
async function open(page: Page, button: string) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Docker' }).click();
  const docker = page.getByRole('region', { name: 'Docker' });
  if (button.startsWith('Empezar'))
    await docker
      .getByRole('button', { name: /Acto 5/ })
      .first()
      .click();
  await docker.getByRole('button', { name: button }).click();
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
}

async function terminal(page: Page, ...lines: string[]) {
  await page.getByRole('button', { name: 'Abrir Terminal' }).first().click();
  const text = page.locator('.console .xterm-rows');
  await expect(text).toContainText('$');
  await page.locator('.console').click();
  for (const line of ['ssh prod-01', ...lines]) {
    await page.keyboard.type(line);
    await page.keyboard.press('Enter');
  }
  return text;
}

const FILE = '/srv/lumen/nota.txt';
/** In the line that writes it, and again in what `ls` prints. */
const WRITTEN = /nota\.txt[\s\S]*nota\.txt/;
const notice = { name: 'Ya tenés este curso abierto en otra pestaña' };

test('a reload keeps what the user did on the server', async ({ page }) => {
  await open(page, 'Empezar en el Acto 5');
  await expect(await terminal(page, `echo hola > ${FILE}`, 'ls /srv/lumen')).toContainText(WRITTEN);
  await open(page, 'Seguir en el Acto 5');
  await expect(await terminal(page, 'ls /srv/lumen')).toContainText('nota.txt');
});

test('without the saved server it says so, and the act starts over', async ({ page }) => {
  await open(page, 'Empezar en el Acto 5');
  await expect(await terminal(page, `echo hola > ${FILE}`, 'ls /srv/lumen')).toContainText(WRITTEN);
  // Out of the desktop, which saves as it closes.
  await page.goto('/favicon.svg');
  await page.evaluate(() => localStorage.removeItem('primer-dia.server.docker'));
  await open(page, 'Seguir en el Acto 5');
  await expect(page.getByRole('dialog', { name: /No encontramos tus cambios/ })).toBeVisible();
  await page.getByRole('button', { name: 'Reiniciar el acto' }).click();
  const text = await terminal(page, 'ls /srv/lumen');
  await expect(text).toContainText('compose.yaml');
  await expect(text).not.toContainText('nota.txt');
});

test('one tab at a time, and the second one takes what the first one did', async ({ context }) => {
  const first = await context.newPage();
  await open(first, 'Empezar en el Acto 5');
  await expect(await terminal(first, `echo hola > ${FILE}`, 'ls /srv/lumen')).toContainText(
    WRITTEN,
  );

  const second = await context.newPage();
  await open(second, 'Seguir en el Acto 5');
  await expect(second.getByRole('dialog', notice)).toBeVisible();
  await second.getByRole('button', { name: 'Seguir en esta' }).click();
  await expect(await terminal(second, 'ls /srv/lumen')).toContainText('nota.txt');
  await expect(first.getByRole('dialog', notice)).toBeVisible();
});

test('the course goes back and forth, and a double click does not take it back', async ({
  context,
}) => {
  const first = await context.newPage();
  await open(first, 'Empezar en el Acto 5');
  await terminal(first);
  const second = await context.newPage();
  await open(second, 'Seguir en el Acto 5');
  await second.getByRole('button', { name: 'Seguir en esta' }).dblclick();
  await expect(await terminal(second, `echo hola > ${FILE}`, 'ls /srv/lumen')).toContainText(
    WRITTEN,
  );
  await first.getByRole('button', { name: 'Seguir en esta' }).click();
  await expect(await terminal(first, 'ls /srv/lumen')).toContainText('nota.txt');
  await expect(second.getByRole('dialog', notice)).toBeVisible();
});

test('with two tabs asking at once, neither is left waiting', async ({ context }) => {
  const pages = [await context.newPage(), await context.newPage(), await context.newPage()];
  const [first, second, third] = pages as [Page, Page, Page];
  await open(first, 'Empezar en el Acto 5');
  await open(second, 'Seguir en el Acto 5');
  await open(third, 'Seguir en el Acto 5');
  await Promise.all(
    [second, third].map((p) => p.getByRole('button', { name: 'Seguir en esta' }).click()),
  );
  const paused = async () =>
    (
      await Promise.all(pages.map((p) => p.getByRole('button', { name: 'Seguir en esta' }).count()))
    ).join('');
  // Two are paused with the button ready, and one plays: nobody stays at "Pasando…".
  await expect.poll(paused, { timeout: 15_000 }).toMatch(/^1(01|10)$/);
});

test('an act that is complete stays at its closing in the tab that takes it', async ({
  context,
}) => {
  const first = await context.newPage();
  await open(first, 'Empezar en el Acto 5');
  await terminal(first);
  const second = await context.newPage();
  await open(second, 'Seguir en el Acto 5');
  await expect(second.getByRole('dialog', notice)).toBeVisible();
  await first.close();
  const act = await second.evaluate(() => {
    const progress = JSON.parse(localStorage['primer-dia.progress'] as string);
    progress.chapters.docker.engine.actDone = true;
    localStorage['primer-dia.progress'] = JSON.stringify(progress);
    return progress.chapters.docker.engine.act as number;
  });
  await second.getByRole('button', { name: 'Seguir en esta' }).click();
  await second.getByRole('button', { name: 'Abrir Primer Día' }).first().click();
  await expect(second.getByText(/Acto 5 completo/).first()).toBeVisible();
  const now = await second.evaluate(
    () => JSON.parse(localStorage['primer-dia.progress'] as string).chapters.docker.engine.act,
  );
  expect(now).toBe(act);
});
