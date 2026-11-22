const sharp = require('sharp');

async function makeImages() {
  const label = Buffer.from('<svg width="3000" height="2000"><rect x="400" y="600" width="2200" height="700" fill="#ddd"/><path d="M550 750h190v60H550zM550 850h290v60H550zM550 950h400v60H550z" fill="#222"/></svg>');
  return Promise.all(['#4a6fa5', '#a55a4a'].map(async (background, index) => ({
    name: 'img-' + index + '.jpg',
    mimeType: 'image/jpeg',
    buffer: await sharp({ create: { width: 3000, height: 2000, channels: 3, background } })
      .composite([{ input: label }]).jpeg({ quality: 90 }).toBuffer(),
  })));
}

module.exports = { makeImages };
