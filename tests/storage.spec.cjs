const { test, expect, openApp, addTask, KEY, legacyKeys, task, snapshot } = require('./helpers.cjs');

const legacy = () => ({
  beltagy_todos: JSON.stringify([task({ category: 'Personal', id: 'legacy' })], null, 2),
  beltagy_prefs: '{ "appName": "My space", "selectedCategory": "Ideas" }',
  beltagy_ibadah: JSON.stringify({ kahf: ['2026-12-03'], athkar: { '2026-12-03': 3 }, tasbih: {}, khatmah: 12, khatmahDaily: { date: '2026-12-03', read: 1, readPages: [12], target: 5, time: '09:30' } }),
  beltagy_counts: '{"athkar":{"1":1},"tasbih":{"201":2}}',
  beltagy_lang: 'ar',
  beltagy_theme: 'light'
});

test('migration persists one validated snapshot and preserves all six legacy byte strings', async ({ page }) => {
  const original = legacy();
  await openApp(page, original);
  const result = await page.evaluate(({ key, keys }) => ({ snapshot: JSON.parse(localStorage.getItem(key)), writes: window.storageWrites, legacy: Object.fromEntries(keys.map(k => [k, localStorage.getItem(k)])) }), { key: KEY, keys: legacyKeys });
  expect(result.legacy).toEqual(original);
  expect(result.snapshot).toEqual(snapshot({ todos: [task({ id: 'legacy', category: 'Essence' })], prefs: { appName: 'My space', selectedCategory: 'Essence' }, ibadah: JSON.parse(original.beltagy_ibadah), counts: JSON.parse(original.beltagy_counts), language: 'ar', theme: 'light' }));
  expect(result.writes.map(([key]) => key)).toEqual([KEY]);
  await page.reload();
  await expect(page.locator('#category-dock').getByRole('button', { name: '• الكل', exact: true })).toBeVisible();
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY)).toEqual(result.snapshot);
  expect(await page.evaluate(() => window.storageWrites)).toEqual([]);
});

test('valid snapshot is authoritative and loads tasks preferences counters and theme', async ({ page }) => {
  const saved = snapshot({ todos: [task()], prefs: { appName: 'Saved', selectedCategory: 'All' }, counts: { athkar: { '1': 1 }, tasbih: { '201': 5 } }, language: 'en', theme: 'light' });
  await openApp(page, { [KEY]: JSON.stringify(saved), beltagy_todos: 'broken legacy is not read' });
  await expect(page.getByText('Read notes', { exact: true })).toBeVisible();
  await expect(page.locator('html')).not.toHaveClass(/dark/);
  await page.getByRole('button', { name: 'Tasbih', exact: true }).click();
  await expect(page.getByRole('button', { name: '5 / 33', exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.storageWrites)).toEqual([]);
});

const invalidSnapshots = [
  ['invalid JSON', '{'], ['null root', 'null'], ['unsupported version', JSON.stringify(snapshot({ version: 2 }))],
  ['wrong todos shape', JSON.stringify(snapshot({ todos: {} }))],
  ['nonboolean completed', JSON.stringify(snapshot({ todos: [task({ completed: 'false' })] }))],
  ['numeric ID', JSON.stringify(snapshot({ todos: [task({ id: 3 })] }))],
  ['duplicate IDs', JSON.stringify(snapshot({ todos: [task(), task()] }))],
  ['wrong text type', JSON.stringify(snapshot({ todos: [task({ text: {} })] }))],
  ['invalid category', JSON.stringify(snapshot({ todos: [task({ category: '__proto__' })] }))],
  ['invalid bucket', JSON.stringify(snapshot({ todos: [task({ viewMode: 'Other' })] }))],
  ['negative count', JSON.stringify(snapshot({ counts: { athkar: { '1': -1 }, tasbih: {} } }))],
  ['bad history', JSON.stringify(snapshot({ ibadah: { kahf: {}, athkar: {}, tasbih: {} } }))],
  ['bad daily tracker', JSON.stringify(snapshot({ ibadah: { kahf: [], athkar: {}, tasbih: {}, khatmahDaily: { date: 'bad', readPages: {}, read: 0 } } }))],
  ['bad theme', JSON.stringify(snapshot({ theme: {} }))]
];
for (const [label, raw] of invalidSnapshots) {
  test(`invalid snapshot: ${label} stays untouched with visible recovery`, async ({ page }) => {
    await openApp(page, { [KEY]: raw });
    await expect(page.getByRole('alert')).toContainText('not saved');
    await addTask(page, 'Must not overwrite');
    expect(await page.evaluate(key => localStorage.getItem(key), KEY)).toBe(raw);
    expect(await page.evaluate(() => window.storageWrites)).toEqual([]);
  });
}

for (const [key, raw] of [['beltagy_todos', '{}'], ['beltagy_prefs', 'null'], ['beltagy_ibadah', '{"kahf":null}'], ['beltagy_counts', '{"athkar":[]}'], ['beltagy_lang', 'xx'], ['beltagy_theme', 'blue']]) {
  test(`invalid legacy ${key} is not silently replaced or migrated`, async ({ page }) => {
    await openApp(page, { [key]: raw });
    await expect(page.getByRole('alert')).toBeVisible();
    expect(await page.evaluate(key => localStorage.getItem(key), KEY)).toBeNull();
    expect(await page.evaluate(key => localStorage.getItem(key), key)).toBe(raw);
    expect(await page.evaluate(() => window.storageWrites)).toEqual([]);
  });
}

test('inaccessible storage keeps the app usable with visible recovery and no writes', async ({ page }) => {
  await openApp(page, {}, 'access');
  await expect(page.getByRole('alert')).toContainText('not saved');
  await page.getByRole('button', { name: 'Weekly', exact: true }).click();
  await addTask(page, 'Unsaved');
  expect(await page.evaluate(() => window.storageWrites)).toEqual([]);
  await page.getByRole('button', { name: 'Download private backup' }).click();
  await expect(page.getByRole('alert')).toContainText('backup');
});

test('quota during migration never declares completion or changes the six legacy strings', async ({ page }) => {
  const original = legacy();
  await openApp(page, original, 'quota');
  await expect(page.getByRole('alert')).toContainText('not saved');
  const result = await page.evaluate(({ key, keys }) => ({ saved: localStorage.getItem(key), old: Object.fromEntries(keys.map(k => [k, localStorage.getItem(k)])), writes: window.storageWrites }), { key: KEY, keys: legacyKeys });
  expect(result.saved).toBeNull();
  expect(result.old).toEqual(original);
  expect(result.writes.map(([key]) => key)).toEqual([KEY]);
  await page.evaluate(() => { window.allowStorage = true; });
  await page.getByRole('button', { name: 'Retry saving' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).todos[0].id, KEY)).toBe('legacy');
  expect(await page.evaluate(keys => Object.fromEntries(keys.map(k => [k, localStorage.getItem(k)])), legacyKeys)).toEqual(original);
});

