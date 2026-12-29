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

test('a reload keeps what the user did on the server', async ({ page }) => {
  await open(page, 'Empezar en el Acto 5');
  await expect(await terminal(page, `echo hola > ${FILE}`, 'ls /srv/lumen')).toContainText(
    'nota.txt',
  );
  await open(page, 'Seguir en el Acto 5');
  await expect(await terminal(page, 'ls /srv/lumen')).toContainText('nota.txt');
});

test('without the saved server it says so, and the act starts over', async ({ page }) => {
  await open(page, 'Empezar en el Acto 5');
  await expect(await terminal(page, `echo hola > ${FILE}`, 'ls /srv/lumen')).toContainText(
    'nota.txt',
  );
  // Out of the desktop, which saves as it closes.
  await page.goto('/favicon.svg');
  await page.evaluate(() => {
    localStorage.removeItem('primer-dia.server.docker');
    const progress = JSON.parse(localStorage['primer-dia.progress'] as string);
    progress.chapters.docker.engine.mission = 1;
    localStorage['primer-dia.progress'] = JSON.stringify(progress);
  });
  await open(page, 'Seguir en el Acto 5');
  await expect(page.getByRole('dialog', { name: /No encontramos tus cambios/ })).toBeVisible();
  await page.getByRole('button', { name: 'Reiniciar el acto' }).click();
  await expect(await terminal(page, 'ls /srv/lumen')).toContainText('compose.yaml');
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage['primer-dia.progress'] as string).chapters.docker.engine.mission,
      ),
    )
    .toBe(0);
});

test('one tab at a time, and the second one takes what the first one did', async ({ context }) => {
  const first = await context.newPage();
  await open(first, 'Empezar en el Acto 5');
  await expect(await terminal(first, `echo hola > ${FILE}`, 'ls /srv/lumen')).toContainText(
    'nota.txt',
  );

  const second = await context.newPage();
  await open(second, 'Seguir en el Acto 5');
  const notice = { name: 'Ya tenés este curso abierto en otra pestaña' };
  await expect(second.getByRole('dialog', notice)).toBeVisible();
  await second.getByRole('button', { name: 'Seguir en esta' }).click();
  await expect(await terminal(second, 'ls /srv/lumen')).toContainText('nota.txt');
  await expect(first.getByRole('dialog', notice)).toBeVisible();
});
