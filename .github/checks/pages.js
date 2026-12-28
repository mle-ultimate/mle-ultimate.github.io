// Every page in the sitemap. A new page is covered as soon as it is listed, so nothing in here names an article.
// Checks for one article only are in articles/<its name>.spec.js.
import { readFileSync } from 'node:fs';

const sitemap = readFileSync(new URL('../../sitemap.xml', import.meta.url), 'utf8');
export const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
export const origin = new URL(urls[0]).origin;
export const paths = urls.map((url) => new URL(url).pathname);
export const homes = paths.filter((path) => /^\/([a-z]{2,3}(-\w+)?\/)?$/.test(path) && (path === '/' || paths.includes(`${path}writing/`)));
export const base = 'http://127.0.0.1:8080';

const html = (path) => readFileSync(new URL(`../../${path.slice(1)}index.html`, import.meta.url), 'utf8');
export const articles = paths.filter((path) => path.includes('/articles/'));
export const withPrompts = articles.filter((path) => html(path).includes('class="copying"'));
// The pages in the menu, in every language.
export const nav = homes.flatMap((path) => [...html(path).match(/<header class="masthead">[^]*?<\/header>/)[0].matchAll(/href="([^"]+)"/g)].map((match) => match[1]).filter((link) => !homes.includes(link)));
