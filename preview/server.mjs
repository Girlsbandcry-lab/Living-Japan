import http from 'node:http';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// LJ-FULL-PREVIEW-20261126: mount the distribution's shared blocks as installed files.
const preview = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(preview, '..');
const extension = root;
const source = process.env.LIVING_JAPAN_REGION_PACKS ? path.resolve(process.env.LIVING_JAPAN_REGION_PACKS) : path.join(root, 'region-packs');
const detector = path.join(root, 'detector');
const readJson = async file => JSON.parse(await readFile(file, 'utf8'));
const catalog = await readJson(path.join(source, 'catalog.json'));
const registry = { schemaVersion: 1, setupComplete: true, packages: {}, chunks: {} };
const assets = new Map();
const packageIds = new Set(catalog.packages.map(entry => entry.id));
if (packageIds.size !== catalog.packages.length || !packageIds.has('metro') || !packageIds.has('common'))
  throw Error('预览目录缺少首都圈、共通包或含有重复的地区包。');
for (const entry of catalog.packages) {
  const manifest = await readJson(path.join(source, entry.manifestUrl));
  if (manifest.version !== entry.version || manifest.id !== entry.id || manifest.contentSha256 !== entry.contentSha256)
    throw Error('地区目录和清单不一致：' + entry.id);
  if (manifest.dependencies.some(id => !packageIds.has(id)))
    throw Error('预览目录缺少地区包的依赖：' + entry.id);
  registry.packages[entry.id] = {
    enabled: entry.id !== 'common',
    installed: { version: entry.version, manifestUrl: '/region-packs/' + entry.manifestUrl, manifest }
  };
  for (const chunk of manifest.chunks) {
    const url = '/user/files/living-japan-pack-' + chunk.sha256 + '.json.gz';
    if (!/^[a-f0-9]{64}$/.test(chunk.sha256) || !Number.isSafeInteger(chunk.bytes) || chunk.bytes <= 0 ||
        (registry.chunks[chunk.sha256] && registry.chunks[chunk.sha256].bytes !== chunk.bytes))
      throw Error('地区清单中的内容块校验值或字节数不符：' + entry.id);
    registry.chunks[chunk.sha256] = { sha256: chunk.sha256, bytes: chunk.bytes, url, verified: true };
    assets.set(url, path.resolve(source, path.dirname(entry.manifestUrl), chunk.url));
  }
}

// LJ-PREVIEW-PACK-INVENTORY: the catalog and package manifests describe the mounted edition and shared blocks.
const metro = registry.packages.metro.installed.manifest;
const places = metro.nationalManifestFragment.canonicalPlaces;
const rows = places.parts.reduce((n, part) => n + part.count, 0);
if (!rows || rows !== places.counts.canonicalPlaces || places.parts.some(part => {
  const file = metro.files['data/national/' + part.path];
  return !Number.isSafeInteger(part.count) || part.count < 0 || file?.sha256 !== part.sha256 || file?.bytes !== part.bytes;
})) throw Error('首都圈地点数量或分片与正式清单不符。');
const inventory = Buffer.from(JSON.stringify({
  packages: catalog.packages.map(({id, version}) => ({id, version})),
  chunks: Object.fromEntries(Object.values(registry.chunks).map(({sha256, bytes}) => [sha256, bytes])),
  places: rows
}));

if (process.argv.includes('--check')) {
  for (const chunk of Object.values(registry.chunks)) {
    const bytes = await readFile(assets.get(chunk.url));
    if (bytes.length !== chunk.bytes || createHash('sha256').update(bytes).digest('hex') !== chunk.sha256)
      throw Error('内容块损坏：' + chunk.sha256);
  }
  const boardScript = await readFile(path.join(extension, 'src', 'boards.js'));
  const { BOARD_DEFINITIONS } = await import('data:text/javascript;base64,' + boardScript.toString('base64'));
  const boards = BOARD_DEFINITIONS.filter(board => board.id !== 'japan');
  const maps = boards.flatMap(board => board.maps);
  if (boards.length !== 19 || maps.length !== 27) throw Error('独立板块的数量不符');
  const boardPaths = boards.flatMap(board => [board.directoryPath, board.materialsPath, ...board.maps.map(map => map.path)]);
  for (const required of ['index.js', ...['desktop', 'portrait', 'mobile'].map(id => 'ui/' + id + '.html'), ...boardPaths]) {
    const file = await stat(path.join(extension, required));
    if (!file.isFile() || !file.size) throw Error('缺少扩展文件：' + required);
  }
  console.log(JSON.stringify({ version: metro.version, installedPackages: catalog.packages.length, verifiedBlocks: assets.size, places: rows, boards: boards.length, maps: maps.length, layouts: ['desktop','portrait','mobile'] }));
  process.exit(0);
}

