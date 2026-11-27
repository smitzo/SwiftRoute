import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../dist/', import.meta.url);
const files = await readdir(new URL('assets/', root));
const revision = createHash('sha256')
  .update(await readFile(new URL('index.html', root)))
  .digest('hex')
  .slice(0, 16);
const assets = files.map((file) => '/assets/' + file);
const pages = [
  '/',
  '/operations',
  '/customer',
  '/designs',
  ...['ledger', 'signal', 'night', 'field', 'board'].map((id) => '/designs/' + id),
];
const source = `
const CACHE = 'swiftroute-shell-${revision}';
const ASSETS = ${JSON.stringify(assets)};
const PAGES = ${JSON.stringify(pages)};
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll([...ASSETS, ...PAGES]))));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('swiftroute-shell-') && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim())));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (ASSETS.includes(url.pathname)) {
    event.respondWith(caches.match(url.pathname).then(cached => cached || fetch(event.request)));
  } else if (event.request.mode === 'navigate' && PAGES.includes(url.pathname)) {
    event.respondWith(fetch(event.request).catch(() => caches.match(url.pathname)));
  }
});
`;
await writeFile(new URL('sw.js', root), source.trim() + '\n');
console.log('Generated offline shell for ' + revision);
