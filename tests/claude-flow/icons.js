const sharp = require('sharp');
const fs = require('fs');
const res = require('path').join(__dirname, '..', '..', 'android', 'app', 'src', 'main', 'res');
const NAVY = '#16213a', YEL = '#ffc72c';
// Prisskilt (viewBox 0 0 100 100). Tegnet i den sikre midterzone.
const tag = (rot = -14) => `<g transform="rotate(${rot} 50 50)"><path d="M16 50 L30 33 H82 V67 H30 Z" fill="${YEL}"/><circle cx="31" cy="50" r="3.2" fill="${NAVY}"/><path d="M45 44 h6 v12 h-6 z M55 44 h14 v3.6 H55 z M55 52.4 h14 V56 H55 z" fill="${NAVY}" opacity="0"/><text x="58" y="56.5" font-family="Arial, Helvetica, sans-serif" font-weight="900" font-size="17" text-anchor="middle" fill="${NAVY}">kr</text></g>`;
const fg = (n) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${n}" height="${n}" viewBox="0 0 100 100">${tag()}</svg>`);
const full = (n, round) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${n}" height="${n}" viewBox="0 0 100 100"><${round ? 'circle cx="50" cy="50" r="50"' : 'rect width="100" height="100" rx="22"'} fill="${NAVY}"/><g transform="translate(50 50) scale(1.25) translate(-50 -50)">${tag()}</g></svg>`);
const dens = { mdpi: [48, 108], hdpi: [72, 162], xhdpi: [96, 216], xxhdpi: [144, 324], xxxhdpi: [192, 432] };
(async () => {
  for (const [d, [legacy, adaptive]] of Object.entries(dens)) {
    const dir = `${res}/mipmap-${d}`;
    await sharp(fg(adaptive)).png().toFile(`${dir}/ic_launcher_foreground.png`);
    await sharp(full(legacy, false)).png().toFile(`${dir}/ic_launcher.png`);
    await sharp(full(legacy, true)).png().toFile(`${dir}/ic_launcher_round.png`);
  }
  fs.writeFileSync(`${res}/values/ic_launcher_background.xml`, `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${NAVY}</color>\n</resources>\n`);
  // Startskærm: ensfarvet med prisskilt i midten, samme størrelser som de eksisterende filer
  const files = fs.readdirSync(res).filter((x) => /^drawable(-(land|port)-\w+)?$/.test(x)).map((x) => `${res}/${x}/splash.png`).filter(fs.existsSync);
  for (const f of files) {
    const m = await sharp(f).metadata();
    const s = Math.round(Math.min(m.width, m.height) * 0.42);
    const icon = await sharp(fg(s)).png().toBuffer();
    await sharp({ create: { width: m.width, height: m.height, channels: 3, background: NAVY } }).composite([{ input: icon, gravity: 'center' }]).png().toFile(f + '.tmp');
    fs.renameSync(f + '.tmp', f);
  }
  console.log('ikoner og startskærme lavet:', files.length);
})();
