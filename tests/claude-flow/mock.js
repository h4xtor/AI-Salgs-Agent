// Falsk AI-server til test: efterligner Anthropic /v1/messages og OpenAI /chat/completions
const http = require('http');
const fs = require('fs');
const path = require('path');
const log = [];
let mode = { fail: null, pause: false };

const IDENT = { vare: 'Allied Telesis AT-FS750/48 switch', maerke: 'Allied Telesis', model: 'AT-FS750/48', kategori: 'Netværksswitch', stand_gaet: 'ny', data: ['48 x 10/100', '2 x SFP combo'], soegeord: ['AT-FS750/48 sold', 'AT-FS750/48 DBA'], sikkerhed: 0.95, usikkerhed: '' };
const RESEARCH = { comps: [
  { kilde: 'eBay', titel: 'AT-FS750/48 new', pris: 100, valuta: 'USD', url: 'https://www.ebay.com/itm/1', type: 'solgt', stand: 'ny' },
  { kilde: 'eBay', titel: 'AT-FS750/48 sealed', pris: 110, valuta: 'USD', url: 'https://www.ebay.com/itm/2', type: 'solgt', stand: 'ny' },
  { kilde: 'eBay', titel: 'AT-FS750/48 NIB', pris: 120, valuta: 'USD', url: 'https://www.ebay.com/itm/3', type: 'solgt', stand: 'ny' },
  { kilde: 'DBA', titel: 'Allied Telesis switch 48 port', pris: 900, valuta: 'DKK', url: 'https://www.dba.dk/x', type: 'udbudt', stand: 'ny' },
  { kilde: 'eBay', titel: 'AT-FS750/48 used', pris: 40, valuta: 'USD', url: 'https://www.ebay.com/itm/4', type: 'solgt', stand: 'brugt' },
  { kilde: 'Tradera', titel: 'bad', pris: 'abc', valuta: 'SEK', url: '', type: 'solgt', stand: 'brugt' },
], nypris: { pris: 1500, valuta: 'DKK', kilde: 'Proshop', url: 'https://x' }, note: 'Få solgte nye.' };
const LISTINGS = {
  ebay: { titel: 'Allied Telesis AT-FS750/48 48-Port Fast Ethernet WebSmart Switch, 2x SFP, New', beskrivelse: 'New, unused.\n- 48 x 10/100\nBuyer pays shipping.' },
  dba: { titel: 'Allied Telesis 48-ports switch (WebSmart)', beskrivelse: 'Helt ny og ubrugt.\nKøber betaler fragt. Æøå' },
  gul: { titel: 'Allied Telesis switch 48 port ny', beskrivelse: 'Ny switch.' },
  tradera: { titel: 'Allied Telesis AT-FS750/48 switch ny', beskrivelse: 'Ny och oanvänd.' },
};
const fence = (o, pre) => (pre || 'Her er resultatet:\n') + '```json\n' + JSON.stringify(o) + '\n```';

function pickReply(system, userText, hasImages, hasTools) {
  if (hasTools || /prisanalytiker/.test(system)) return fence(RESEARCH, 'Jeg søgte og fandt {nogle} priser. ');
  if (/salgsannoncer/.test(system)) return fence(LISTINGS);
  if (hasImages || /brugtvarehandler/.test(system)) return fence(mode.missing ? { ...IDENT, missing: ['Hvilken størrelse har den?'] } : IDENT);
  return 'ok';
}

const api = http.createServer((req, res) => {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST,OPTIONS' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  if (req.url === '/__mode') { let b=''; req.on('data',d=>b+=d); req.on('end',()=>{ mode = JSON.parse(b||'{}'); res.writeHead(200,cors); res.end('{}'); }); return; }
  if (req.url === '/__log') { res.writeHead(200, { ...cors, 'content-type': 'application/json' }); return res.end(JSON.stringify(log)); }
  let body = '';
  req.on('data', (d) => (body += d));
  req.on('end', () => {
    const j = JSON.parse(body || '{}');
    const entry = { url: req.url, headers: { key: req.headers['x-api-key'], auth: req.headers['authorization'], ver: req.headers['anthropic-version'], dangerous: req.headers['anthropic-dangerous-direct-browser-access'] }, model: j.model };
    const sendJson = (code, o) => { res.writeHead(code, { ...cors, 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (mode.fail === '401') { entry.result = 401; log.push(entry); return sendJson(401, { error: { message: 'invalid x-api-key' } }); }
    if (req.url === '/v1/messages') {
      const system = j.system || '';
      const content = j.messages[0].content;
      const images = content.filter((b) => b.type === 'image');
      const userText = content.filter((b) => b.type === 'text').map((b) => b.text).join('');
      entry.userText = userText.slice(0, 4000); entry.images = images.length; entry.imgOk = images.every((b) => b.source.media_type === 'image/jpeg' && b.source.data.length > 1000); entry.tools = (j.tools || []).map((t) => t.type); entry.msgs = j.messages.length;
      const isListings = /salgsannoncer/.test(system);
      if (mode.fail === 'listings' && isListings) { entry.result = 500; log.push(entry); return sendJson(500, { error: { message: 'boom' } }); }
      if (mode.fail === 'research' && j.tools) { entry.result = 500; log.push(entry); return sendJson(500, { error: { message: 'boom' } }); }
      // pause_turn: første research-kald afbrydes, andet afslutter
      if (mode.pause && j.tools && j.messages.length === 1) { entry.result = 'pause'; log.push(entry); return sendJson(200, { stop_reason: 'pause_turn', content: [{ type: 'server_tool_use', id: 's1', name: 'web_search', input: { query: 'x' } }, { type: 'text', text: 'Søger…' }] }); }
      entry.result = 200; log.push(entry);
      const text = pickReply(system, userText, images.length > 0, !!j.tools);
      const content2 = j.tools ? [{ type: 'server_tool_use', id: 's', name: 'web_search', input: {} }, { type: 'web_search_tool_result', tool_use_id: 's', content: [] }, { type: 'text', text }] : [{ type: 'text', text }];
      return sendJson(200, { stop_reason: 'end_turn', content: content2 });
    }
    if (req.url === '/v1/chat/completions') {
      const sys = j.messages[0].content; const user = j.messages[1].content;
      const hasImg = user.some((p) => p.type === 'image_url');
      entry.images = user.filter((p) => p.type === 'image_url').length; entry.result = 200; log.push(entry);
      const text = pickReply(sys, '', hasImg, false);
      return sendJson(200, { choices: [{ message: { content: text } }] });
    }
    sendJson(404, { error: 'nope' });
  });
});
api.listen(8787, () => console.log('mock api :8787'));

const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
http.createServer((req, res) => {
  const p = path.join('/home/claude/salgsrobot/www', req.url === '/' ? 'index.html' : req.url.split('?')[0]);
  fs.readFile(p, (e, d) => { if (e) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'content-type': mime[path.extname(p)] || 'application/octet-stream' }); res.end(d); });
}).listen(8788, () => console.log('static :8788'));
