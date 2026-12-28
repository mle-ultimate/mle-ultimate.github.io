// Lighthouse on every page, three runs each. Accessibility, best practices and SEO must be perfect.
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { base, paths } from './pages.js';

const score = (minScore) => ['error', { minScore, aggregationMethod: 'median-run' }];
writeFileSync('lighthouserc.json', JSON.stringify({
  ci: {
    collect: { startServerCommand: 'npx sirv ../.. --port 8080 --host 127.0.0.1', startServerReadyPattern: '8080', url: paths.map((path) => base + path), numberOfRuns: 3, settings: { chromeFlags: '--headless=new --no-sandbox' } },
    assert: {
      assertions: {
        'categories:performance': score(0.95),
        'categories:accessibility': score(1),
        'categories:best-practices': score(1),
        'categories:seo': score(1),
        'cumulative-layout-shift': ['error', { maxNumericValue: 0.05 }],
      },
    },
    upload: { target: 'filesystem', outputDir: 'lighthouse-report' },
  },
}));
process.exit(spawnSync('npx', ['lhci', 'autorun'], { stdio: 'inherit' }).status ?? 1);
