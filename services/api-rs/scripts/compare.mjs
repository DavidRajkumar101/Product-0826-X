import assert from 'node:assert/strict';

const NODE = process.env.NODE_API || 'http://127.0.0.1:3000/api/v1';
const RUST = process.env.RUST_API || 'http://127.0.0.1:3001/api/v1';
const results = [];

async function read(base, path) {
  const response = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(15000) });
  const text = await response.text();
  let body;
  try { body = JSON.parse(text); } catch { body = text; }
  return { status: response.status, body, headers: Object.fromEntries(response.headers) };
}

function normalizeHealth(body) {
  const copy = { ...body };
  delete copy.latencyMs;
  delete copy.uptimeSeconds;
  delete copy.time;
  return copy;
}

async function compare(name, path, normalize = value => value) {
  const [node, rust] = await Promise.all([read(NODE, path), read(RUST, path)]);
  assert.equal(rust.status, node.status, `${name}: HTTP status differs`);
  assert.deepStrictEqual(normalize(rust.body), normalize(node.body), `${name}: response differs`);
  results.push({ name, status: rust.status, cacheControl: rust.headers['cache-control'] });
}

await compare('health', '/health', normalizeHealth);
await compare('nearby shops', '/discovery/shops?lat=13.0418&lng=80.2341&radiusM=1000');
await compare('far shops', '/discovery/shops?lat=13.10&lng=80.30&radiusM=1000');
await compare('invalid coordinates', '/discovery/shops?lat=91&lng=80.2341&radiusM=1000');
await compare('non-numeric radius', '/discovery/shops?lat=13.0418&lng=80.2341&radiusM=abc');
await compare('non-numeric limit', '/discovery/shops?lat=13.0418&lng=80.2341&radiusM=1000&limit=abc');
await compare('serviceability near', '/discovery/serviceability?lat=13.0418&lng=80.2341&radiusM=1000');
await compare('serviceability far', '/discovery/serviceability?lat=13.10&lng=80.30&radiusM=1000');
await compare('categories', '/catalog/categories');
await compare('products first two', '/catalog/products?limit=2');
await compare('products milk', '/catalog/products?q=milk&limit=5');
await compare('products price filter', '/catalog/products?minPricePaise=0&maxPricePaise=5000&limit=10');
await compare('products offset', '/catalog/products?offset=1&limit=1');
console.log(JSON.stringify({ ok: true, checks: results }, null, 2));
