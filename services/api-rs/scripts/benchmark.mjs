import fs from 'node:fs';

const NODE = process.env.NODE_API || 'http://127.0.0.1:3000/api/v1';
const RUST = process.env.RUST_API || 'http://127.0.0.1:3001/api/v1';
const ITERATIONS = Number(process.env.ITERATIONS || 100);
const paths = [
  '/discovery/shops?lat=13.0418&lng=80.2341&radiusM=1000',
  '/catalog/products?limit=20',
];

function stats(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const at = p => sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))];
  return {
    count: values.length,
    minMs: Number(at(0).toFixed(2)),
    medianMs: Number(at(0.5).toFixed(2)),
    p95Ms: Number(at(0.95).toFixed(2)),
    maxMs: Number(at(1).toFixed(2)),
    meanMs: Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(2)),
  };
}

async function timed(base, path) {
  const start = performance.now();
  const response = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`${base}${path}: HTTP ${response.status}`);
  await response.arrayBuffer();
  return performance.now() - start;
}

const output = { iterationsPerServicePerEndpoint: ITERATIONS, endpoints: {} };
for (const path of paths) {
  const node = [];
  const rust = [];
  for (let i = 0; i < 10; i += 1) {
    await timed(NODE, path);
    await timed(RUST, path);
  }
  for (let i = 0; i < ITERATIONS; i += 1) {
    node.push(await timed(NODE, path));
    rust.push(await timed(RUST, path));
  }
  output.endpoints[path] = { nestjs: stats(node), rust: stats(rust) };
}
const binary = 'target/release/api-rs.exe';
output.releaseBinary = fs.existsSync(binary) ? { path: binary, bytes: fs.statSync(binary).size } : null;
console.log(JSON.stringify(output, null, 2));
