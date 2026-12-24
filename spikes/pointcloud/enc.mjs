import { MeshoptEncoder as E } from 'meshoptimizer'; import { readFileSync } from 'fs'; import { brotliCompressSync } from 'zlib';
await E.ready; const b = readFileSync(process.argv[2]), nv = b.readUInt32LE(0), nf = b.readUInt32LE(4);
const buf = b.buffer.slice(b.byteOffset + 8, b.byteOffset + b.length), v = new Float32Array(buf, 0, nv * 3), f = new Uint32Array(buf, nv * 12, nf * 3);
const [remap, n] = E.reorderMesh(f, true, true), q = new Uint16Array(n * 4); // x, y in 0.25 m steps, height in 0.1 m
for (let i = 0; i < nv; i++) { const k = remap[i]; if (k === 0xffffffff) continue; q[k * 4] = v[i * 3] * 2; q[k * 4 + 1] = v[i * 3 + 1] * 2; q[k * 4 + 2] = Math.max(0, v[i * 3 + 2] * 10); }
const vb = E.encodeVertexBuffer(new Uint8Array(q.buffer), n, 8), ib = E.encodeIndexBuffer(new Uint8Array(f.buffer, f.byteOffset, f.byteLength), nf * 3, 4);
console.log(brotliCompressSync(vb).length + brotliCompressSync(ib).length);
