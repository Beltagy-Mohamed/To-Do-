const { test, expect, openApp, addTask, KEY, task } = require('./helpers.cjs');

test('task markup and reminder toast remain literal text', async ({ page }) => {
  await openApp(page);
  const text = '<img src=x onerror="window.injected=1"> & \'task\'';
  await addTask(page, text);
  await expect(page.locator('#todo-list').getByText(text, { exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.injected)).toBeUndefined();
  await page.evaluate(text => showToast(text), text);
  await expect(page.getByText(text, { exact: true })).toHaveCount(2);
  expect(await page.locator('#todo-list img').count()).toBe(0);
});

test('weekly tasks stay weekly and rapid creation has distinct identities', async ({ page }) => {
  await openApp(page);
  await page.getByRole('button', { name: 'Weekly', exact: true }).click();
  await page.evaluate(() => {
    const original = Date.now;
    Date.now = () => 1796256000000;
    for (const text of ['One', 'Two']) { document.getElementById('todo-input').value = text; addTodo(); }
    Date.now = original;
  });
  await expect(page.locator('#todo-list').getByText('One', { exact: true })).toBeVisible();
  const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY);
  expect(saved.todos.map(t => t.viewMode)).toEqual(['Weekly', 'Weekly']);
  expect(new Set(saved.todos.map(t => t.id)).size).toBe(2);
  await page.getByRole('button', { name: 'Daily', exact: true }).click();
  await expect(page.locator('#todo-list').getByText('One', { exact: true })).toHaveCount(0);
});

test('quoted legacy IDs bind completion and deletion to only their task', async ({ page }) => {
  const id = "x');window.injected=2;//";
  await openApp(page, { beltagy_todos: JSON.stringify([task({ id }), task({ id: 'second', text: 'Keep me', viewMode: 'Weekly' })]) });
  await page.getByRole('button', { name: 'Complete task', exact: true }).click();
  expect(await page.evaluate(() => window.injected)).toBeUndefined();
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).todos.map(t => [t.id, t.completed]), KEY)).toEqual([[id, true], ['second', false]]);
  await page.getByRole('button', { name: 'Delete task', exact: true }).click();
  await page.getByRole('button', { name: 'Weekly', exact: true }).click();
  await expect(page.getByText('Keep me', { exact: true })).toBeVisible();
  const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY);
  expect(saved.todos.map(t => t.id)).toEqual(['second']);
});

test('Enter is scoped to the visible task input and never a hidden/background modal input', async ({ page }) => {
  await openApp(page);
  await addTask(page, 'Focus');
  await page.getByRole('button', { name: 'Focus Mode' }).click();
  await expect(page.locator('#timer-modal')).toBeVisible();
  await page.locator('#todo-input').evaluate(input => { input.value = 'Do not submit'; input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
  await page.locator('#timer-toggle-btn').press('Enter');
  const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY);
  expect(saved.todos.map(t => t.text)).toEqual(['Focus']);
  await page.getByRole('button', { name: 'Close focus timer' }).click();
  for (let i = 0; i < 3; i++) {
    await page.getByRole('button', { name: 'Focus Mode' }).click();
    await page.getByRole('button', { name: 'Close focus timer' }).click();
  }
  await addTask(page, 'Only once');
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).todos.length, KEY)).toBe(2);
});

test('Enter does not submit the hidden task input', async ({ page }) => {
  await openApp(page);
  await page.locator('#todo-input').evaluate(input => {
    input.value = 'Hidden task';
    input.style.visibility = 'hidden';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  });
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).todos, KEY)).toEqual([]);
});

test('worship view hides the task empty state', async ({ page }) => {
  await openApp(page);
  await page.getByRole('button', { name: 'Mushaf', exact: true }).click();
  await expect(page.locator('#empty-state')).not.toBeVisible();
});

test('returning from worship restores task layout', async ({ page }) => {
  await openApp(page);
  await page.getByRole('button', { name: 'Tasbih', exact: true }).click();
  await page.getByRole('button', { name: 'Daily', exact: true }).click();
  await expect(page.locator('#todo-list')).toHaveCSS('display', 'block');
});

test('timer uses elapsed time across throttled ticks, pause, focus and close', async ({ page }) => {
  await openApp(page, { beltagy_todos: JSON.stringify([task()]) });
  await page.clock.install({ time: new Date('2026-12-03T12:00:00Z') });
  await page.clock.pauseAt(new Date('2026-12-03T12:00:01Z'));
  await page.getByRole('button', { name: 'Focus Mode' }).click();
  await expect(page.locator('#timer-display')).toHaveText('25:00');
  await page.locator('#timer-toggle-btn').click();
  await page.clock.fastForward(65000);
  await expect(page.locator('#timer-display')).toHaveText('23:55');
  await page.locator('#timer-toggle-btn').click();
  await page.clock.fastForward(120000);
  await page.evaluate(() => { window.dispatchEvent(new Event('focus')); document.dispatchEvent(new Event('visibilitychange')); });
  await expect(page.locator('#timer-display')).toHaveText('23:55');
  await page.locator('#timer-toggle-btn').click();
  await page.clock.fastForward(5000);
  await expect(page.locator('#timer-display')).toHaveText('23:50');
  await page.getByRole('button', { name: 'Close focus timer' }).click();
  await page.clock.fastForward(10000);
  await page.getByRole('button', { name: 'Focus Mode' }).click();
  await expect(page.locator('#timer-display')).toHaveText('25:00');
  await expect(page.locator('#timer-toggle-btn')).toHaveAttribute('aria-label', 'Start timer');
  await page.locator('#timer-toggle-btn').click();
  await page.clock.fastForward(1501000);
  await expect(page.locator('#timer-display')).toHaveText('00:00');
  await expect(page.locator('#timer-toggle-btn')).toHaveAttribute('aria-label', 'Start timer');
});

test('repeated timer lifecycle owns only one interval and deleting its task releases it', async ({ page }) => {
  await openApp(page, { beltagy_todos: JSON.stringify([task()]) });
  await page.evaluate(() => {
    const set = window.setInterval;
    const clear = window.clearInterval;
    window.focusIntervals = new Set();
    window.setInterval = (...args) => { const id = set(...args); window.focusIntervals.add(id); return id; };
    window.clearInterval = id => { window.focusIntervals.delete(id); clear(id); };
  });
  for (let i = 0; i < 3; i++) {
    await page.getByRole('button', { name: 'Focus Mode' }).click();
    await page.locator('#timer-toggle-btn').click();
    await page.evaluate(() => { for (let n = 0; n < 3; n++) { window.dispatchEvent(new Event('focus')); document.dispatchEvent(new Event('visibilitychange')); } });
    expect(await page.evaluate(() => window.focusIntervals.size)).toBe(1);
    await page.getByRole('button', { name: 'Close focus timer' }).click();
    expect(await page.evaluate(() => window.focusIntervals.size)).toBe(0);
  }
  await page.getByRole('button', { name: 'Focus Mode' }).click();
  await page.locator('#timer-toggle-btn').click();
  await page.evaluate(() => deleteTodo('first'));
  await expect(page.locator('#timer-modal')).not.toBeVisible();
  expect(await page.evaluate(() => window.focusIntervals.size)).toBe(0);
});
