// Serveur local, sous un sous-chemin comme sur GitHub Pages.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { RACINE } from './lib/config.js';

const DIST = new URL('dist/', RACINE);
const BASE = '/carbur/';
const PORT = Number(process.env.PORT ?? 8080);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
};

createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  if (pathname === '/') return res.writeHead(302, { Location: BASE }).end();
  const fichier = new URL(pathname.slice(BASE.length) || 'index.html', DIST);
  try {
    if (!pathname.startsWith(BASE) || !fichier.href.startsWith(DIST.href)) throw new Error('hors du site');
    const contenu = await readFile(fichier);
    res.writeHead(200, { 'Content-Type': TYPES[extname(fichier.pathname)] ?? 'text/plain' }).end(contenu);
  } catch {
    res.writeHead(404).end('Introuvable');
  }
}).listen(PORT, '127.0.0.1', () => console.log(`http://localhost:${PORT}${BASE}`));
