// Original plucked-string tune for the AI wedding reels: node scripts/wedding-reel-music.mjs <out.wav> <seconds> (no samples, nothing to license).
import { writeFileSync } from "node:fs";
export function writeMusic(file, DUR) {
  const R = 44100, n = Math.round(R * DUR), mix = [new Float32Array(n), new Float32Array(n)];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const add = (x, t, amp, pan = 0) => {
    const a = Math.floor(t * R);
    for (let i = 0; i < x.length && a + i < n; i++) { mix[0][a + i] += x[i] * amp * (1 - pan); mix[1][a + i] += x[i] * amp * (1 + pan); }
  };
  const pluck = (midi, len, damp) => {
    const p = Math.round(R / (440 * 2 ** ((midi - 69) / 12)) - 0.5), N = Math.floor(len * R), raw = Array.from({ length: p }, rnd);
    const buf = raw.map((_, i) => (raw[i] + raw[(i + 1) % p] + raw[(i + 2) % p] + raw[(i + 3) % p]) / 4), out = new Float32Array(N);
    for (let i = 0, j = 0; i < N; i++, j = (j + 1) % p) { out[i] = buf[j] * Math.min(1, (N - i) / (0.08 * R)); buf[j] = damp * 0.5 * (buf[j] + buf[(j + 1) % p]); }
    return out;
  };
  const drum = (f0, d) => Float32Array.from({ length: Math.floor(0.28 * R) }, (_, i) => { const u = i / R; return Math.sin(2 * Math.PI * (f0 * u + (f0 * 0.25 * (1 - Math.exp(-u * 30))) / 30)) * Math.exp(-u * d); });
  const S = 62; // Sa = D; raga Bhoopali notes only
  for (let t = 0, k = 0; t < DUR; t += 0.9, k++) add(pluck(S - [17, 12, 12, 24][k % 4], 3.2, 0.9995), t, 0.16, [-0.4, 0.2, 0.4, 0][k % 4]);
  for (const [t, d] of [[0.6, 4], [1.5, 7], [2.1, 9], [3, 12], [4.2, 9], [4.8, 7], [5.7, 4], [6.3, 2], [7.2, 0], [8.1, 7], [8.7, 9], [9.3, 12], [9.9, 14]]) add(pluck(S + 12 + d, 2.4, 0.999), t, 0.34, 0.15);
  const tune = [12, 14, 16, 14, 12, 9, 7, 9, 12, 9, 7, 4, 7, 9, 12, 12, 7, 9, 12, 14, 16, 14, 12, 9];
  const tune2 = [16, 19, 21, 19, 16, 14, 12, 14, 16, 14, 12, 9, 12, 14, 16, 16, 19, 16, 14, 12, 14, 12, 9, 12];
  for (let i = 0, t = 10.8; t < DUR - 2.9; i++, t += 0.3) {
    add(pluck(S + 12 + (Math.floor(i / 24) % 2 ? tune2 : tune)[i % 24], 1.4, 0.998), t, 0.32, 0.15);
    if (i % 4 === 0 || i % 4 === 3) add(drum(82, 12), t, 0.3);
    if (i % 2) add(drum(330, 26), t, 0.07, -0.3);
  }
  add(pluck(S + 24, 1, 0.999), DUR - 2.6, 0.34);
  const wet = mix.map((c) => Float32Array.from(c));
  for (const [d, g] of [[0.11, 0.28], [0.19, 0.2], [0.31, 0.14]]) { const k = Math.floor(d * R); for (let c = 0; c < 2; c++) for (let i = k; i < n; i++) wet[c][i] += mix[1 - c][i - k] * g; }
  let peak = 0;
  for (const c of wet) for (let i = 0; i < n; i++) { c[i] *= Math.min(1, (n - i) / (0.9 * R)); peak = Math.max(peak, Math.abs(c[i])); }
  const b = Buffer.alloc(44 + n * 4);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n * 4, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(R, 24); b.writeUInt32LE(R * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) for (let c = 0; c < 2; c++) b.writeInt16LE(Math.round((wet[c][i] / peak) * 0.8 * 32767), 44 + i * 4 + c * 2);
  writeFileSync(file, b);
}

if (process.argv[3]) writeMusic(process.argv[2], Number(process.argv[3]));
