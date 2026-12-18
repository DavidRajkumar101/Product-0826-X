import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';
import pg from 'pg';

const API = process.env.RUST_API || 'http://127.0.0.1:3001/api/v1';
const SECRET = 'dev-only-change-me';
const db = new pg.Client('postgres://nego:nego@127.0.0.1:5433/nego_rust_sandbox');
await db.connect();
const results = [];
const pass = name => results.push({ name, ok: true });
const scalar = async (sql, values = []) => (await db.query(sql, values)).rows[0];
const count = async (table, where = '', values = []) => Number((await scalar(`SELECT count(*)::bigint AS value FROM ${table} ${where}`, values)).value);
const b64 = value => Buffer.from(JSON.stringify(value)).toString('base64url');
function token(user) {
  const header = b64({ alg: 'HS256', typ: 'JWT' });
  const payload = b64({ sub: user.id, phone: user.phone, role: 'CUSTOMER', typ: 'access', exp: Math.floor(Date.now() / 1000) + 3600 });
  const signature = createHmac('sha256', SECRET).update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${signature}`;
}
async function request(user, body, key, accessToken) {
  const response = await fetch(`${API}/orders/checkout`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${accessToken ?? token(user)}`,
      ...(key ? { 'idempotency-key': key } : {}),
    },
    body: JSON.stringify(body),
  });
  const json = await response.json();
  return { status: response.status, body: json };
}
const user = await scalar('SELECT id, phone FROM users WHERE phone = $1', ['+919000000001']);
await db.query("INSERT INTO users (phone, role) VALUES ('+919000000002', 'CUSTOMER') ON CONFLICT (phone) DO NOTHING");
const other = await scalar('SELECT id, phone FROM users WHERE phone = $1', ['+919000000002']);
const shop = await scalar("SELECT * FROM shops WHERE name = 'Sri Balaji Stores'");
const listing = await scalar("SELECT sp.*, p.name FROM shop_products sp JOIN products p ON p.id = sp.product_id WHERE sp.shop_id = $1 AND p.name = 'Aashirvaad Whole Wheat Atta'", [shop.id]);
const originalStock = listing.stock_qty;
const orderCount = () => count('orders', 'WHERE customer_id = $1', [user.id]);
const stock = async () => Number((await scalar('SELECT stock_qty FROM shop_products WHERE id = $1', [listing.id])).stock_qty);
const body = (quantity = 1) => ({ shopId: shop.id, items: [{ shopProductId: listing.id, quantity }], paymentMethod: 'COD', tipPaise: 0 });
const expectedTotal = (quantity = 1) => listing.price_paise * quantity + shop.delivery_fee_paise + 300 + Math.round((listing.price_paise * quantity * 500) / 10000);
async function resetStock(value = originalStock) {
  await db.query('UPDATE shop_products SET stock_qty = $2 WHERE id = $1', [listing.id, value]);
}
async function address(owner, label, lat = 13.0408, lng = 80.2339) {
  return scalar(
    `INSERT INTO addresses (customer_id, label, line1, area, city, pincode, lat, lng) VALUES ($1,$2,'Test street','T. Nagar','Chennai','600017',$3,$4) RETURNING id`,
    [owner, label, lat, lng],
  );
}

const invalid = await request(user, body(), null, 'invalid-token');
assert.equal(invalid.status, 401);
pass('invalid JWT rejected');

await resetStock();
const beforeOrders = await orderCount();
const happy = await request(user, body(), 'happy-1');
assert.equal(happy.status, 201, JSON.stringify(happy.body));
assert.equal(happy.body.status, 'CONFIRMED');
assert.equal(happy.body.totals.totalPaise, expectedTotal());
assert.equal(happy.body.payment.status, 'COD_DUE');
assert.equal(happy.body.delivery.status, 'OFFERED');
assert.equal(happy.body.codeAccess.delivery, true);
assert.equal(happy.body.codeAccess.pickup, false);
assert.match(happy.body.deliveryCode, /^\d{6}$/);
for (const key of ['shop', 'address', 'recipient', 'items', 'timeline', 'delivery', 'payment', 'codeAccess', 'deliveryCode']) assert.ok(key in happy.body, `missing ${key}`);
assert.equal(await stock(), originalStock - 1);
assert.equal(await orderCount(), beforeOrders + 1);
assert.equal(await count('order_items', 'WHERE order_id = $1', [happy.body.id]), 1);
assert.equal(await count('inventory_reservations', 'WHERE order_id = $1', [happy.body.id]), 1);
assert.equal(await count('inventory_movements', 'WHERE order_id = $1', [happy.body.id]), 1);
assert.equal(await count('idempotency_records', 'WHERE key = $1 AND user_id = $2', ['happy-1', user.id]), 1);
pass('COD checkout commits order, stock, payment, event and delivery artifacts');

const replay = await request(user, body(), 'happy-1');
assert.equal(replay.status, 201);
assert.equal(replay.body.id, happy.body.id);
assert.equal(await stock(), originalStock - 1);
assert.equal(await orderCount(), beforeOrders + 1);
pass('same key/body replays first response without another stock delta');

