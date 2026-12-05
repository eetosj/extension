// Exercise the exact release packages in disposable profiles. WebDriver serves a
// controlled picker at a single test URL; the background fetch uses OpenAI.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Builder, By, Key } from 'selenium-webdriver';
import chrome from 'selenium-webdriver/chrome.js';
import firefox from 'selenium-webdriver/firefox.js';
import { Network } from 'selenium-webdriver/bidi/generated/network.js';
import { HttpResponse } from 'selenium-webdriver/devtools/networkinterceptor.js';
import { parsePricing, PRICING_URL, multiplier } from '../src/pricing.js';
import { firefoxPackage } from '../scripts/firefox-package.js';

const fixtureUrl = 'https://chatgpt.com/__model_price_fixture__';
const fixture = await readFile(new URL('./fixtures/picker.html', import.meta.url), 'utf8');
const chromeBuild = fileURLToPath(new URL('../dist/chrome', import.meta.url));
const firefoxBuild = await firefoxPackage(fileURLToPath(new URL('../dist', import.meta.url)));
assert.deepEqual(await readFile(firefoxBuild.file), firefoxBuild.bytes, 'XPI must match the unpacked build');
const rates = parsePricing(await (await fetch(PRICING_URL)).text());
const proBadge = 'API ' + multiplier(rates['gpt-6-astra'], rates['gpt-6-sol']);
const solBadgeWithMini = 'API ' + multiplier(rates['gpt-6-sol'], rates['gpt-4o-mini']);
const badge = '[data-chatgpt-api-price]';
const tip = '[data-chatgpt-api-price-tip]:not([hidden])';

async function serveFixture(driver, name) {
  if (name === 'chrome') {
    const response = new HttpResponse(fixtureUrl);
    response.addHeaders('Content-Type', 'text/html; charset=utf-8');
    response.body = fixture;
    await driver.onIntercept(await driver.createCDPConnection('page'), response, () => {});
    return;
  }
  const network = await Network.create(driver);
  await network.addCallback(Network.BEFORE_REQUEST_SENT, async ({ request, isBlocked }) => {
    if (!isBlocked || request.url !== fixtureUrl) return;
    await network.provideResponse({
      request: request.request, statusCode: 200,
      headers: [{ name: 'content-type', value: { type: 'string', value: 'text/html; charset=utf-8' } }],
      body: { type: 'base64', value: Buffer.from(fixture).toString('base64') },
    });
  });
  await network.addIntercept({ phases: ['beforeRequestSent'], urlPatterns: [{ type: 'string', pattern: fixtureUrl }] });
}

