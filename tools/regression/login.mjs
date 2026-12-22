import { openPage } from './browser.mjs';
import assert from 'node:assert/strict';
const { page, browser, settle, errors } = await openPage(process.argv.at(-1));
try {
  for (const [width, user] of [
    [1440, 'admin'],
    [1280, 'pjm'],
    [390, 'dev'],
  ]) {
    await page.setViewport({ width, height: 850 });
    await page.goto(process.argv.at(-1), { waitUntil: 'load' });
    await settle();
    assert.match(await page.title(), /一体化产品研发系统 · V60/);
    await page.click('.login-demo summary');
    await page.click('[data-demo-account="' + user + '"]');
    await page.click('[data-login=submit]');
    await page.waitForSelector('#appView .card', { visible: true, timeout: 3000 });
    await settle();
    const text = () => page.$eval('#appView', (n) => n.innerText.slice(0, 22));
    const visible = await text();
    assert.ok(visible.length);
    await page.reload({ waitUntil: 'load' });
    await settle();
    assert.equal(await text(), visible);
    console.log(width, user, visible.replaceAll('\n', ' '), 'reload OK');
    await page.click('[data-profile-action=toggle]');
    await page.click('[data-profile-action=logout]');
    await page.click('[data-profile-action=logout-confirm]');
    await page.waitForSelector('.login-page', { timeout: 3000 });
  }
  assert.deepEqual(errors, []);
  console.log('logout OK, no runtime errors');
} finally {
  await browser.close();
}
