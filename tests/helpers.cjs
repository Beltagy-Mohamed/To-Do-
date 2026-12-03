const { test: base, expect } = require('@playwright/test');
const fs = require('node:fs');
const test = base.extend({
  page: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await use(page);
    expect(errors, 'No uncaught application errors').toEqual([]);
  }
});
const KEY = 'beltagy_state_v1';
const legacyKeys = ['beltagy_todos', 'beltagy_prefs', 'beltagy_ibadah', 'beltagy_counts', 'beltagy_lang', 'beltagy_theme'];
const task = (overrides = {}) => ({ id: 'first', text: 'Read notes', completed: false, category: 'Essence', viewMode: 'Daily', createdAt: '2026-12-03T00:00:00.000Z', reminderTime: null, reminded: false, ...overrides });
const snapshot = (overrides = {}) => ({ version: 1, todos: [], prefs: { appName: '', selectedCategory: 'Essence' }, ibadah: { kahf: [], athkar: {}, tasbih: {} }, counts: { athkar: {}, tasbih: {} }, language: 'en', theme: 'dark', ...overrides });

async function openApp(page, storage = {}, failure = '') {
  const unexpected = [];
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/main.js' && process.env.TODO_MAIN_FILE) return route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(process.env.TODO_MAIN_FILE, 'utf8') });
    if (url.pathname === '/storage.js' && process.env.TODO_STORAGE_FILE) return route.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(process.env.TODO_STORAGE_FILE, 'utf8') });
    if (url.hostname === '127.0.0.1') return route.continue();
    if (url.hostname === 'cdn.tailwindcss.com') return route.fulfill({ contentType: 'text/javascript', body: 'window.tailwind = {}; document.write(\'<link rel="stylesheet" href="/tests/fixtures/tailwind.css">\');' });
    if (url.hostname === 'unpkg.com') return route.fulfill({ contentType: 'text/javascript', body: 'window.lucide = { createIcons() {} };' });
    if (url.hostname === 'cdn.jsdelivr.net') return route.fulfill({ contentType: 'text/javascript', body: 'window.Chart = class { destroy() {} };' });
    if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') return route.fulfill({ contentType: 'text/css', body: '' });
    if (url.hostname === 'everyayah.com' || url.hostname === 'assets.mixkit.co') return route.fulfill({ status: 503, body: 'Media fixture not configured' });
    unexpected.push(url.href);
    return route.abort();
  });
  await page.addInitScript(({ storage, failure }) => {
    if (!sessionStorage.getItem('__btask_seeded')) {
      for (const [key, value] of Object.entries(storage)) localStorage.setItem(key, value);
      sessionStorage.setItem('__btask_seeded', 'yes');
    }
    window.storageWrites = [];
    const get = Storage.prototype.getItem;
    const set = Storage.prototype.setItem;
    Storage.prototype.getItem = function(key) {
      if (failure === 'access' && !window.allowStorage) throw new DOMException('Storage blocked', 'SecurityError');
      return get.call(this, key);
    };
    Storage.prototype.setItem = function(key, value) {
      window.storageWrites.push([key, value]);
      if ((failure === 'quota' && !window.allowStorage) || window.failWrites) throw new DOMException('Storage full', 'QuotaExceededError');
      return set.call(this, key, value);
    };
  }, { storage, failure });
  await page.goto('/');
  await expect(page.locator('#category-dock').getByRole('button', { name: /All|الكل/ })).toBeVisible();
  expect(unexpected).toEqual([]);
}

async function addTask(page, text) {
  await page.locator('#todo-input').fill(text);
  await page.locator('#todo-input').press('Enter');
}

module.exports = { test, expect, openApp, addTask, KEY, legacyKeys, task, snapshot };