async function exercise(name) {
  const builder = new Builder().forBrowser(name);
  if (name === 'chrome') {
    const options = new chrome.Options().setBrowserVersion('stable')
      .addArguments('--headless=new', '--window-size=1280,900', '--load-extension=' + chromeBuild);
    if (process.env.CHROME_BINARY) options.setChromeBinaryPath(process.env.CHROME_BINARY);
    builder.setChromeOptions(options);
  } else {
    builder.setFirefoxOptions(new firefox.Options().addArguments('-headless').enableBidi());
  }
  const driver = await builder.build();
  const el = id => driver.findElement(By.id(id));
  const run = (fn, ...args) => driver.executeScript(fn, ...args);
  const expectText = (selector, value) => driver.wait(async () =>
    (await run(s => document.querySelector(s)?.textContent, selector)) === value, 18000, selector + ' expected ' + value);
  try {
    await driver.manage().setTimeouts({ pageLoad: 20000 });
    if (name === 'firefox') await driver.installWebExtension(firefoxBuild.file, { permanent: false });
    await serveFixture(driver, name);
    await driver.get(fixtureUrl);
    await el('trigger').click();
    await expectText('#sol ' + badge, 'API 1×');
    await expectText('#pro ' + badge, proBadge);
    await expectText('#tie ' + badge, 'API 1×');
    await expectText('#unknown ' + badge, 'Price unavailable');
    await expectText('#auto ' + badge, 'Varies');
    assert.equal(await run(s => document.querySelectorAll(s).length,
      ['#cheap ', '#unrelated ', '[data-message-author-role] '].map(s => s + badge).join(',')), 0);

    await driver.actions().move({ origin: await el('pro') }).perform();
    await driver.wait(async () => /gpt-6-astra/.test(await run(s => document.querySelector(s)?.textContent, tip)), 3000);
    await driver.actions().move({ origin: await el('trigger') }).perform();
    await run(() => document.getElementById('sol').focus());
    await driver.actions().sendKeys(Key.ARROW_DOWN, Key.ENTER).perform();
    assert.equal(await el('selected').getText(), 'pro');
    const detail = await run(s => document.querySelector(s)?.innerText, tip);
    for (const part of ['gpt-6-astra', 'input /', 'output per 1M', '1× baseline: GPT-6 Sol', 'Prices checked']) {
      assert.ok(detail.includes(part), detail);
    }
    for (const dark of [false, true]) {
      const layout = await run((selector, useDark) => {
        document.body.classList.toggle('dark', useDark);
        const row = document.getElementById('pro');
        const badge = row.querySelector(selector);
        const box = badge.getBoundingClientRect();
        return { color: getComputedStyle(badge).color, fits: box.width > 0 && box.right <= row.getBoundingClientRect().right,
          pointerEvents: getComputedStyle(badge).pointerEvents };
      }, badge, dark);
      assert.deepEqual(layout, { color: dark ? 'rgb(250, 250, 250)' : 'rgb(36, 36, 36)', fits: true, pointerEvents: 'none' });
    }
    await el('more').click();
    await expectText('#solo ' + badge, 'API 1×');
    await expectText('#pro ' + badge, proBadge);
    await el('more').click();
    await run(() => { document.getElementById('cheap').hidden = false; });
    await expectText('#sol ' + badge, solBadgeWithMini);
    await expectText('#cheap ' + badge, 'API 1×');
    await run(() => { document.getElementById('cheap').remove(); });
    await expectText('#sol ' + badge, 'API 1×');
    await el('sol').sendKeys(Key.ESCAPE);
    await driver.wait(async () => !(await driver.findElements(By.css(badge))).length, 3000);
    assert.equal(await el('sol').getAttribute('aria-describedby'), 'native');
    await run(() => history.pushState({}, '', '/c/fixture-only'));
    await el('trigger').click();
    await expectText('#pro ' + badge, proBadge);
    assert.equal((await driver.findElements(By.css('#models ' + badge))).length, 6);
    await el('trigger').click();
    await el('composer').click();
    await expectText('#effort-high ' + badge, 'API 1×');
    await expectText('#effort-pro ' + badge, proBadge);
    await run(() => document.getElementById('efforts').focus());
    await run(() => document.getElementById('efforts').setAttribute('aria-activedescendant', 'effort-pro'));
    await driver.wait(async () => /gpt-6-astra/.test(await run(s => document.querySelector(s)?.textContent, tip)), 3000);
    await el('effort-high').click();
    await expectText('#effort-pro ' + badge, proBadge);
    await el('composer').click();
    await driver.wait(async () => !(await driver.findElements(By.css(badge))).length, 3000);
    await el('fi-trigger').click();
    await expectText('#fi-toggle ' + badge, 'API 1×');
    assert.equal((await driver.findElements(By.css('[data-model-picker-power-slider] ' + badge))).length, 0);
    assert.equal((await driver.findElements(By.css('#fi-toggle [data-model-selection-label] > ' + badge))).length, 1);
    await el('fi-toggle').click();
    for (const [id, model] of Object.entries({
      'fi-astra': 'gpt-6.2-astra', 'fi-sol': 'gpt-6.2-sol', 'fi-terra': 'gpt-6.1-terra', 'fi-luna': 'gpt-6-luna',
    })) {
      await expectText('#' + id + ' ' + badge, 'API ' + multiplier(rates[model], rates['gpt-6-luna']));
    }
    await expectText('#fi-default ' + badge, 'Varies');
    await expectText('#fi-family ' + badge, 'Price unavailable');
    assert.equal((await driver.findElements(By.css('#fi-older ' + badge))).length, 0);
    const geometry = await run(selector => {
      const panel = document.getElementById('fi-list-panel');
      const lines = [...panel.querySelectorAll('[data-menu-row-content]')].map(line => {
        const name = line.querySelector('.flex-1').getBoundingClientRect();
        const price = line.querySelector(selector).getBoundingClientRect();
        return { right: price.right, sameLine: Math.abs((price.top + price.bottom - name.top - name.bottom) / 2) < 1,
          fits: name.right <= price.left + 1, height: line.parentElement.getBoundingClientRect().height };
      });
      const check = panel.querySelector('svg').getBoundingClientRect();
      return { lines, checkLeft: check.left, scrolls: panel.scrollHeight > panel.clientHeight };
    }, badge);
    assert.ok(geometry.lines.every(line => line.sameLine && line.fits && line.height === 36), JSON.stringify(geometry));
    assert.ok(geometry.lines.every(line => Math.abs(line.right - geometry.lines[0].right) < 1));
    assert.ok(geometry.checkLeft > geometry.lines[0].right);
    assert.equal(geometry.scrolls, false);
    await driver.actions().move({ origin: await el('fi-astra') }).perform();
    assert.ok(await run(selector => {
      const popup = document.getElementById('fi-picker').getBoundingClientRect();
      const tooltip = document.querySelector(selector).getBoundingClientRect();
      return tooltip.left >= popup.right || tooltip.right <= popup.left;
    }, tip), 'Price details leave the menu visible');
    await el('fi-older').click();
    await expectText('#fi-legacy ' + badge, 'API 1×');
    console.log(name, (await driver.getCapabilities()).get('browserVersion'), 'passed packaged picker checks');
  } finally {
    await driver.quit();
  }
}

for (const name of (process.argv.length > 2 ? process.argv.slice(2) : ['chrome', 'firefox'])) {
  await exercise(name);
}
