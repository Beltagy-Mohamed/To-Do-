const { test, expect, openApp } = require('./helpers.cjs');

async function mediaFixture(page, failures = []) {
  const attempts = new Map();
  await page.route('https://everyayah.com/**', async route => {
    const verse = new URL(route.request().url()).pathname.split('/').pop();
    const attempt = (attempts.get(verse) || 0) + 1;
    attempts.set(verse, attempt);
    if (failures.some(([v, n]) => v === verse && n === attempt)) return route.fulfill({ status: 503, body: 'Real failed media resource' });
    return route.fulfill({ status: 302, headers: { location: `http://127.0.0.1:4187/__test/audio.wav?verse=${verse}&attempt=${attempt}` } });
  });
  return attempts;
}

async function openMushaf(page, failures = []) {
  await openApp(page);
  const attempts = await mediaFixture(page, failures);
  // Install native media event observation in the current document too.
  await page.evaluate(() => {
    window.mediaLoads = 0; window.mediaEmptied = 0; window.nativeMediaErrors = 0;
    document.addEventListener('loadstart', e => { if (e.target instanceof HTMLMediaElement) window.mediaLoads++; }, true);
    document.addEventListener('emptied', e => { if (e.target instanceof HTMLMediaElement) window.mediaEmptied++; }, true);
    document.addEventListener('error', e => { if (e.target instanceof HTMLMediaElement && e.isTrusted && e.target.error) window.nativeMediaErrors++; }, true);
  });
  await page.getByRole('button', { name: 'Mushaf', exact: true }).click();
  await expect(page.locator('#ayah-1')).toContainText('ٱللَّهِ');
  return attempts;
}

test('native failed first resource retries successfully; normal pause/resume does not reload or reset position', async ({ page }) => {
  const attempts = await openMushaf(page, [['001001.mp3', 1]]);
  await page.locator('#btn-mushaf-audio').click();
  await expect.poll(() => page.evaluate(() => window.nativeMediaErrors)).toBe(1);
  await expect(page.getByRole('status')).toContainText('retry');
  await page.locator('#btn-mushaf-audio').click();
  await expect.poll(() => page.locator('#mushaf-audio-player').evaluate(a => !a.paused && a.readyState >= 2 && !a.error)).toBe(true);
  expect(attempts.get('001001.mp3')).toBe(2);
  await page.locator('#mushaf-audio-player').evaluate(async a => { a.currentTime = 4; await new Promise(resolve => a.addEventListener('seeked', resolve, { once: true })); });
  await page.locator('#btn-mushaf-audio').click();
  const before = await page.evaluate(() => ({ time: document.getElementById('mushaf-audio-player').currentTime, loads: window.mediaLoads, emptied: window.mediaEmptied, src: document.getElementById('mushaf-audio-player').src }));
  await page.locator('#btn-mushaf-audio').click();
  await expect.poll(() => page.locator('#mushaf-audio-player').evaluate(a => !a.paused)).toBe(true);
  const after = await page.evaluate(() => ({ time: document.getElementById('mushaf-audio-player').currentTime, loads: window.mediaLoads, emptied: window.mediaEmptied, src: document.getElementById('mushaf-audio-player').src }));
  expect(after.loads).toBe(before.loads);
  expect(after.emptied).toBe(before.emptied);
  expect(after.src).toBe(before.src);
  expect(after.time).toBeGreaterThanOrEqual(before.time);
  expect(after.time - before.time).toBeLessThan(2);
});

test('native later-verse repeated failures retry that verse rather than resetting playlist', async ({ page }) => {
  const attempts = await openMushaf(page, [['001002.mp3', 1], ['001002.mp3', 2]]);
  await page.locator('#btn-mushaf-audio').click();
  await expect.poll(() => page.locator('#mushaf-audio-player').evaluate(a => !a.paused && a.readyState >= 2)).toBe(true);
  await page.locator('#mushaf-audio-player').evaluate(async a => { a.currentTime = a.duration - 0.05; });
  await expect.poll(() => page.evaluate(() => window.nativeMediaErrors)).toBe(1);
  await page.locator('#btn-mushaf-audio').click();
  await expect.poll(() => page.evaluate(() => window.nativeMediaErrors)).toBe(2);
  await page.locator('#btn-mushaf-audio').click();
  await expect.poll(() => page.locator('#mushaf-audio-player').evaluate(a => !a.paused && a.readyState >= 2 && !a.error)).toBe(true);
  expect(attempts.get('001001.mp3')).toBe(1);
  expect(attempts.get('001002.mp3')).toBe(3);
  await expect(page.locator('#ayah-2')).toHaveClass(/ayah-active/);
});

test('switching pages and leaving/reentering reader cancels obsolete audio and updates controls', async ({ page }) => {
  await openMushaf(page);
  await page.locator('#btn-mushaf-audio').click();
  await expect.poll(() => page.locator('#mushaf-audio-player').evaluate(a => !a.paused && a.readyState >= 2)).toBe(true);
  await page.getByRole('button', { name: 'Next Quran page' }).click();
  await expect(page.locator('#mushaf-page-number')).toHaveText('2');
  await expect.poll(() => page.locator('#mushaf-audio-player').evaluate(a => a.paused)).toBe(true);
  await expect(page.locator('#btn-mushaf-audio')).toHaveAttribute('aria-label', 'Play Quran audio');
  await page.locator('#btn-mushaf-audio').click();
  await expect.poll(() => page.locator('#mushaf-audio-player').evaluate(a => !a.paused && a.readyState >= 2 && a.src.includes('002001'))).toBe(true);
  await page.getByRole('button', { name: 'Daily', exact: true }).click();
  await expect.poll(() => page.locator('#mushaf-audio-player').evaluate(a => a.paused)).toBe(true);
  await page.getByRole('button', { name: 'Mushaf', exact: true }).click();
  await expect(page.locator('#btn-mushaf-audio')).toHaveAttribute('aria-label', 'Play Quran audio');
  await expect(page.locator('.ayah-active')).toHaveCount(0);
});

test('leaving during pending play cannot revive obsolete playback', async ({ page }) => {
  await openMushaf(page);
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  await page.route('https://everyayah.com/**', async route => { await gate; await route.fulfill({ status: 302, headers: { location: 'http://127.0.0.1:4187/__test/audio.wav' } }); });
  const requested = page.waitForRequest('https://everyayah.com/**');
  await page.locator('#btn-mushaf-audio').click();
  await requested;
  const aborted = page.waitForEvent('requestfailed', request => request.url().startsWith('https://everyayah.com/'));
  await page.getByRole('button', { name: 'Daily', exact: true }).click();
  await aborted;
  release();
  await expect.poll(() => page.locator('#mushaf-audio-player').evaluate(a => a.paused)).toBe(true);
  await expect(page.locator('#mushaf-audio-player')).not.toHaveAttribute('src');
  await page.getByRole('button', { name: 'Mushaf', exact: true }).click();
  await expect(page.locator('#btn-mushaf-audio')).toHaveAttribute('aria-label', 'Play Quran audio');
});