test('reset is blocked if backup access fails and failed reset preserves original bytes', async ({ page }) => {
  const raw = '{broken';
  await openApp(page, { [KEY]: raw }, 'access');
  let dialogs = 0;
  page.on('dialog', dialog => { dialogs++; return dialog.accept(); });
  await page.getByRole('button', { name: 'Reset local data' }).click();
  expect(dialogs).toBe(1);
  await expect(page.getByRole('alert')).toContainText('Reset is blocked');
  expect(await page.evaluate(() => window.storageWrites)).toEqual([]);
  await page.evaluate(() => { window.allowStorage = true; window.failWrites = true; });
  await page.getByRole('button', { name: 'Reset local data' }).click();
  await expect(page.getByRole('alert')).toContainText('Reset failed');
  expect(await page.evaluate(key => localStorage.getItem(key), KEY)).toBe(raw);
});

test('failed atomic snapshot write leaves prior snapshot intact and task input recoverable', async ({ page }) => {
  const raw = JSON.stringify(snapshot({ todos: [task()] }));
  await openApp(page, { [KEY]: raw });
  await page.evaluate(() => { window.failWrites = true; });
  await addTask(page, 'Unsaved task');
  await expect(page.getByRole('alert')).toContainText('not saved');
  await expect(page.locator('#todo-input')).toHaveValue('Unsaved task');
  expect(await page.evaluate(key => localStorage.getItem(key), KEY)).toBe(raw);
  expect(await page.evaluate(() => window.storageWrites.map(([key]) => key))).toEqual([KEY]);
  await page.evaluate(() => { window.failWrites = false; });
  await page.getByRole('button', { name: 'Retry saving' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY);
  expect(saved.todos.map(t => t.text)).toEqual(['Unsaved task', 'Read notes']);
});

test('backup is exact private JSON; cancel at both reset confirmations preserves invalid bytes', async ({ page }) => {
  const raw = '{broken';
  const original = legacy();
  await openApp(page, { [KEY]: raw, ...original });
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download private backup' }).click();
  const download = await downloaded;
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  expect(JSON.parse(Buffer.concat(chunks).toString()).storage).toEqual({ [KEY]: raw, ...original });
  page.once('dialog', dialog => dialog.dismiss());
  await page.getByRole('button', { name: 'Reset local data' }).click();
  expect(await page.evaluate(key => localStorage.getItem(key), KEY)).toBe(raw);
  let dialogs = 0;
  const cancelFinal = dialog => { dialogs++; return dialogs === 1 ? dialog.accept() : dialog.dismiss(); };
  page.on('dialog', cancelFinal);
  await page.getByRole('button', { name: 'Reset local data' }).click();
  page.off('dialog', cancelFinal);
  expect(dialogs).toBe(2);
  expect(await page.evaluate(key => localStorage.getItem(key), KEY)).toBe(raw);
  page.on('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Reset local data' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY)).toEqual(snapshot());
  expect(await page.evaluate(keys => Object.fromEntries(keys.map(k => [k, localStorage.getItem(k)])), legacyKeys)).toEqual(original);
});
