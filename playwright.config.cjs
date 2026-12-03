const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests',
  timeout: 30000,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  outputDir: process.env.TODO_OUTPUT || './test-results',
  use: {
    baseURL: 'http://127.0.0.1:4187',
    viewport: { width: 1100, height: 900 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] }
  },
  webServer: {
    command: 'node scripts/serve.cjs',
    url: 'http://127.0.0.1:4187',
    reuseExistingServer: false
  }
});
