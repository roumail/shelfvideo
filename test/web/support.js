import { test as base, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';

export { expect };

// Prepared by the image in CI (ci.yml, job "image"), then handed to these tests.
const FIXTURES = new URL('fixtures/', import.meta.url);
export const clip = () => readFile(new URL('Test Clip.shelfvideo', FIXTURES));

export const test = base.extend({
  // A wide-gamut (P3) screen, like the family's Mac and iPad: Shaka changes its
  // track choices on such screens. Any page error or CSP violation fails the test.
  page: async ({ page }, use) => {
    await page.addInitScript(() => {
      const original = window.matchMedia.bind(window);
      window.matchMedia = (q) => (/color-gamut:\s*p3|dynamic-range:\s*high/.test(q)
        ? { matches: true, media: q, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent() { return false; } }
        : original(q));
    });
    const problems = [];
    page.on('pageerror', (e) => problems.push(e.message));
    page.on('console', (m) => { if (/Content.Security.Policy/i.test(m.text())) problems.push(m.text()); });
    await page.goto('/test/web/page.html');
    await use(page);
    expect(problems).toEqual([]);
  },
});

// Makes bytes reachable in the page as a File named `name`: `await fileAt(name)`.
export async function offer(page, name, bytes) {
  await page.route(`**/files/${encodeURIComponent(name)}`, (route) => route.fulfill({ body: bytes }));
  await page.evaluate(() => {
    window.fileAt ??= async (n) => new File([await (await fetch(`/files/${encodeURIComponent(n)}`)).blob()], n);
  });
}

// A plain ustar archive of these entries, as `shelfvideo pack` writes one.
export function tar(entries) {
  const blocks = [];
  for (const [name, text] of entries) {
    const data = Buffer.from(text);
    const h = Buffer.alloc(512);
    h.write(name, 0);
    h.write('0000644\0', 100);
    h.write('0000000\0', 108);
    h.write('0000000\0', 116);
    h.write(`${data.length.toString(8).padStart(11, '0')}\0`, 124);
    h.write('00000000000\0', 136);
    h.write('0', 156);
    h.write('ustar\x0000', 257);
    blocks.push(withChecksum(h), data, Buffer.alloc((512 - (data.length % 512)) % 512));
  }
  blocks.push(Buffer.alloc(1024));
  return Buffer.concat(blocks);
}

function withChecksum(h) {
  h.fill(' ', 148, 156);
  const sum = h.reduce((a, b) => a + b, 0);
  h.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148);
  return h;
}

// The same file as the tools made it before the rename: its header is kidsvideo.json.
export function beforeTheRename(bytes) {
  const copy = Buffer.from(bytes);
  const h = copy.subarray(0, 512);
  h.fill(0, 0, 100);
  h.write('kidsvideo.json', 0);
  withChecksum(h);
  return copy;
}

// "Playing" = not paused AND media time actually advances.
export async function expectPlaying(page) {
  const time = () => page.evaluate(() => document.getElementById('video').currentTime);
  await expect.poll(() => page.evaluate(() => document.getElementById('video').paused)).toBe(false);
  const t0 = await time();
  await expect.poll(time).toBeGreaterThan(t0);
}

// In the page, `counting(source)` is that source with its reads logged in
// `window.reads`, as [start, end].
export async function countReads(page) {
  await page.evaluate(() => {
    window.reads = [];
    window.counting = (s) => ({ ...s, read: (start, end) => { window.reads.push([start, end]); return s.read(start, end); } });
  });
}
