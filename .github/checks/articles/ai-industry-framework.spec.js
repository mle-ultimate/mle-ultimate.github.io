// The map: zoom, keyboard, what the details say, and the names without JavaScript.
import { expect, test } from '@playwright/test';
import { base } from '../pages.js';

const MAP = '/articles/ai-industry-framework/';
const data = (page) => page.locator('.atlas').evaluate((e) => JSON.parse(e.dataset.map));
const press = (page, id, what = '.name') => page.locator(`.node[data-id="${id}"] ${what}`).evaluate((e) => e.click());
/** Open the area of a question, then the question. */
async function ask(page, { id, stage }) {
  if (await page.locator(`.node[data-id="${stage}"] .count`).getAttribute('aria-expanded') !== 'true') await press(page, stage, '.count');
  await press(page, id);
}

for (const [width, height] of [[390, 844], [900, 900], [1440, 900]]) {
  test(`the map is a map to zoom in at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto(MAP);
    const box = await page.locator('.view').boundingBox();
    const inside = async (name) => {
      const node = await page.locator(name).first().boundingBox();
      return node.x >= box.x - 1 && node.x + node.width <= box.x + box.width + 1 && node.y >= box.y - 1 && node.y + node.height <= box.y + box.height + 1;
    };
    expect(await inside('.node.d0'), 'the centre is in view').toBe(true);
    expect(await page.locator('.node.d1').count()).toBe(7);
    expect(await page.locator('.thread').count(), 'a line to every stage').toBeGreaterThanOrEqual(7);
    const level = async () => parseInt(await page.locator('.zooms output').innerText(), 10);
    const first = await level();
    await page.locator('[data-do="in"]').click();
    expect(await level()).toBeGreaterThan(first);
    await page.locator('[data-do="out"]').click();
    await page.locator('[data-do="out"]').click();
    expect(await level()).toBeLessThan(first);
  });
}

test('the map works with the keyboard, and can show only what is unsolved', async ({ page }) => {
  await page.goto(MAP);
  const { questions } = await data(page), only = page.locator('[data-do="only"]');
  await only.focus();
  await page.keyboard.press('Enter');
  await expect(only).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.node.d2')).toHaveCount(questions.filter((q) => q.status === 'unsolved').length);
  await page.locator('[data-do="expand"]').click();
  await expect(only).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.node.d2')).toHaveCount(questions.length);
});

test('without JavaScript the map is a list of areas and questions', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(base + MAP);
  await expect(page.locator('.index h4:visible')).toHaveCount(7);
  await expect(page.locator('.index li li:visible')).toHaveCount(47);
  await expect(page.locator('.index a')).toHaveCount(0);
  await context.close();
});

test('the page scrolls on when the map is at its end', async ({ page, isMobile }) => {
  test.skip(isMobile, 'no wheel');
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto(MAP);
  // The map draws itself once more, from the top, when the fonts are there.
  await page.evaluate(async () => { await document.fonts.ready; await new Promise(requestAnimationFrame); });
  const view = page.locator('.view');
  await view.evaluate((e) => { e.scrollIntoView({ block: 'center', behavior: 'instant' }); e.scrollTop = e.scrollHeight; });
  const box = await view.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const before = await page.evaluate(() => scrollY);
  await page.mouse.wheel(0, 200);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before + 50);
});

test('full screen keeps the keyboard inside, and Escape leaves it', async ({ page }) => {
  await page.goto(MAP);
  const full = page.locator('[data-do="full"]');
  await full.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.board.full')).toBeVisible();
  for (const key of ['Tab', 'Tab', 'Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab']) {
    await page.keyboard.press(key);
    expect(await page.evaluate(() => !!document.activeElement.closest('.board'))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(page.locator('.board.full')).toHaveCount(0);
  await expect(full).toBeFocused();
});

test('search goes from hit to hit, and a followed question leads back', async ({ page }) => {
  await page.goto(MAP);
  const count = page.locator('.found'), start = await page.locator('.node.d2').count();
  await page.locator('.finder input').fill('memory');
  await expect(count).toHaveText(/^1 \/ \d+$/);
  await page.keyboard.press('Enter');
  await expect(count).toHaveText(/^2 \/ \d+$/);
  await page.locator('.finder input').fill('');
  await expect(page.locator('.node.d2')).toHaveCount(start);

  await page.locator('.told [data-go]').first().evaluate((e) => e.click());
  const name = await page.locator('.told .title').innerText();
  await page.locator('.told [data-go]').last().evaluate((e) => e.click());
  await expect(page.locator('.told .title')).not.toHaveText(name);
  await page.locator('.told [data-back]').evaluate((e) => e.click());
  await expect(page.locator('.told .title')).toHaveText(name);
});

test('every question says where the money comes from, with a source, or that there is no public number', async ({ page }) => {
  await page.goto(MAP);
  const { questions, solutions, words } = await data(page);
  await page.locator('[data-do="expand"]').click();
  for (const { id, money } of questions) {
    const texts = words.questions[id].money;
    expect(texts.length, id).toBe(money.length);
    expect(money.length >= 1 && money.length <= 2, `${id}: one line, at most two`).toBe(true);
    for (const [i, fact] of money.entries()) {
      if (fact.kind === 'none') expect(texts[i], id).toMatch(/^I found no .*(figure|total)/);
      else {
        expect(fact.source, id).toMatch(/^https:\/\//);
        expect(texts[i], id).toMatch(/[$£€]\d/);
      }
      expect([null, 'estimate', 'committed', 'guarantee', 'proposal'], id).toContain(fact.flag);
    }
    await press(page, id);
    const lines = page.locator('.told .money'), named = money.filter((fact) => fact.solution);
    await expect(lines).toHaveCount(money.length);
    await expect(lines.locator('a')).toHaveCount(money.filter((fact) => fact.kind !== 'none').length);
    await expect(lines.locator('.pays')).toHaveText(named.map((fact) => `Pays for: ${words.solutions[fact.solution].name}`));
    // Only a solution that is in the list above can be named.
    for (const { solution } of named) expect([...solutions.find((s) => s.id === solution).for.map((use) => use.question), ...solutions.find((s) => s.id === solution).also], id).toContain(id);
  }
});

test('the details go from status to solutions, their relation, money and other problems', async ({ page }) => {
  await page.goto(MAP);
  await ask(page, { id: 'memory-and-context', stage: 'S' });
  const caps = await page.locator('.told .cap').allInnerTexts();
  expect(caps.filter((cap) => !/^Smaller|^Evidence against/.test(cap))).toEqual(['Solutions', 'How they relate', 'Money', 'What affects it', 'What it affects']);
  await expect(page.locator('.told .cap:text-is("How they relate") + p')).toHaveText('Vector search and agents that search for themselves compete. Compaction and notes in files work together.');
  await expect(page.locator('.told > p').nth(3)).toContainText('Partly solved');

  // The leaf for money opens the money alone, with its label.
  const question = 'power-data-centers-and-local-consent';
  await ask(page, { id: question, stage: 'I' });
  await expect(page.locator('.told .money .flag')).toHaveText('Guarantee');
  await expect(page.locator(`.node[data-id="${question}/+"]`)).toBeVisible();
  await press(page, `${question}/money`);
  await expect(page.locator('.told .title')).toHaveText('Money');
  await expect(page.locator('.told .money a').first()).toHaveAttribute('href', /^https:/);
});

test('relations between solutions name solutions of the question, and rivals stand together', async ({ page }) => {
  await page.goto(MAP);
  const { questions, solutions, words } = await data(page);
  await page.locator('[data-do="expand"]').click();
  for (const { id, mix } of questions) {
    const text = words.questions[id].mix;
    expect(!!mix, id).toBe(!!text);
    if (!mix) continue;
    expect(text.split(' ').length, text).toBeLessThan(25);
    const own = solutions.filter((s) => s.for.some((use) => use.question === id)).map((s) => s.id);
    for (const group of Object.values(mix).flat()) {
      expect(group.length, id).toBeGreaterThan(1);
      expect(own, id).toEqual(expect.arrayContaining(group));
    }
    if (!mix.compete) continue;
    await press(page, id);
    await press(page, `${id}/+`, '.count');
    const drawn = await page.locator(`.node.d4[data-id^="${id}/+"]`).evaluateAll((all) => all.map((e) => e.dataset.id.split('/+')[1]));
    expect([...drawn].sort(), id).toEqual([...own].sort());
    for (const group of mix.compete) {
      const at = group.map((one) => drawn.indexOf(one)).sort((a, b) => a - b);
      expect(at.at(-1) - at[0], `${id}: ${group}`).toBe(group.length - 1);
    }
  }
});

test('a money line leads to the solution it pays for, and the solution shows the same line', async ({ page }) => {
  await page.goto(MAP);
  await ask(page, { id: 'long-tasks-without-mistakes', stage: 'S' });
  const line = page.locator('.told .money');
  const text = (await line.innerText()).split(' Source')[0];
  await line.locator('.pays button').evaluate((e) => e.click());
  await expect(page.locator('.told .title')).toHaveText('Resuming from a checkpoint');
  await expect(page.locator('.told .money')).toContainText(text);
  await expect(page.locator('.told .pays')).toHaveCount(0);
});

test('the first view has the third area open, as wide as the window of the map', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(MAP);
  await expect(page.locator('.node.d1 b').nth(2)).toHaveText('3 · Reliability and verification');
  await expect(page.locator('.node.d2')).toHaveCount(9);
  expect(await page.locator('.view').evaluate((e) => e.scrollWidth - e.clientWidth), 'nothing beside the window').toBeLessThanOrEqual(1);
  await expect(page.locator('.told')).toContainText('The status labels are my own judgment.');
});

test('the zoom buttons cover no card on a phone when the details are open', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(MAP);
  await page.locator('.node.d1 .name').first().evaluate((e) => e.click());
  await expect(page.locator('.lid')).toHaveAttribute('aria-expanded', 'true');
  const [view, zooms, panel] = await Promise.all(['.view', '.zooms', '.board > .panel'].map((name) => page.locator(name).boundingBox()));
  expect(view.y + view.height).toBeLessThanOrEqual(zooms.y + 1);
  expect(zooms.y + zooms.height).toBeLessThanOrEqual(panel.y + 1);
  expect(view.height, 'enough of the map is left').toBeGreaterThan(200);
});

test('the map stands after "The framework" and before "What each layer can tell you", wider than the text', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(MAP);
  const order = await page.locator('.body > h2, .body > [data-piece="map"]').evaluateAll((all) => all.map((e) => e.dataset.piece ?? e.textContent));
  expect(order).toEqual(['The framework', 'map', 'What each layer can tell you', expect.stringMatching(/^What it can.t do$/)]);
  await expect(page.locator('.jump a')).toHaveCount(order.length - 1);

  // The text is body text, and the headings have room above them.
  const text = await page.locator('.body > h2').first().evaluate((h2) => ({
    colour: getComputedStyle(h2.nextElementSibling).color, body: getComputedStyle(document.body).color, above: parseFloat(getComputedStyle(h2).marginTop),
  }));
  expect(text.colour).toBe(text.body);
  expect(text.above).toBeGreaterThan(30);

  const [map, column] = await Promise.all(['.board', '.body'].map((name) => page.locator(name).boundingBox()));
  expect(map.width).toBeGreaterThan(column.width * 1.5);
  expect(Math.abs(map.x + map.width / 2 - column.x - column.width / 2), 'both have the same middle').toBeLessThanOrEqual(1);
});

test('the map fits every window without sideways scrolling', async ({ page }) => {
  await page.goto(MAP);
  for (const width of [320, 390, 760, 1000, 1280, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const { over, room, board } = await page.evaluate(() => ({
      over: document.documentElement.scrollWidth - document.documentElement.clientWidth, room: document.documentElement.clientWidth, board: document.querySelector('.board').getBoundingClientRect(),
    }));
    expect(over, `${width}px`).toBeLessThanOrEqual(0);
    expect(Math.abs(board.left - (room - board.right)), `in the middle at ${width}px`).toBeLessThanOrEqual(1);
    if (width < 900) expect(board.width, `full width at ${width}px`).toBeCloseTo(room, 0);
    else expect(board.width).toBeLessThanOrEqual(1240);
  }
});

test('the headings make an outline', async ({ page }) => {
  await page.goto(MAP);
  const levels = await page.locator('h1, h2, h3, h4, h5, h6').evaluateAll((all) => all.map((h) => +h.tagName[1]));
  expect(levels.filter((level, i) => i && level > levels[i - 1] + 1)).toEqual([]);
});

test('the map works in a sandboxed frame', async ({ page }) => {
  // A frame without an origin of its own: the server has to allow it to load the scripts.
  await page.route('**/*', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), 'access-control-allow-origin': '*' } });
  });
  await page.goto('/404.html');
  await page.evaluate((address) => {
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.style.cssText = 'position: fixed; inset: 0; width: 100%; height: 100%';
    frame.src = address;
    document.body.append(frame);
  }, MAP);
  const frame = page.frameLocator('iframe');
  await expect(frame.locator('.node.d1')).toHaveCount(7);
  await frame.locator('.node.d1 .name').first().evaluate((e) => e.click());
  await expect(frame.locator('.told .title')).toHaveText('Infrastructure');
  await frame.locator('[data-do="only"]').evaluate((e) => e.click());
  await expect(frame.locator('.node.d2')).toHaveCount(15);
});
