import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import pg from 'pg';

const NODE = process.env.NODE_API || 'http://127.0.0.1:3002/api/v1';
const RUST = process.env.RUST_API || 'http://127.0.0.1:3001/api/v1';
const db = new pg.Client('postgres://nego:nego@127.0.0.1:5433/nego_rust_sandbox');
await db.connect();
const user = await db.query("SELECT id, phone FROM users WHERE phone = '+919000000001'").then(result => result.rows[0]);
const shop = await db.query("SELECT * FROM shops WHERE name = 'Sri Balaji Stores'").then(result => result.rows[0]);
const listing = await db.query("SELECT sp.*, p.name FROM shop_products sp JOIN products p ON p.id = sp.product_id WHERE sp.shop_id = $1 AND p.name = 'Aashirvaad Whole Wheat Atta'", [shop.id]).then(result => result.rows[0]);
const b64 = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const header = b64({ alg: 'HS256', typ: 'JWT' });
const payload = b64({ sub: user.id, phone: user.phone, role: 'CUSTOMER', typ: 'access', iss: 'nego', iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600 });
const token = `${header}.${payload}.${createHmac('sha256', 'dev-only-change-me').update(`${header}.${payload}`).digest('base64url')}`;
const body = { shopId: shop.id, items: [{ shopProductId: listing.id, quantity: 1 }], paymentMethod: 'COD', tipPaise: 0 };
async function post(base, key) {
  const response = await fetch(`${base}/orders/checkout`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, 'idempotency-key': key },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}
function normalize(body) {
  const value = structuredClone(body);
  delete value.id;
  delete value.code;
  delete value.deliveryCode;
  delete value.placedAt;
  delete value.confirmedAt;
  delete value.deliveredAt;
  delete value.cancelledAt;
  if (value.delivery) delete value.delivery.id;
  for (const event of value.timeline ?? []) delete event.created_at;
  for (const item of value.items ?? []) {
    delete item.id;
    delete item.order_id;
  }
  return value;
}
const [node, rust] = await Promise.all([post(NODE, 'compare-node'), post(RUST, 'compare-rust')]);
assert.equal(node.status, 201, JSON.stringify(node.body));
assert.equal(rust.status, 201, JSON.stringify(rust.body));
assert.deepStrictEqual(normalize(rust.body), normalize(node.body));
console.log(JSON.stringify({ ok: true, comparison: 'NestJS and Rust COD responses match after generated-field normalization' }, null, 2));
await db.end();
