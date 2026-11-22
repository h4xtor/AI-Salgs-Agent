const sharp = require('sharp');
const fs = require('fs');
const path = require('path');
// Billederne laegges i ./img ved siden af scriptet (kan overstyres med SR_TEST_DIR) - samme sted som e2e.js laeser dem fra.
const dir = process.env.SR_TEST_DIR || path.join(__dirname, 'img');
(async () => {
  fs.mkdirSync(dir, { recursive: true });
  for (const [n, c] of [['a', '#4a6fa5'], ['b', '#a55a4a']]) {
    await sharp({ create: { width: 3000, height: 2000, channels: 3, background: c } })
      .composite([{ input: Buffer.from('<svg width="3000" height="2000"><rect x="400" y="600" width="2200" height="700" fill="#ddd"/><text x="500" y="1000" font-size="160" fill="#222">AT-FS750/48</text></svg>'), top: 0, left: 0 }])
      .jpeg({ quality: 90 }).toFile(path.join(dir, `img-${n}.jpg`));
  }
  console.log('billeder lavet i', dir);
})();
