import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.resolve(process.argv[2] ?? path.join(appRoot, 'dist'));
const host = '0.0.0.0';
const port = Number(process.env.PORT ?? 4173);
const contentTypes = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
};

const server = createServer(async (request, response) => {
  let requestPath;
  try {
    requestPath = decodeURIComponent(
      new URL(request.url ?? '/', 'http://localhost').pathname,
    );
  } catch {
    response.writeHead(400).end('Invalid URL');
    return;
  }

  const filePath = path.resolve(root, `.${requestPath}`);
  if (filePath !== root && !filePath.startsWith(`${root}${path.sep}`)) {
    response.writeHead(403).end('Forbidden');
    return;
  }

  let target = filePath;
  try {
    const details = await stat(target);
    if (!details.isFile()) target = path.join(root, 'index.html');
  } catch {
    if (path.extname(target)) {
      response.writeHead(404).end('Not found');
      return;
    }
    target = path.join(root, 'index.html');
  }

  try {
    const contents = await readFile(target);
    response.writeHead(200, {
      'Cache-Control': 'no-cache',
      'Content-Type': contentTypes[path.extname(target)] ?? 'application/octet-stream',
    });
    response.end(request.method === 'HEAD' ? undefined : contents);
  } catch {
    response.writeHead(404).end('Not found');
  }
});

server.listen(port, host, () => {
  const addresses = Object.values(networkInterfaces())
    .flatMap((entries) => entries ?? [])
    .filter((entry) => !entry.internal && entry.family === 'IPv4')
    .map((entry) => entry.address);

  console.log(`Attendance Planner phone preview is running on port ${port}.`);
  for (const address of addresses) {
    console.log(`Open on the same Wi-Fi: http://${address}:${port}`);
  }
});
