const sharp = require('/opt/npm-tools/node_modules/sharp');
(async () => {
  for (const [n, c] of [['a', '#4a6fa5'], ['b', '#a55a4a']]) {
    await sharp({ create: { width: 3000, height: 2000, channels: 3, background: c } })
      .composite([{ input: Buffer.from('<svg width="3000" height="2000"><rect x="400" y="600" width="2200" height="700" fill="#ddd"/><text x="500" y="1000" font-size="160" fill="#222">AT-FS750/48</text></svg>'), top: 0, left: 0 }])
      .jpeg({ quality: 90 }).toFile(`/home/claude/sr-test/img-${n}.jpg`);
  }
  console.log('billeder lavet');
})();
