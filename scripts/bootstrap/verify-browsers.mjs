#!/usr/bin/env node
import { chromium, firefox, webkit } from 'playwright';

const browsers = [
  ['Chromium', chromium],
  ['Firefox', firefox],
  ['WebKit', webkit],
];
const failures = [];

for (const [name, browserType] of browsers) {
  try {
    const browser = await browserType.launch({ headless: true });
    await browser.close();
    console.log(`${name}: launch ok`);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    failures.push(`${name}: ${message}`);
  }
}

if (failures.length > 0) {
  console.error(failures.join('\n\n'));
  process.exitCode = 1;
}
