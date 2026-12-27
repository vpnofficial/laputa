'use strict';
// Exercise the standalone editor on an isolated in-memory origin, including keyboard focus.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const path = require('node:path');
const file = name => path.join(__dirname, '..', name);

async function test() {
  const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' });
  try {
    const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
    const errors = [];
    page.on('pageerror', error => { errors.push(error); console.error(error); });
    page.setDefaultTimeout(3000);
    await page.route('**/*', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html lang="fa" dir="rtl" data-theme="light"><body><main></main></body></html>' }));
    await page.goto('https://editor.invalid/');
    for (const name of ['style.css', 'mindmap.css', 'workspace.css']) await page.addStyleTag({ path: file(name) });
    for (const name of ['assets/icons.js', 'mindmap.js']) await page.addScriptTag({ path: file(name) });
    await page.evaluate(() => renderMindMap(document.querySelector('main')));
    const node = id => page.locator('[data-node="' + id + '"]');
    const action = name => page.locator('[data-mm="' + name + '"]').first().click();
    const press = key => page.keyboard.press(key);
    const data = () => page.evaluate(() => JSON.parse(localStorage.getItem('mindmaps.v1')).maps[0].nodes);
    const add = async (key, label) => {
      await press(key);
      await page.locator('dialog[open] input[name=label]').fill(label);
      await press('Enter');
      await page.waitForFunction(() => document.activeElement.matches('.mm-node.mm-selected'));
    };
    await node(0).click();
    await press('ArrowRight');
    await node(1).evaluate(el => { if (el !== document.activeElement) throw Error('Unexpected arrow navigation'); });
    await add('Tab', 'جدید');
    await add('Enter', 'هم‌سطح');
    assert.deepEqual((await data()).slice(-2).map(n => n.parent), [1, 1]);
    await add('F2', 'موضوع تازه');
    assert.equal((await data()).at(-1).label, 'موضوع تازه');
    await node(1).click();
    await press('Space');
    assert.equal(await node(14).count(), 0);
    await press('ControlOrMeta+f');
    await page.locator('dialog[open] input').fill('موضوع تازه');
    await press('Enter');
    assert.equal(await node(14).getAttribute('aria-pressed'), 'true');
    await press('ControlOrMeta+d');
    assert.equal((await data()).length, 16);
    await press('ControlOrMeta+z');
    assert.equal((await data()).length, 15);
    await press('ControlOrMeta+Shift+z');
    assert.equal((await data()).length, 16);
    await action('arrange');
    await node(1).click({ button: 'right' });
    await page.locator('.mm-menu [data-mm=duplicate]').click();
    assert.equal((await data()).length, 22);
    await action('keys');
    assert(await page.locator('.mm-keys').isVisible());
    await press('Escape');
    for (const width of [920, 720, 621, 560, 450, 390, 320, 270]) {
      await page.setViewportSize({ width, height: 780 });
      const clipped = await page.locator('.mm-toolbar').evaluateAll(list => list.some(el => el.scrollWidth > el.clientWidth + 1));
      assert.equal(clipped, false, 'Clipped toolbar at ' + width);
    }
    await action('arrange');
    await action('more');
    await page.locator('.mm-menu [data-mm=delete]').click();
    await page.locator('dialog[open] button[type=submit]').click();
    assert.equal((await data()).length, 16);
    assert.deepEqual(errors, []);
    console.log('Mind map editing, shortcuts, folded search, history, responsive controls and branch operations passed.');
  } finally { await browser.close(); }
}
test().catch(error => { console.error(error); process.exitCode = 1; });
