const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const root = path.resolve(__dirname, '../www');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return { server, url: 'http://127.0.0.1:' + server.address().port };
}

// Åbningen dækker skærmen et par sekunder. Kun den prøve, der handler om den, får den med.
function serveApp({ opening = false } = {}) {
  return listen(http.createServer((req, res) => {
    const pathname = req.url.split('?')[0];
    const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    if (!file.startsWith(root + path.sep)) {
      res.writeHead(404).end();
      return;
    }
    if (pathname === '/opening.js' && !opening) {
      res.writeHead(200, { 'content-type': mime['.js'] }).end();
      return;
    }
    fs.readFile(file, (err, data) => {
      if (err) res.writeHead(404).end();
      else res.writeHead(200, { 'content-type': mime[path.extname(file)] || 'application/octet-stream' }).end(data);
    });
  }));
}

module.exports = { root, listen, serveApp };
