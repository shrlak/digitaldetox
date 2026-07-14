// One-off, dependency-free PNG icon generator (no imagemagick/sharp available
// in this environment). Draws a simple brass keyhole glyph on a dark square
// by rasterizing basic shapes pixel-by-pixel, then hand-encodes a PNG using
// only Node's built-in zlib for the IDAT deflate stream.
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

const BG = [0x15, 0x13, 0x12]; // --bg
const BRASS = [0xd9, 0x9a, 0x4e]; // --brass

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }
  const idatData = deflateSync(raw);

  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', idatData),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function drawKeyholeIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const cx = size / 2;
  const cy1 = size * 0.4;
  const r1 = size * 0.16;
  const triTop = cy1 + r1 * 0.35;
  const triBottom = size * 0.82;
  const halfBaseW = r1 * 0.95;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - cx;
      const dy = y - cy1;
      const inCircle = dx * dx + dy * dy <= r1 * r1;
      let inTriangle = false;
      if (y >= triTop && y <= triBottom) {
        const t = (y - triTop) / (triBottom - triTop);
        const halfWidthAtY = halfBaseW * (1 - t);
        inTriangle = Math.abs(dx) <= halfWidthAtY;
      }
      const ink = inCircle || inTriangle;
      const [r, g, b] = ink ? BRASS : BG;
      const idx = (y * size + x) * 4;
      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = 255;
    }
  }
  return rgba;
}

mkdirSync(new URL('../public/icons', import.meta.url), { recursive: true });

for (const size of [192, 512]) {
  const rgba = drawKeyholeIcon(size);
  const png = encodePng(size, size, rgba);
  const outPath = new URL(`../public/icons/icon-${size}.png`, import.meta.url);
  writeFileSync(outPath, png);
  console.log(`wrote icon-${size}.png (${png.length} bytes)`);
}
