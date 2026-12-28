import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { existsSync } from 'node:fs';
import { articles, base, homes, nav, origin, paths, withPrompts } from './pages.js';

const root = new URL('../../', import.meta.url);
const pages = [...paths, '/404.html'];

for (const path of pages) {
  test(`${path} loads without errors`, async ({ page }) => {
    const problems = [];
    page.on('console', (message) => { if (message.type() === 'error') problems.push(message.text()); });
    page.on('pageerror', (error) => problems.push(String(error)));
    page.on('response', (response) => { if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`); });
    page.on('request', (request) => {
      if (/^http/.test(request.url()) && !request.url().startsWith('http://127.0.0.1')) problems.push(`outside request: ${request.url()}`);
    });
    await page.goto(path);
    for (const image of await page.locator('img').all()) {
      await image.scrollIntoViewIfNeeded();
      await expect.poll(() => image.evaluate((element) => element.naturalWidth), `${path} shows its pictures`).toBeGreaterThan(0);
    }
    expect(problems).toEqual([]);
  });

  test(`${path} is accessible`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(path);
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
      .analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.map((node) => node.target).join(' | ')}`)).toEqual([]);
  });

  test(`${path} fits narrow and enlarged screens`, async ({ page }) => {
    await page.goto(path);
    for (const width of [320, 390, 768, 1024, 1440, 2200]) {
      await page.setViewportSize({ width, height: 800 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `sideways scroll at ${width}px`).toBeLessThanOrEqual(0);
    }
    await page.setViewportSize({ width: 640, height: 800 });
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, 'sideways scroll with text at 200%').toBeLessThanOrEqual(0);
  });
}

// Pictures of every page for a person to look at. They are in the report of each run.
for (const path of pages) {
  test(`${path} picture`, async ({ page }, info) => {
    test.skip(!['chromium', 'iphone'].includes(info.project.name), 'one desktop and one phone are enough');
    await page.goto(path);
    for (const image of await page.locator('img[loading="lazy"]').all()) await image.scrollIntoViewIfNeeded();
    await info.attach('page', { body: await page.screenshot({ fullPage: true, scale: 'css' }), contentType: 'image/png' });
  });
}

for (const path of paths) {
  test(`${path} tells search engines what it is`, async ({ page }) => {
    await page.goto(path);
    await expect(page).toHaveTitle(/\S/);
    await expect(page.locator('h1')).toHaveCount(1);
    const seo = await page.evaluate(() => {
      const get = (selector, name) => document.querySelector(selector)?.getAttribute(name);
      return {
        lang: document.documentElement.lang,
        description: get('meta[name="description"]', 'content'),
        canonical: get('link[rel="canonical"]', 'href'),
        image: get('meta[property="og:image"]', 'content'),
        languages: Object.fromEntries([...document.querySelectorAll('link[rel="alternate"][hreflang]')].map((l) => [l.hreflang, l.href])),
        data: [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent),
        robots: get('meta[name="robots"]', 'content'),
      };
    });
    expect(seo.canonical).toBe(origin + path);
    expect((seo.description ?? '').replace(/[\u1100-\uffff]/g, '--').length, 'a Chinese character says as much as two letters').toBeGreaterThan(30);
    expect(seo.robots ?? '').not.toContain('noindex');
    expect(existsSync(new URL(new URL(seo.image).pathname.slice(1), root)), 'share image').toBe(true);
    expect(seo.data.length).toBeGreaterThan(0);
    for (const text of seo.data) expect(JSON.parse(text)['@context']).toBe('https://schema.org');

    // Every language version names itself and the others.
    expect(seo.languages[seo.lang]).toBe(origin + path);
    expect(seo.languages['x-default']).toBeTruthy();
    for (const url of Object.values(seo.languages)) {
      await page.goto(new URL(url).pathname);
      const back = await page.locator(`link[rel="alternate"][hreflang="${seo.lang}"]`).getAttribute('href');
      expect(back, `${url} links back`).toBe(origin + path);
    }
  });
}

for (const path of homes) {
  test(`${path} is at most two screens long`, async ({ page }) => {
    await page.goto(path);
    for (const [width, height, most] of [[1440, 900, 2 * 900], [390, 844, 2 * 844]]) {
      await page.setViewportSize({ width, height });
      expect(await page.evaluate(() => document.documentElement.scrollHeight), `${width}px`).toBeLessThanOrEqual(most);
    }
  });
}

test('the menu marks the page you are on', async ({ page }) => {
  await page.goto(articles[0]);
  await expect(page.locator('.masthead [aria-current="true"]')).toHaveAttribute('href', '/writing/');
  for (const path of nav) {
    await page.goto(path);
    const current = page.locator('.masthead [aria-current="page"]');
    await expect(current).toHaveCount(1);
    expect(await current.getAttribute('href')).toBe(path);
  }
});

// An article may bring its own HTML, styles and script. This is what keeps them in their place.
test('own HTML of an article stays in its place', async ({ page }) => {
  for (const path of paths) {
    await page.goto(path);
    expect(await page.locator('iframe').evaluateAll((frames) => frames.map((frame) => frame.getAttribute('sandbox')).filter((value) => value !== 'allow-scripts')), 'frames are sandboxed').toEqual([]);
  }
  await page.goto(articles[0]);
  const refused = await page.evaluate(() => new Promise((resolve) => {
    document.addEventListener('securitypolicyviolation', (event) => resolve(event.blockedURI));
    const script = document.createElement('script');
    script.src = 'https://example.com/x.js';
    script.onload = () => resolve('loaded');
    document.head.append(script);
  }));
  expect(refused, 'the page refuses code from other sites').toContain('example.com');
});

test('the language menu opens, closes and leads to another language', async ({ page }) => {
  await page.goto('/');
  const menu = page.locator('.languages');
  test.skip(await menu.count() === 0, 'two languages have a plain link');
  await menu.locator('summary').click();
  await expect(menu.locator('a').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu.locator('a').first()).toBeHidden();
  await menu.locator('summary').click();
  const target = await menu.locator('a').last().getAttribute('href');
  await menu.locator('a').last().click();
  await expect(page).toHaveURL(new RegExp(`${target}$`));
});

test('prompts copy with one press', async ({ page, browserName, context }) => {
  test.skip(withPrompts.length === 0, 'no article has a prompt');
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto(withPrompts[0]);
  const button = page.locator('.copying button').first();
  await button.click();
  const status = page.locator('.copying [role="status"]').first();
  await expect(status).toHaveText(await status.getAttribute('data-ok'));
  if (browserName === 'chromium') {
    const code = await page.locator('.prompt code').first().innerText();
    expect((await page.evaluate(() => navigator.clipboard.readText())).trim()).toBe(code.trim());
  }
});

test('the first Tab offers a way past the navigation', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'Safari leaves links out of the Tab order by default');
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.locator('.skip')).toBeFocused();
  await expect(page.locator('.skip')).toBeInViewport();
});

test('everything can be read without JavaScript', async ({ browser }) => {
  test.skip(withPrompts.length === 0, 'no article has a prompt');
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(base + withPrompts[0]);
  await expect(page.locator('.prompt pre').first()).toBeVisible();
  await expect(page.locator('.copying button').first()).toBeHidden();
  await context.close();
});