const registryBytes = Buffer.from(JSON.stringify(registry));
const registryTag = '"' + createHash('sha256').update(registryBytes).digest('hex') + '"';
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.gz': 'application/gzip', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8' };
const entries = new Set(['/', '/index.html', '/desktop.html', '/portrait.html', '/mobile.html']);
const server = http.createServer(async (request, response) => {
  if (!['GET','HEAD'].includes(request.method)) { response.writeHead(405).end(); return; }
  try {
    const url = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    const directLayout = /^\/Living-Japan\/ui\/(desktop|portrait|mobile)\.html$/.exec(url);
    if (directLayout && request.headers['sec-fetch-dest'] === 'document') {
      response.writeHead(302, { Location: '/' + directLayout[1] + '.html', 'Cache-Control':'no-store', Vary:'Sec-Fetch-Dest' }).end();
      return;
    }
    if (url === '/preview/pack-inventory.json') {
      response.writeHead(200, { 'Content-Type':'application/json', 'Content-Length':inventory.length, 'Cache-Control':'no-cache' });
      response.end(request.method === 'HEAD' ? undefined : inventory);
      return;
    }
    if (url === '/user/files/living-japan-region-packs.json' || url === '/Living-Japan/data/region-pack-source.json') {
      const isRegistry = url.startsWith('/user/');
      const body = isRegistry ? registryBytes : Buffer.from(JSON.stringify({ schemaVersion: 1, catalogUrl: '/region-packs/catalog.json' }));
      response.writeHead(200, { 'Content-Type':'application/json', 'Content-Length':body.length, 'Cache-Control':'no-cache', ...(isRegistry ? { ETag: registryTag } : {}) });
      response.end(request.method === 'HEAD' ? undefined : body);
      return;
    }
    let file = assets.get(url);
    if (entries.has(url)) file = path.join(preview, 'index.html');
    if (url === '/preview/host.js') file = path.join(preview, 'host.js');
    // LJ-005: serve the standalone validator unchanged with local sample files.
    if (url === '/validator') file = path.join(detector, '作品文件校验.html');
    if (url.startsWith('/detector/examples/')) {
      const name = url.slice('/detector/examples/'.length);
      if (name.endsWith('.json') && path.basename(name) === name && !name.includes('\\')) file = path.join(detector, 'examples', name);
    }
    for (const [prefix, directory] of [['/Living-Japan/', extension], ['/region-packs/', source]]) {
      if (!url.startsWith(prefix)) continue;
      const candidate = path.resolve(directory, url.slice(prefix.length));
      const relative = path.relative(directory, candidate).split(path.sep);
      const runtimeFile = ['index.js','style.css','manifest.json'].includes(relative.join('/')) || ['src','ui','assets','data'].includes(relative[0]);
      if (candidate.startsWith(directory + path.sep) && (directory !== extension || runtimeFile)) file = candidate;
    }
    if (!file) { response.writeHead(404).end(); return; }
    const info = await stat(file);
    if (!info.isFile()) { response.writeHead(404).end(); return; }
    response.writeHead(200, { 'Content-Type':types[path.extname(file)] || 'application/octet-stream', 'Content-Length':info.size });
    if (request.method === 'HEAD') response.end();
    else createReadStream(file).on('error', () => response.destroy()).pipe(response);
  } catch {
    response.writeHead(404).end();
  }
});
const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 4173);
server.listen(port, host, () => console.log('Living Japan: http://' + host + ':' + server.address().port + '/'));
