import { describe, expect, it } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';

const REPO_ROOT = path.resolve(__dirname, '../../..');
const rules = readFileSync(path.join(REPO_ROOT, 'client/public/_redirects'), 'utf-8')
  .split('\n')
  .filter(line => line.trim() !== '' && !line.startsWith('#'))
  .map(line => line.trim().split(/\s+/));

/**
 * Netlify takes the first rule that matches. The service worker caches
 * whatever a bundle's URL answers with a 200, so a missing bundle has to say
 * it is missing, and has to say so before the catch-all gets a chance.
 */
describe('the hosting fallback', () => {
  it('answers a missing bundle with a 404', () => {
    expect(rules[0]).toEqual(['/assets/*', '/index.html', '404']);
  });

  it('answers a missing exercise picture with a 404', () => {
    const fallback = rules.findIndex(([from]) => from === '/*');
    for (const folder of ['/exercise-images/*', '/exercise-loops/*']) {
      const at = rules.findIndex(([from]) => from === folder);
      expect(rules[at]).toEqual([folder, '/index.html', '404']);
      expect(at).toBeLessThan(fallback);
    }
  });

  it('still opens the app for every other address', () => {
    expect(rules[rules.length - 1]).toEqual(['/*', '/index.html', '200']);
  });
});
