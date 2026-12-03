import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('plays the English walkthrough, advances, pauses and switches to written rules', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
  const externalRequests: string[] = [];
  page.on('request', request => {
    if (!request.url().startsWith('http://127.0.0.1:5187/')) externalRequests.push(request.url());
  });
  await page.goto('/?guide=1');
  const dialog = page.getByRole('dialog', { name: 'How to play' });
  const media = dialog.locator('audio');
  await expect(dialog.getByRole('heading', { name: 'Two buyers' })).toBeVisible();
  expect(await media.evaluate((element: HTMLAudioElement) => element.paused)).toBe(true);
  await expect(dialog.getByText('Scene 1 of 6')).toBeVisible();
  const reducedAnimation = await dialog.locator('.guide-stage').evaluate(node => getComputedStyle(node).animationName);
  expect(reducedAnimation).toBe('none');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await dialog.getByRole('button', { name: 'Play narration' }).click();
  await expect(dialog.getByRole('button', { name: 'Pause narration' })).toBeVisible();
  await expect.poll(() => media.evaluate((element: HTMLAudioElement) => element.currentTime)).toBeGreaterThan(0);
  await media.evaluate((element: HTMLAudioElement) => { element.currentTime = element.duration - 0.2; });
  await expect(dialog.getByRole('heading', { name: 'Make a sealed offer' })).toBeVisible();
  await expect(dialog.getByText('Only you can see your choice until then.', { exact: false })).toBeVisible();
  await expect.poll(() => media.evaluate((element: HTMLAudioElement) => ({
    playing: !element.paused, source: new URL(element.currentSrc).pathname,
  }))).toEqual({ playing: true, source: '/narration/en/s2.mp3' });

  await dialog.getByRole('button', { name: 'Pause narration' }).click();
  await expect(dialog.getByRole('button', { name: 'Play narration' })).toBeVisible();
  await expect.poll(() => media.evaluate((element: HTMLAudioElement) => element.paused)).toBe(true);
  await dialog.getByRole('button', { name: 'Next scene' }).click();
  await expect(dialog.getByText('Scene 3 of 6')).toBeVisible();
  await dialog.getByRole('button', { name: 'Play narration' }).click();
  await expect(dialog.getByRole('button', { name: 'Pause narration' })).toBeVisible();
  const playing = await media.elementHandle();
  await dialog.getByRole('button', { name: 'Written rules' }).click();
  await expect(dialog.getByText('The server’s 40-second deadline.', { exact: false })).toBeVisible();
  expect(await playing!.evaluate((element: HTMLAudioElement) => element.paused)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  expect(externalRequests).toEqual([]);
});

test('uses Hungarian captions and audio for the Hungarian walkthrough', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('harbor-market:language', 'hu'));
  await page.goto('/?guide=1');
  const dialog = page.getByRole('dialog', { name: 'Játékszabályok' });
  await expect(dialog.getByRole('heading', { name: 'Két vevő' })).toBeVisible();
  await expect(dialog.getByText('Öt piaci napon át', { exact: false })).toBeVisible();
  await dialog.getByRole('button', { name: 'Narráció lejátszása' }).click();
  await expect(dialog.getByRole('button', { name: 'Narráció szüneteltetése' })).toBeVisible();
  const media = dialog.locator('audio');
  await expect.poll(() => media.evaluate((el: HTMLAudioElement) => ({
    ready: el.readyState > 1, source: new URL(el.currentSrc).pathname,
  }))).toEqual({ ready: true, source: '/narration/hu/s1.mp3' });
  const playing = await media.elementHandle();
  await dialog.getByRole('button', { name: 'Bezárás' }).click();
  await expect(dialog).toBeHidden();
  expect(await playing!.evaluate((element: HTMLAudioElement) => element.paused)).toBe(true);
});