const conflict = await request(user, body(2), 'happy-1');
assert.equal(conflict.status, 409);
assert.equal(conflict.body.error.code, 'idempotency_key_reused');
assert.equal(await stock(), originalStock - 1);
assert.equal(await orderCount(), beforeOrders + 1);
pass('conflicting body returns 409 without another order');

await resetStock();
const insufficient = await request(user, body(originalStock + 1), 'stock-too-large');
assert.equal(insufficient.status, 409);
assert.equal(insufficient.body.error.code, 'insufficient_stock');
assert.equal(await stock(), originalStock);
assert.equal(await count('idempotency_records', 'WHERE key = $1', ['stock-too-large']), 0);
pass('insufficient stock rolls back completely');

const foreign = await address(other.id, 'Foreign');
const foreignResult = await request(user, { ...body(), addressId: foreign.id }, 'foreign-address');
assert.equal(foreignResult.status, 400);
assert.equal(foreignResult.body.error.code, 'invalid_delivery_address');
assert.equal(await stock(), originalStock);
pass('foreign address rejected before stock reservation');

const far = await address(user.id, 'Too far', 13.10, 80.30);
const farResult = await request(user, { ...body(), addressId: far.id }, 'far-address');
assert.equal(farResult.status, 409);
assert.equal(farResult.body.error.code, 'address_not_serviceable');
assert.equal(await stock(), originalStock);
pass('unserviceable address rejected before stock reservation');

const couponBefore = Number((await scalar("SELECT used_count FROM coupons WHERE code = 'WELCOME10'")).used_count);
const coupon = await request(user, { ...body(), couponCode: 'WELCOME10' }, 'coupon-1');
assert.equal(coupon.status, 201, JSON.stringify(coupon.body));
assert.equal(coupon.body.couponCode, 'WELCOME10');
const couponRule = await scalar("SELECT kind, value, max_discount_paise FROM coupons WHERE code = 'WELCOME10'");
const expectedDiscount = Math.min(Math.floor((listing.price_paise * couponRule.value) / 10000), couponRule.max_discount_paise ?? listing.price_paise, listing.price_paise);
assert.equal(coupon.body.totals.discountPaise, expectedDiscount);
assert.equal(Number((await scalar("SELECT used_count FROM coupons WHERE code = 'WELCOME10'")).used_count), couponBefore + 1);
pass('coupon discount and used_count are atomic');

await resetStock();
await db.query('INSERT INTO wallets (user_id, balance_paise) VALUES ($1, $2) ON CONFLICT (user_id) DO UPDATE SET balance_paise = EXCLUDED.balance_paise', [user.id, expectedTotal()]);
const wallet = await request(user, { ...body(), walletPaise: expectedTotal() }, 'wallet-full');
assert.equal(wallet.status, 201, JSON.stringify(wallet.body));
assert.equal(wallet.body.payment.status, 'PAID');
assert.equal(wallet.body.paymentStatus, 'PAID');
assert.equal(Number((await scalar('SELECT balance_paise FROM wallets WHERE user_id = $1', [user.id])).balance_paise), 0);
assert.equal(Number((await scalar("SELECT amount_paise FROM payments WHERE order_id = $1", [wallet.body.id])).amount_paise), 0);
assert.equal(Number((await scalar("SELECT amount_paise FROM wallet_transactions WHERE order_id = $1 AND type = 'DEBIT'", [wallet.body.id])).amount_paise), expectedTotal());
pass('full wallet coverage debits exactly once and marks paid');

await resetStock();
const slot = await scalar('INSERT INTO shop_delivery_slots (shop_id, start_minute, end_minute, capacity, active) VALUES ($1, 600, 660, 1, true) RETURNING id', [shop.id]);
const noSlot = await request(user, body(), 'slot-required');
assert.equal(noSlot.status, 400);
assert.equal(noSlot.body.error.code, 'slot_required');
const withSlot = await request(user, { ...body(), slotId: slot.id }, 'slot-ok');
assert.equal(withSlot.status, 201, JSON.stringify(withSlot.body));
const fullSlot = await request(user, { ...body(), slotId: slot.id }, 'slot-full');
assert.equal(fullSlot.status, 409);
assert.equal(fullSlot.body.error.code, 'slot_full');
await db.query('DELETE FROM shop_delivery_slots WHERE id = $1', [slot.id]);
pass('slot requirement and daily capacity enforced');

await resetStock();
const scheduledFor = new Date(Date.now() + 60 * 60_000).toISOString();
const scheduled = await request(user, { ...body(), scheduledFor }, 'scheduled-1');
assert.equal(scheduled.status, 201, JSON.stringify(scheduled.body));
assert.ok(scheduled.body.scheduledFor);
assert.equal(scheduled.body.delivery, null);
pass('scheduled order does not offer a delivery job early');

await resetStock();
const [concurrentA, concurrentB] = await Promise.all([
  request(user, body(), 'concurrent-key'),
  request(user, body(), 'concurrent-key'),
]);
assert.equal(concurrentA.status, 201);
assert.equal(concurrentB.status, 201);
assert.equal(concurrentA.body.id, concurrentB.body.id);
assert.equal(await stock(), originalStock - 1);
assert.equal(await count('orders', 'WHERE id = $1', [concurrentA.body.id]), 1);
pass('concurrent identical requests create one order and one stock decrement');

console.log(JSON.stringify({ ok: true, checks: results }, null, 2));
await db.end();
