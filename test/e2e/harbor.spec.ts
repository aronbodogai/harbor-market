import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import type { Replay } from '../../src/engine/game';
import { replaySettlements } from '../../src/engine/game';

function observe(page: Page) {
  const frames: string[] = [];
  const failures: string[] = [];
  page.on('pageerror', error => failures.push(error.message));
  page.on('websocket', socket => {
    if (!socket.url().endsWith('/socket')) return;
    socket.on('framereceived', frame => frames.push(String(frame.payload)));
  });
  return { frames, failures };
}

async function roomRules(page: Page) {
  const dialog = page.getByRole('dialog', { name: 'How to play' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Got it' }).click();
}

async function offer(page: Page, buyer: string, quantity: string, price: string) {
  await page.getByRole('radio', { name: buyer, exact: true }).check();
  await page.getByLabel('Crates', { exact: true }).selectOption(quantity);
  await page.getByLabel('Ask per crate', { exact: true }).selectOption(price);
  const existing = await page.getByRole('button', { name: 'Replace offer' }).count();
  await page.getByRole('button', { name: existing ? 'Replace offer' : 'Submit offer' }).click();
  await expect(page.locator('.offer-confirmation')).toContainText('Accepted · ' + buyer);
}

test('plays five days on two phones and a paired TV without leaking sealed offers', async ({ browser, baseURL }) => {
  const hostContext = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 }, colorScheme: 'dark' });
  const guestContext = await browser.newContext({ baseURL, viewport: { width: 395, height: 850 }, colorScheme: 'light' });
  const tvContext = await browser.newContext({ baseURL, viewport: { width: 1920, height: 1080 }, colorScheme: 'dark' });
  const host = await hostContext.newPage();
  const first = await hostContext.newPage();
  const second = await guestContext.newPage();
  const tv = await tvContext.newPage();
  const peers = [host, first, second, tv].map(observe);
  const [hostPeer, firstPeer, secondPeer, tvPeer] = peers as [ReturnType<typeof observe>, ReturnType<typeof observe>,
    ReturnType<typeof observe>, ReturnType<typeof observe>];
  try {
    await host.goto('/');
    await expect(host.getByRole('heading', { name: 'Set your price.' })).toBeVisible();
    const axe = await new AxeBuilder({ page: host }).analyze();
    expect(axe.violations).toEqual([]);
    await host.getByLabel('Display name').fill('Ada');
    await host.locator('.entry-form').getByRole('button', { name: 'Create room' }).click();
    await roomRules(host);
    await expect(host.getByRole('heading', { name: 'Market lobby' })).toBeVisible();
    const firstUrl = await host.getByRole('link', { name: 'Trader view' }).getAttribute('href');
    await first.setViewportSize({ width: 360, height: 800 });
    await first.goto(firstUrl!);
    await expect(first.getByRole('heading', { name: 'Market lobby' })).toBeVisible();

    await host.getByRole('button', { name: 'Invite players' }).click();
    const invite = host.getByRole('dialog', { name: 'Invite players' });
    await expect(invite.getByRole('img')).toBeVisible();
    const shareLink = await invite.getByRole('textbox').inputValue();
    await host.keyboard.press('Escape');
    await expect(invite).toBeHidden();

    await second.goto(shareLink);
    await second.getByLabel('Language', { exact: true }).selectOption('hu');
    await expect(second.getByRole('heading', { name: 'Szabd meg az árat.' })).toBeVisible();
    await second.getByLabel('Megjelenített név').fill('Béla');
    await second.locator('.entry-form').getByRole('button', { name: 'Csatlakozás', exact: true }).click();
    await roomRules(second);
    await expect(second.getByRole('heading', { name: 'Market lobby' })).toBeVisible();
    await expect(host.getByText('Béla', { exact: true })).toBeVisible();
    for (let index = 1; index <= 2; index++) {
      await host.getByRole('button', { name: 'Add bot' }).click();
      await expect(host.getByText('Bot ' + index, { exact: true })).toBeVisible();
    }

    await host.getByRole('button', { name: 'Pair a TV' }).click();
    const pairing = host.getByRole('dialog', { name: 'TV pairing code' });
    const code = (await pairing.locator('.pair-code').textContent())!.trim();
    await pairing.getByRole('button', { name: 'Close', exact: true }).click();
    await tv.goto('/tv');
    await tv.getByLabel('TV code').fill(code);
    await tv.getByRole('button', { name: 'Pair display' }).click();
    await expect(tv.getByRole('heading', { name: 'Market lobby' })).toBeVisible();
    await tv.reload();
    await expect(tv.getByRole('heading', { name: 'Market lobby' })).toBeVisible();

    const boundaries: { phase: string; at: number }[] = [];
    await host.getByRole('button', { name: 'Open the market' }).click();
    for (let day = 1; day <= 5; day++) {
      await expect(tv.getByRole('heading', { name: 'Offers open' })).toBeVisible({ timeout: 20_000 });
      await expect(tv.getByText('Day ' + day + ' of 5', { exact: true })).toBeVisible();
      boundaries.push({ phase: 'offer', at: Date.now() });
      for (const page of [first, second]) await expect(page.getByRole('heading', { name: 'Your sealed offer' })).toBeVisible();
      const others = [hostPeer, secondPeer, tvPeer].map(peer => peer.frames.length);
      await offer(first, 'Ferry', '2', '3');
      if (day === 1) {
        await offer(first, 'Hotel', '1', '9');
        await first.getByRole('button', { name: 'Withdraw' }).click();
        await expect(first.getByText('Pass confirmed', { exact: true })).toBeVisible();
        await offer(first, 'Ferry', '2', '3');
        await first.reload();
        await expect(first.locator('.offer-confirmation')).toContainText('Accepted · Ferry');
        await expect(first.getByRole('heading', { name: 'Offers open' })).toBeVisible();
        expect(await first.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
      }
      expect([hostPeer, secondPeer, tvPeer].map(peer => peer.frames.length)).toEqual(others);
      await expect(second.locator('.offer-confirmation')).toHaveText('No offer submitted');
      await offer(second, 'Hotel', '1', '3');
      await expect(tv.getByRole('heading', { name: day === 5 ? 'Final standings' : 'Market recap', exact: true }))
        .toBeVisible({ timeout: 49_000 });
      boundaries.push({ phase: 'settled', at: Date.now() });
    }

    const duration = boundaries.at(-1)!.at - boundaries[0]!.at;
    expect(duration).toBeGreaterThan(257_000);
    expect(duration).toBeLessThan(275_000);
    await host.locator('summary').filter({ hasText: 'Host controls' }).click();
    const downloading = host.waitForEvent('download');
    await host.getByRole('button', { name: 'Download replay' }).click();
    const file = await downloading;
    const stream = await file.createReadStream();
    const parts = [];
    for await (const chunk of stream!) parts.push(chunk);
    const replay = JSON.parse(Buffer.concat(parts).toString('utf8')) as Replay;
    expect(replay.settlements).toHaveLength(5);
    expect(replaySettlements(replay)).toEqual(replay.settlements);

    for (const peer of peers) {
      expect(peer.failures).toEqual([]);
      expect(peer.frames.length).toBeGreaterThan(8);
      for (const input of peer.frames) {
        const { type, view } = JSON.parse(input);
        if (!view) continue;
        expect(view).not.toHaveProperty('seed');
        expect(view).not.toHaveProperty('choices');
        expect(view).not.toHaveProperty('sequences');
        for (const round of view.settlements) expect(round.day).toBeLessThan(view.day + (view.phase === 'offer' ? 0 : 1));
        if (peer === tvPeer || peer === hostPeer) expect(view.self).toBeNull();
        if (type !== 'ack') expect(input).not.toContain('submittedAt');
      }
    }
    expect(firstPeer.frames.some(input => input.includes('"accepted":true'))).toBe(true);
    expect(tvPeer.frames.some(input => input.includes('"accepted":true'))).toBe(false);
  } finally {
    await Promise.all([hostContext.close(), guestContext.close(), tvContext.close()]);
  }
});
