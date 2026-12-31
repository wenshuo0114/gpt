/** 在本机把文字画成二维码，不把内容发给任何网站。 */

const ECC_CODEWORDS = [
  0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30,
];
const DATA_CODEWORDS = [
  0, 19, 34, 55, 80, 108, 68, 78, 97, 116, 68, 81, 92, 107, 115, 87, 98, 107, 120, 113, 107, 116, 111, 121, 117, 106, 114, 122, 117, 116, 115, 115, 115, 115, 115, 115, 115, 115, 115, 115, 115,
];

function gfMul(a: number, b: number): number {
  let p = 0;
  for (let i = 0; i < 8; i++) {
    if (b & 1) p ^= a;
    const hi = a & 0x80;
    a = (a << 1) & 0xff;
    if (hi) a ^= 0x1d;
    b >>= 1;
  }
  return p;
}

function rsRemainder(data: number[], eccLen: number): number[] {
  let gen = [1];
  for (let i = 0; i < eccLen; i++) {
    const next = new Array(gen.length + 1).fill(0);
    const factor = gfPow(2, i);
    for (let j = 0; j < gen.length; j++) {
      next[j] ^= gen[j];
      next[j + 1] ^= gfMul(gen[j], factor);
    }
    gen = next;
  }
  const res = data.concat(new Array(eccLen).fill(0));
  for (let i = 0; i < data.length; i++) {
    const coef = res[i];
    if (!coef) continue;
    for (let j = 0; j < gen.length; j++) res[i + j] ^= gfMul(gen[j], coef);
  }
  return res.slice(data.length);
}

const GF_EXP = (() => {
  const exp = new Array(512);
  let x = 1;
  for (let i = 0; i < 255; i++) {
    exp[i] = x;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) exp[i] = exp[i - 255];
  return exp;
})();

function gfPow(a: number, e: number): number {
  if (a === 0) return 0;
  const log = GF_EXP.indexOf(a);
  return GF_EXP[(log * e) % 255];
}

function bitsFor(text: string, version: number): number[] {
  const bytes = Array.from(new TextEncoder().encode(text));
  const dataLen = DATA_CODEWORDS[version];
  const bits: number[] = [];
  const push = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) bits.push((value >> i) & 1);
  };
  push(0b0100, 4);
  push(bytes.length, version < 10 ? 8 : 16);
  for (const b of bytes) push(b, 8);
  const capacity = dataLen * 8;
  const terminator = Math.min(4, capacity - bits.length);
  for (let i = 0; i < terminator; i++) bits.push(0);
  while (bits.length % 8) bits.push(0);
  const pad = [0xec, 0x11];
  let p = 0;
  while (bits.length < capacity) {
    push(pad[p % 2], 8);
    p++;
  }
  return bits.slice(0, capacity);
}

function chooseVersion(text: string): number {
  const n = new TextEncoder().encode(text).length;
  for (let v = 1; v <= 10; v++) {
    const header = v < 10 ? 12 : 20;
    if (header + n * 8 <= DATA_CODEWORDS[v] * 8) return v;
  }
  return 10;
}

function place(version: number, dataBits: number[]): boolean[][] {
  const size = 17 + 4 * version;
  const grid: (boolean | null)[][] = Array.from({ length: size }, () => Array(size).fill(null));
  const set = (r: number, c: number, v: boolean) => {
    if (r >= 0 && c >= 0 && r < size && c < size && grid[r][c] === null) grid[r][c] = v;
  };
  const finder = (r0: number, c0: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = r0 + r;
        const cc = c0 + c;
        if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
        const on = r >= 0 && r <= 6 && c >= 0 && c <= 6 && (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        grid[rr][cc] = on;
      }
    }
  };
  finder(0, 0);
  finder(0, size - 7);
  finder(size - 7, 0);
  for (let i = 8; i < size - 8; i++) {
    const on = i % 2 === 0;
    if (grid[6][i] === null) grid[6][i] = on;
    if (grid[i][6] === null) grid[i][6] = on;
  }
  grid[size - 8][8] = true;
  const ecc = rsRemainder(
    (() => {
      const bytes: number[] = [];
      for (let i = 0; i < dataBits.length; i += 8) {
        let n = 0;
        for (let b = 0; b < 8; b++) n = (n << 1) | dataBits[i + b];
        bytes.push(n);
      }
      return bytes;
    })(),
    ECC_CODEWORDS[version],
  );
  const all: number[] = [];
  for (let i = 0; i < dataBits.length; i += 8) {
    let n = 0;
    for (let b = 0; b < 8; b++) n = (n << 1) | dataBits[i + b];
    all.push(n);
  }
  all.push(...ecc);
  const bits: number[] = [];
  for (const byte of all) for (let i = 7; i >= 0; i--) bits.push((byte >> i) & 1);
  let bit = 0;
  let upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let i = 0; i < size; i++) {
      const row = upward ? size - 1 - i : i;
      for (const c of [col, col - 1]) {
        if (grid[row][c] === null) {
          grid[row][c] = bit < bits.length ? bits[bit] === 1 : false;
          bit++;
        }
      }
    }
    upward = !upward;
  }
  return grid.map((row) => row.map((cell) => cell === true));
}

export function localQrDataUrl(text: string, size = 180): string {
  const version = chooseVersion(text);
  const modules = place(version, bitsFor(text, version));
  const n = modules.length;
  const cell = Math.max(1, Math.floor(size / (n + 8)));
  const dim = cell * (n + 8);
  let rects = "";
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!modules[r][c]) continue;
      rects += `<rect x="${(c + 4) * cell}" y="${(r + 4) * cell}" width="${cell}" height="${cell}"/>`;
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${dim}" height="${dim}" viewBox="0 0 ${dim} ${dim}"><rect width="100%" height="100%" fill="#fff"/>${rects}</svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}
