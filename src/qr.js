/* The QR writer of Syok Open World (the same owner's own code), wrapped for a plain page. MIT licence. */
(function (root) {
'use strict';
// A small QR code writer (ISO/IEC 18004): byte mode, error correction level M, versions 1 to 10 (up to 213 bytes). Enough for a link to
// this page. Pure: no DOM, no network, no dependency. qrMatrix(text) -> array of rows of true (dark) / false, without the quiet border.
// [error bytes per block, blocks, data bytes per block, longer blocks, their data bytes] for versions 1..10 at level M
const BLOCKS = [[10, 1, 16], [16, 1, 28], [26, 1, 44], [18, 2, 32], [24, 2, 43], [16, 4, 27], [18, 4, 31], [22, 2, 38, 2, 39], [22, 3, 36, 2, 37], [26, 4, 43, 1, 44]];
const ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
const gmul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
function errorBytes(data, n) {
  let gen = [1];
  for (let i = 0; i < n; i++) { const next = new Array(gen.length + 1).fill(0); gen.forEach((c, j) => { next[j] ^= c; next[j + 1] ^= gmul(c, EXP[i]); }); gen = next; }
  const rem = new Array(n).fill(0);
  for (const d of data) { const f = d ^ rem.shift(); rem.push(0); for (let j = 0; j < n; j++) rem[j] ^= gmul(gen[j + 1], f); }
  return rem;
}

const capacity = (v) => { const [, a, da, b = 0, db = 0] = BLOCKS[v - 1]; return a * da + b * db; };
function codewords(bytes, version) {
  const bits = [];
  const put = (value, n) => { for (let i = n - 1; i >= 0; i--) bits.push((value >> i) & 1); };
  put(4, 4); put(bytes.length, version < 10 ? 8 : 16);
  for (const b of bytes) put(b, 8);
  const room = capacity(version) * 8;
  put(0, Math.min(4, room - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  for (let pad = 0; data.length < capacity(version); pad++) data.push(pad % 2 ? 0x11 : 0xec);
  const [ec, a, da, b = 0, db = 0] = BLOCKS[version - 1];
  const blocks = [], checks = [];
  let at = 0;
  for (let i = 0; i < a + b; i++) { const len = i < a ? da : db, d = data.slice(at, at + len); at += len; blocks.push(d); checks.push(errorBytes(d, ec)); }
  const out = [];
  for (let i = 0; i < Math.max(da, db); i++) for (const d of blocks) if (i < d.length) out.push(d[i]);
  for (let i = 0; i < ec; i++) for (const c of checks) out.push(c[i]);
  return out;
}

const bch = (value, gen, genBits, shift) => { let r = value << shift; for (let i = 31 - Math.clz32(r); i >= genBits - 1; i = 31 - Math.clz32(r)) r ^= gen << (i - (genBits - 1)); return (value << shift) | r; };
const MASKS = [(r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0, (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0, (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0];

function penalty(m) {
  const n = m.length;
  let score = 0, dark = 0;
  const finder = [true, false, true, true, true, false, true, false, false, false, false];
  for (const rows of [m, m[0].map((_, c) => m.map((row) => row[c]))]) for (const line of rows) {
    let run = 1;
    for (let i = 1; i <= n; i++) { if (i < n && line[i] === line[i - 1]) run++; else { if (run >= 5) score += run - 2; run = 1; } }
    for (let i = 0; i + 11 <= n; i++) if (finder.every((v, k) => line[i + k] === v) || finder.every((v, k) => line[i + 10 - k] === v)) score += 40;
  }
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { if (m[r][c]) dark++; if (r && c && m[r][c] === m[r - 1][c] && m[r][c] === m[r][c - 1] && m[r][c] === m[r - 1][c - 1]) score += 3; }
  return score + Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10;
}

function qrMatrix(text) {
  const bytes = [...new TextEncoder().encode(String(text))];
  let version = 1;
  while (version <= 10 && 4 + (version < 10 ? 8 : 16) + bytes.length * 8 > capacity(version) * 8) version++;
  if (version > 10) throw new Error('That is too long for this QR code.');
  const n = 17 + version * 4;
  const m = Array.from({ length: n }, () => new Array(n).fill(false)), fixed = Array.from({ length: n }, () => new Array(n).fill(false));
  const set = (r, c, v) => { m[r][c] = !!v; fixed[r][c] = true; };
  for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]]) for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
    if (r0 + r < 0 || r0 + r >= n || c0 + c < 0 || c0 + c >= n) continue;
    const ring = Math.max(Math.abs(r - 3), Math.abs(c - 3));
    set(r0 + r, c0 + c, ring !== 2 && ring !== 4);
  }
  for (let i = 8; i < n - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  const at = ALIGN[version - 1], last = at[at.length - 1];
  for (const r of at) for (const c of at) {
    if ((r === 6 && c === 6) || (r === 6 && c === last) || (r === last && c === 6)) continue;
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(r + y, c + x, Math.max(Math.abs(x), Math.abs(y)) !== 1);
  }
  // the two copies of the format bits (level M = 00, and the mask)
  const format = (mask) => {
    const f = bch(mask, 0x537, 11, 10) ^ 0x5412, bit = (i) => (f >> i) & 1;
    for (let i = 0; i < 15; i++) {
      if (i < 6) set(i, 8, bit(i)); else if (i < 8) set(i + 1, 8, bit(i)); else set(n - 15 + i, 8, bit(i));
      if (i < 8) set(8, n - 1 - i, bit(i)); else if (i === 8) set(8, 7, bit(i)); else set(8, 14 - i, bit(i));
    }
    set(n - 8, 8, true);
  };
  format(0);
  if (version >= 7) {
    const v = bch(version, 0x1f25, 13, 12);
    for (let i = 0; i < 18; i++) { const bit = (v >> i) & 1, a = Math.floor(i / 3), b = n - 11 + (i % 3); set(a, b, bit); set(b, a, bit); }
  }
  const data = codewords(bytes, version);
  let i = 0;
  for (let col = n - 1, up = true; col > 0; col -= 2, up = !up) {
    if (col === 6) col--;
    for (let k = 0; k < n; k++) {
      const r = up ? n - 1 - k : k;
      for (const c of [col, col - 1]) if (!fixed[r][c]) { m[r][c] = i < data.length * 8 && !!((data[i >> 3] >> (7 - (i & 7))) & 1); i++; }
    }
  }
  const flip = (mask) => { for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (!fixed[r][c] && MASKS[mask](r, c)) m[r][c] = !m[r][c]; };
  let best = 0, low = Infinity;
  for (let mask = 0; mask < 8; mask++) { flip(mask); format(mask); const p = penalty(m); if (p < low) { low = p; best = mask; } flip(mask); }
  flip(best); format(best);
  return m;
}
if (typeof module === 'object' && module.exports) module.exports = { qrMatrix: qrMatrix };
if (root) root.SyokRemakeQR = { qrMatrix: qrMatrix };
})(typeof window !== 'undefined' ? window : null);
