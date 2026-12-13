/**
 * End-to-end verification against a real PostgreSQL database.
 *
 * Runs migrations, seeds if empty, boots the compiled API on a private port,
 * then exercises the full marketplace: OTP auth -> discovery -> bid -> offer ->
 * selection -> checkout -> fulfilment -> delivery -> settlement, plus the
 * fixed-price path, idempotent replay, authorisation boundaries and stock
 * release. Exits non-zero on the first failed expectation.
 */
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { Client } from "pg";
import { io } from "socket.io-client";

const PORT = Number(process.env.VERIFY_PORT ?? 3111);
const HTTP = `http://127.0.0.1:${PORT}`;
const BASE = `${HTTP}/api/v1`;

/**
 * Verification runs against its own database so a demo/dev database is never
 * truncated. The suite is destructive by design: every run starts from a
 * freshly seeded state.
 */
const SOURCE_URL = process.env.DATABASE_URL ?? "postgresql://nego:nego@localhost:5433/nego";
const verifyUrl = new URL(SOURCE_URL);
verifyUrl.pathname = "/nego_verify";
const DATABASE_URL = verifyUrl.toString();

/**
 * earthdistance is not a trusted extension, so only a superuser can create it.
 * The suite therefore prepares the extensions through an admin connection.
 * Override with VERIFY_ADMIN_URL when the superuser is not "postgres".
 */
const ADMIN_URL = (() => {
  if (process.env.VERIFY_ADMIN_URL) return process.env.VERIFY_ADMIN_URL;
  const url = new URL(SOURCE_URL);
  url.username = "postgres";
  url.password = "";
  url.pathname = "/postgres";
  return url.toString();
})();

async function ensureVerifyDatabase() {
  const admin = new Client({ connectionString: ADMIN_URL });
  await admin.connect();
  try {
    const exists = await admin.query("SELECT 1 FROM pg_database WHERE datname = 'nego_verify'");
    if (exists.rowCount === 0) {
      await admin.query("CREATE DATABASE nego_verify OWNER nego");
    }
  } finally {
    await admin.end();
  }

  const target = new URL(ADMIN_URL);
  target.pathname = "/nego_verify";
  const extensions = new Client({ connectionString: target.toString() });
  await extensions.connect();
  try {
    for (const extension of ["cube", "earthdistance", "pgcrypto"]) {
      await extensions.query(`CREATE EXTENSION IF NOT EXISTS "${extension}"`);
    }
  } finally {
    await extensions.end();
  }
}

const results = [];
let failures = 0;

function check(name, condition, detail) {
  if (condition) {
    results.push(`  PASS  ${name}`);
    return;
  }
  failures += 1;
  results.push(`  FAIL  ${name}`);
  throw new Error(`${name}\n${JSON.stringify(detail, null, 2).slice(0, 3000)}`);
}

function section(title) {
  results.push(`\n${title}`);
}

async function call(method, path, options = {}) {
  const { token, body, headers = {} } = options;
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let parsed;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }
  return { status: response.status, body: parsed };
}

async function multipart(method, path, options = {}) {
  const { token, bytes, mime = "image/png", extraField = false } = options;
  const form = new FormData();
  if (bytes) form.append("photo", new Blob([bytes], { type: mime }), "profile.png");
  if (extraField) form.append("unexpected", "not allowed");
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body: form,
  });
  const text = await response.text();
  let body;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { status: response.status, body };
}

async function kycMultipart(method, path, options = {}) {
  const { token, bytes, mime = "image/png", testDocument } = options;
  const form = new FormData();
  if (bytes) form.append("document", new Blob([bytes], { type: mime }), mime === "application/pdf" ? "fake.pdf" : "fake.png");
  if (testDocument !== undefined) form.append("testDocument", testDocument);
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body: form,
  });
  const text = await response.text();
  let body;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { status: response.status, body };
}

async function binary(path, token) {
  const response = await fetch(`${BASE}${path}`, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
  return {
    status: response.status,
    bytes: Buffer.from(await response.arrayBuffer()),
    cacheControl: response.headers.get("cache-control"),
    contentType: response.headers.get("content-type"),
  };
}

async function databaseQuery(sql, params = []) {
  const client = new Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    return await client.query(sql, params);
  } finally {
    await client.end();
  }
}

async function login(phone, role) {
  const request = await call("POST", "/auth/otp/request", { body: { phone, role } });
  check(`OTP requested for ${role}`, request.status === 201, request);
  const verify = await call("POST", "/auth/otp/verify", {
    body: { requestId: request.body.requestId, code: request.body.devCode },
  });
  check(`OTP verified for ${role}`, verify.status === 201, verify);
  return { token: verify.body.accessToken, refreshToken: verify.body.refreshToken, user: verify.body.user };
}

let serverLog = "";
let serverProcess;

function dumpServerLog() {
  if (!serverLog.trim()) return;
  const tail = serverLog.split("\n").slice(-80).join("\n");
  results.push("\nserver log (tail):\n" + tail);
}

function waitForEvent(socket, event, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`timed out waiting for socket event "${event}"`));
    }, timeoutMs);
    const handler = (payload) => {
      clearTimeout(timer);
      resolve(payload);
    };
    socket.once(event, handler);
  });
}

function runNode(args) {
  const result = spawnSync(process.execPath, args, {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL },
    encoding: "utf8",
  });
  if (result.status !== 0) {
    throw new Error(`node ${args.join(" ")} failed:\n${result.stdout}\n${result.stderr}`);
  }
  return result.stdout;
}

async function waitForHealth(timeoutMs = 40_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(`${BASE}/health`);
      if (response.ok) return;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error("API did not become healthy in time");
}

async function main() {
  section("setup");
  await ensureVerifyDatabase();
  runNode(["dist/scripts/migrate.js"]);
  runNode(["dist/scripts/seed.js", "--reset"]);

  const server = spawn(process.execPath, ["dist/main.js"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      DATABASE_URL,
      PORT: String(PORT),
      NODE_ENV: "test",
      OTP_DEV_MODE: "true",
      OTP_DEV_CODE: "123456",
      JWT_SECRET: "verify-secret",
      RATE_LIMIT_MAX_REQUESTS: "25",
      RATE_LIMIT_WINDOW_SECONDS: "60",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  serverProcess = server;
  server.stdout.on("data", (chunk) => {
    serverLog += chunk.toString();
  });
  server.stderr.on("data", (chunk) => {
    serverLog += chunk.toString();
  });

  const sockets = [];
  try {
    await waitForHealth();
    results.push("  PASS  API healthy");

    // ---------------------------------------------------------- accounts
    section("auth");
    const customer = await login("+919000000001", "CUSTOMER");
    const merchantA = await login("+919000000011", "MERCHANT");
    const merchantB = await login("+919000000013", "MERCHANT");
    const rider = await login("+919000000021", "RIDER");
    const otherRider = await login("+919000000022", "RIDER");
    const admin = await login("+919000000000", "ADMIN");

    const me = await call("GET", "/auth/me", { token: customer.token });
    check("customer profile has an address", me.body.addresses?.length === 1, me.body);
    const addressId = me.body.addresses[0].id;
    const originalAddress = { ...me.body.addresses[0] };
    const secondCustomer = await login("+919000000002", "CUSTOMER");

    section("customer profile and address book");
    const emptyName = await call("PATCH", "/customer/profile", {
      token: customer.token,
      body: { displayName: "   " },
    });
    check("blank customer name rejected", emptyName.status === 400, emptyName);
    const renamed = await call("PATCH", "/customer/profile", {
      token: customer.token,
      body: { displayName: "Arun Customer" },
    });
    check("customer name is editable", renamed.status === 200 && renamed.body.displayName === "Arun Customer", renamed);
    const merchantProfile = await call("GET", "/customer/profile", { token: merchantA.token });
    check("customer profile denied to merchant", merchantProfile.status === 403, merchantProfile);
    const anonymousProfile = await call("GET", "/customer/profile");
    check("customer profile requires authentication", anonymousProfile.status === 401, anonymousProfile);

    const validPng = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      "base64",
    );
    const fakePhoto = await multipart("PUT", "/customer/profile/photo", {
      token: customer.token,
      bytes: Buffer.from("not an image"),
    });
    check("photo signature is validated", fakePhoto.status === 400 && fakePhoto.body.error.code === "invalid_photo_content", fakePhoto);
    const extraPhotoField = await multipart("PUT", "/customer/profile/photo", {
      token: customer.token,
      bytes: validPng,
      extraField: true,
    });
    check("photo upload rejects unexpected fields", extraPhotoField.status === 400, extraPhotoField);
    const uploadedPhoto = await multipart("PUT", "/customer/profile/photo", {
      token: customer.token,
      bytes: validPng,
    });
    check("private profile photo uploaded", uploadedPhoto.status === 200 && uploadedPhoto.body.hasPhoto === true, uploadedPhoto);
    const downloadedPhoto = await binary("/customer/profile/photo", customer.token);
    check(
      "profile photo round-trips privately",
      downloadedPhoto.status === 200 && downloadedPhoto.bytes.equals(validPng) &&
        downloadedPhoto.cacheControl?.includes("private") && downloadedPhoto.cacheControl.includes("no-store"),
      { status: downloadedPhoto.status, cacheControl: downloadedPhoto.cacheControl, contentType: downloadedPhoto.contentType },
    );
    const merchantPhoto = await binary("/customer/profile/photo", merchantA.token);
    check("profile photo denied to another role", merchantPhoto.status === 403, merchantPhoto.status);
    const meWithPhoto = await call("GET", "/auth/me", { token: customer.token });
    check(
      "auth profile exposes photo flag without bytes",
      meWithPhoto.body.customer?.has_photo === true &&
        !("photo_data" in meWithPhoto.body.customer) && !("photoData" in meWithPhoto.body.customer),
      meWithPhoto.body.customer,
    );
    const removedPhoto = await call("DELETE", "/customer/profile/photo", { token: customer.token });
    check("profile photo can be removed", removedPhoto.status === 200 && removedPhoto.body.hasPhoto === false, removedPhoto);
    const missingPhoto = await binary("/customer/profile/photo", customer.token);
    check("removed photo returns 404", missingPhoto.status === 404, missingPhoto.status);

    const baseNewAddress = {
      area: "T. Nagar",
      city: "Chennai",
      pincode: "600017",
      lat: 13.042,
      lng: 80.2342,
    };
    const workAddress = await call("POST", "/customer/addresses", {
      token: customer.token,
      body: { ...baseNewAddress, label: "Work", line1: "22 Work Street", deliveryInstructions: "Reception desk" },
    });
    check("second saved address created", workAddress.status === 201, workAddress);
    const familyAddress = await call("POST", "/customer/addresses", {
      token: customer.token,
      body: {
        ...baseNewAddress,
        label: "Family",
        line1: "33 Family Street",
        recipientName: "Meena Family",
        recipientPhone: "9876543210",
      },
    });
    check(
      "recipient address created and phone normalized",
      familyAddress.status === 201 && familyAddress.body.recipientPhone === "+919876543210",
      familyAddress,
    );
    const concurrentAddresses = await Promise.all([
      call("POST", "/customer/addresses", {
        token: customer.token,
        body: { ...baseNewAddress, label: "Fourth", line1: "44 Fourth Street" },
      }),
      call("POST", "/customer/addresses", {
        token: customer.token,
        body: { ...baseNewAddress, label: "Fifth", line1: "55 Fifth Street" },
      }),
    ]);
    check(
      "concurrent fifth address is rejected",
      concurrentAddresses.map((result) => result.status).sort().join(",") === "201,409",
      concurrentAddresses,
    );
    let addressBook = await call("GET", "/customer/addresses", { token: customer.token });
    check("exactly four addresses remain", addressBook.body.length === 4, addressBook.body);
    check(
      "one default address remains",
      addressBook.body.filter((address) => address.isDefault).length === 1,
      addressBook.body.map((address) => ({ label: address.label, isDefault: address.isDefault })),
    );
    const defaultFamily = await call("PATCH", `/customer/addresses/${familyAddress.body.id}`, {
      token: customer.token,
      body: { isDefault: true, label: "Family home" },
    });
    check("partial address edit retains recipient", defaultFamily.status === 200 && defaultFamily.body.recipientName === "Meena Family", defaultFamily);
    const clearedInstructions = await call("PATCH", `/customer/addresses/${workAddress.body.id}`, {
      token: customer.token,
      body: { deliveryInstructions: null },
    });
    check("nullable address fields can be cleared", clearedInstructions.status === 200 && clearedInstructions.body.deliveryInstructions === null, clearedInstructions);
    addressBook = await call("GET", "/customer/addresses", { token: customer.token });
    check(
      "default switches atomically",
      addressBook.body.find((address) => address.id === familyAddress.body.id)?.isDefault === true &&
        addressBook.body.filter((address) => address.isDefault).length === 1,
      addressBook.body,
    );
    const foreignEdit = await call("PATCH", `/customer/addresses/${addressId}`, {
      token: secondCustomer.token,
      body: { label: "Not mine" },
    });
    check("foreign address edit denied", foreignEdit.status === 404, foreignEdit);
    const foreignDelete = await call("DELETE", `/customer/addresses/${addressId}`, { token: secondCustomer.token });
    check("foreign address delete denied", foreignDelete.status === 404, foreignDelete);

    const badOtp = await call("POST", "/auth/otp/request", { body: { phone: "+919000000001", role: "CUSTOMER" } });
    const wrong = await call("POST", "/auth/otp/verify", {
      body: { requestId: badOtp.body.requestId, code: "000000" },
    });
    check("wrong OTP rejected", wrong.status === 400 && wrong.body.error.code === "otp_invalid", wrong);

    const roleMismatch = await call("POST", "/auth/otp/request", {
      body: { phone: "+919000000001", role: "MERCHANT" },
    });
    check("role mismatch rejected", roleMismatch.status === 409, roleMismatch);

    const customerOnMerchant = await call("GET", "/merchant/bids", { token: customer.token });
    check("role guard blocks customer from merchant route", customerOnMerchant.status === 403, customerOnMerchant);

    // ------------------------------------------------------- discovery
    section("discovery");
    const nearby = await call("GET", `/discovery/shops?lat=13.0418&lng=80.2341&radiusM=1000`);
    check("nearby shops found", nearby.status === 200 && nearby.body.items.length >= 3, nearby);
    check(
      "1 km radius excludes the 7 km shop",
      nearby.body.items.every((shop) => !shop.name.includes("Velachery")),
      nearby.body.items.map((shop) => shop.name),
    );
    check(
      "distances are ordered",
      nearby.body.items.every((shop, index, all) => index === 0 || shop.distanceM >= all[index - 1].distanceM),
      nearby.body.items.map((shop) => shop.distanceM),
    );
    check("distance kind is labelled straight_line", nearby.body.distanceKind === "straight_line", nearby.body);

    const serviceability = await call("GET", "/discovery/serviceability?lat=13.0418&lng=80.2341");
    check("location is serviceable", serviceability.body.serviceable === true, serviceability.body);

    const farAway = await call("GET", "/discovery/serviceability?lat=12.9&lng=80.1");
    check("far location is not serviceable", farAway.body.serviceable === false, farAway.body);

    // --------------------------------------------------------- catalog
    section("catalog");
    const categories = await call("GET", "/catalog/categories");
    check("categories returned", categories.status === 200 && categories.body.length >= 6, categories.body?.length);

    const search = await call("GET", "/catalog/products?q=milk");
    check("product search works", search.body.items.length >= 1, search.body);
    const milk = search.body.items.find((product) => product.name.includes("Amul"));
    check("milk product found", Boolean(milk), search.body.items.map((p) => p.name));

    const eggsSearch = await call("GET", "/catalog/products?q=eggs");
    const eggs = eggsSearch.body.items[0];
    check("eggs product found", Boolean(eggs), eggsSearch.body.items.map((p) => p.name));

    const balajiShop = (await call("GET", "/merchant/shops", { token: merchantA.token })).body[0];
    check("merchant owns a shop", Boolean(balajiShop), balajiShop);

    // ------------------------------------------------- bidding round trip
    section("bidding");
    const shopSocket = io(`${HTTP}/rt`, {
      auth: { token: merchantA.token },
      transports: ["websocket"],
      reconnection: false,
    });
    sockets.push(shopSocket);
    await new Promise((resolve, reject) => {
      shopSocket.once("connect", resolve);
      shopSocket.once("connect_error", reject);
      setTimeout(() => reject(new Error("merchant socket did not connect")), 8000);
    });
    const requestEvent = waitForEvent(shopSocket, "bid.request.created");

    const created = await call("POST", "/bids", {
      token: customer.token,
      headers: { "idempotency-key": "bid-create-1" },
      body: {
        mode: "BID",
        addressId,
        items: [
          { productId: milk.id, quantity: 2, targetUnitPricePaise: 2800 },
          { productId: eggs.id, quantity: 1, targetUnitPricePaise: 4200 },
        ],
      },
    });
    check("bid request created", created.status === 201 && created.body.id, created);
    check("eligible shops notified", created.body.shops.length >= 2, created.body.shops);
    const requestId = created.body.id;

    const event = await requestEvent;
    check("merchant received realtime bid.request.created", event.requestId === requestId, event);

    const replay = await call("POST", "/bids", {
      token: customer.token,
      headers: { "idempotency-key": "bid-create-1" },
      body: {
        mode: "BID",
        addressId,
        items: [
          { productId: milk.id, quantity: 2, targetUnitPricePaise: 2800 },
          { productId: eggs.id, quantity: 1, targetUnitPricePaise: 4200 },
        ],
      },
    });
    check("duplicate create replays the same request", replay.body.id === requestId, replay.body);

    const merchantBids = await call("GET", "/merchant/bids", { token: merchantA.token });
    const inbox = merchantBids.body.find((bid) => bid.id === requestId);
    check("request visible in merchant inbox", Boolean(inbox), merchantBids.body?.length);
    check("merchant sees the request items", inbox.items.length === 2, inbox.items);

    const milkLine = inbox.items.find((item) => item.product_id === milk.id);
    const eggsLine = inbox.items.find((item) => item.product_id === eggs.id);

    const offer = await call("POST", `/merchant/bids/${requestId}/offers`, {
      token: merchantA.token,
      body: {
        lines: [
          { requestItemId: milkLine.id, unitPricePaise: 2800 },
          { requestItemId: eggsLine.id, unitPricePaise: 4200 },
        ],
        etaMinutes: 14,
        note: "Fresh stock, packed now",
      },
    });
    check("offer accepted at target price", offer.status === 201 && offer.body.status === "ACCEPTED_AT_TARGET", offer);

    const inboxB = await call("GET", "/merchant/bids", { token: merchantB.token });
    const inboxEntryB = inboxB.body.find((bid) => bid.id === requestId);
    const milkLineB = inboxEntryB.items.find((item) => item.product_id === milk.id);
    const eggsLineB = inboxEntryB.items.find((item) => item.product_id === eggs.id);
    const offerB = await call("POST", `/merchant/bids/${requestId}/offers`, {
      token: merchantB.token,
      body: {
        lines: [
          { requestItemId: milkLineB.id, unitPricePaise: 2850 },
          { requestItemId: eggsLineB.id, unitPricePaise: 4250 },
        ],
        etaMinutes: 20,
      },
    });
    check(
      "second shop can counter above target",
      offerB.status === 201 && offerB.body.status === "COUNTERED",
      offerB,
    );

    const offers = await call("GET", `/bids/${requestId}/offers`, { token: customer.token });
    check("customer sees both offers", offers.body.items.length === 2, offers.body);
    check(
      "offers are ranked with descending scores",
      offers.body.items[0].rank === 1 &&
        offers.body.items[1].rank === 2 &&
        offers.body.items[0].score >= offers.body.items[1].score,
      offers.body.items.map((offer) => ({ rank: offer.rank, score: offer.score })),
    );
    check(
      "ranking exposes its factors",
      ["price", "distance", "rating", "eta"].every((key) => typeof offers.body.items[0].factors[key] === "number"),
      offers.body.items[0].factors,
    );

    // Selection is by landed cost, which can differ from score order when a
    // closer shop charges less delivery despite a higher item price.
    const cheapest = [...offers.body.items].sort(
      (a, b) => a.breakdown.totalPaise - b.breakdown.totalPaise,
    )[0];
    await databaseQuery("UPDATE shops SET is_open = false WHERE id = $1", [cheapest.shop.id]);
    const directClosedCheckout = await call("POST", "/orders/checkout", {
      token: customer.token,
      headers: { "idempotency-key": "checkout-direct-closed" },
      body: { offerId: cheapest.id, addressId, paymentMethod: "COD" },
    });
    check("direct offer checkout rejects a closed shop", directClosedCheckout.status === 409, directClosedCheckout);
    const offersAfterFailure = await call("GET", `/bids/${requestId}/offers`, { token: customer.token });
    check(
      "failed direct checkout leaves every offer selectable",
      offersAfterFailure.body.items.length === 2 &&
        offersAfterFailure.body.items.every((offer) => offer.selection.selectable && offer.status !== "SELECTED"),
      offersAfterFailure.body,
    );
    await databaseQuery("UPDATE shops SET is_open = true WHERE id = $1", [cheapest.shop.id]);

    const selected = await call("POST", `/bids/${requestId}/select`, {
      token: customer.token,
      body: { offerId: cheapest.id },
    });
    check("offer selected", selected.status === 200 && selected.body.status === "SELECTED", selected);
    const breakdown = selected.body.breakdown;
    check(
      "landed cost adds up",
      breakdown.itemsTotalPaise + breakdown.deliveryFeePaise + breakdown.platformFeePaise + breakdown.taxPaise ===
        breakdown.totalPaise,
      breakdown,
    );

    // -------------------------------------------------------- checkout
    section("orders");
    const checkoutBody = {
      offerId: cheapest.id,
      addressId,
      recipient: { name: "Meena Recipient", phone: "+91 98765 43210" },
      paymentMethod: "COD",
    };
    const invalidRecipient = await call("POST", "/orders/checkout", {
      token: customer.token,
      headers: { "idempotency-key": "checkout-invalid-recipient" },
      body: { ...checkoutBody, recipient: { name: "", phone: "bad" } },
    });
    check("invalid recipient rejected before checkout", invalidRecipient.status === 400, invalidRecipient);
    await databaseQuery("UPDATE shops SET is_open = false WHERE id = $1", [cheapest.shop.id]);
    const closedOffer = await call("POST", "/orders/checkout", {
      token: customer.token,
      headers: { "idempotency-key": "checkout-closed-offer" },
      body: checkoutBody,
    });
    check("selected offer revalidates closed shop", closedOffer.status === 409 && closedOffer.body.error.code === "shop_unavailable", closedOffer);
    await databaseQuery("UPDATE shops SET is_open = true WHERE id = $1", [cheapest.shop.id]);

    const checkout = await call("POST", "/orders/checkout", {
      token: customer.token,
      headers: { "idempotency-key": "checkout-1" },
      body: checkoutBody,
    });
    check("order created", checkout.status === 201 && checkout.body.code.startsWith("PKM-"), checkout);
    const orderId = checkout.body.id;
    check(
      "offer checkout stores recipient and address snapshots",
      checkout.body.recipient?.name === "Meena Recipient" &&
        checkout.body.recipient?.phone === "+919876543210" &&
        checkout.body.address?.line1 === originalAddress.line1 &&
        Number(checkout.body.address?.lat) === Number(originalAddress.lat),
      { recipient: checkout.body.recipient, address: checkout.body.address },
    );
    check("order totals match the offer", checkout.body.totals.totalPaise === breakdown.totalPaise, checkout.body.totals);
    check("delivery code issued to customer", /^\d{6}$/.test(checkout.body.deliveryCode), checkout.body.deliveryCode);

    const checkoutReplay = await call("POST", "/orders/checkout", {
      token: customer.token,
      headers: { "idempotency-key": "checkout-1" },
      body: checkoutBody,
    });
    check("duplicate checkout replays the first order", checkoutReplay.body.id === orderId, checkoutReplay.body);
    const duplicateOfferWithNewKey = await call("POST", "/orders/checkout", {
      token: customer.token,
      headers: { "idempotency-key": "checkout-same-offer-new-key" },
      body: checkoutBody,
    });
    check(
      "a new idempotency key cannot duplicate an offer order",
      duplicateOfferWithNewKey.status === 409 &&
        duplicateOfferWithNewKey.body.error.code === "offer_already_ordered" &&
        duplicateOfferWithNewKey.body.error.details.orderId === orderId,
      duplicateOfferWithNewKey,
    );
    const offerOrderCount = await databaseQuery("SELECT count(*)::int AS count FROM orders WHERE offer_id = $1", [cheapest.id]);
    check("exactly one order exists for the offer", offerOrderCount.rows[0].count === 1, offerOrderCount.rows);

    const conflictingReplay = await call("POST", "/orders/checkout", {
      token: customer.token,
      headers: { "idempotency-key": "checkout-1" },
      body: { ...checkoutBody, paymentMethod: "UPI" },
    });
    check("idempotency key reuse with a different body is rejected", conflictingReplay.status === 409, conflictingReplay);

    // Fulfilment belongs to whichever shop won the bid, not necessarily the
    // first merchant account.
    const sellerToken = cheapest.shop.id === balajiShop.id ? merchantA.token : merchantB.token;

    // fulfilment: shop side
    for (const status of ["SHOP_ACCEPTED", "PREPARING", "READY_FOR_PICKUP"]) {
      const advanced = await call("PATCH", `/merchant/orders/${orderId}/status`, {
        token: sellerToken,
        body: { status },
      });
      check(`merchant moved order to ${status}`, advanced.status === 200 && advanced.body.status === status, advanced.body);
    }

    const illegal = await call("PATCH", `/merchant/orders/${orderId}/status`, {
      token: sellerToken,
      body: { status: "DELIVERED" },
    });
    check("merchant cannot skip to DELIVERED", illegal.status === 400 || illegal.status === 409, illegal);

    const pickupCode = await call("POST", `/order-codes/${orderId}/pickup/reveal`, { token: sellerToken });
    check("shop can reveal a pickup code", /^\d{6}$/.test(pickupCode.body.code), pickupCode.body);

    const customerPickup = await call("POST", `/order-codes/${orderId}/pickup/reveal`, { token: customer.token });
    check("customer cannot reveal the pickup code", customerPickup.status === 403, customerPickup);

    // delivery: rider side
    await call("PATCH", "/riders/availability", { token: rider.token, body: { isOnline: true } });
    const jobs = await call("GET", "/delivery/jobs", { token: rider.token });
    const job = jobs.body.available.find((entry) => entry.order_id === orderId);
    check("job offered to riders", Boolean(job), jobs.body.available);

    const accepted = await call("POST", `/delivery/jobs/${job.id}/accept`, { token: rider.token });
    check("rider accepted the job", accepted.status === 200, accepted);
    const assignedDetail = await call("GET", `/delivery/jobs/${job.id}`, { token: rider.token });
    check(
      "assigned rider sees recipient and immutable drop details",
      assignedDetail.status === 200 && assignedDetail.body.recipient_name === "Meena Recipient" &&
        assignedDetail.body.drop_line === originalAddress.line1,
      assignedDetail.body,
    );
    const otherRiderDetail = await call("GET", `/delivery/jobs/${job.id}`, { token: otherRider.token });
    check("recipient details denied to unassigned rider", otherRiderDetail.status === 404, otherRiderDetail);

    section("chat locations");
    const riderChatSocket = io(`${HTTP}/rt`, {
      auth: { token: rider.token },
      transports: ["websocket"],
      reconnection: false,
    });
    sockets.push(riderChatSocket);
    await new Promise((resolve, reject) => {
      riderChatSocket.once("connect", resolve);
      riderChatSocket.once("connect_error", reject);
      setTimeout(() => reject(new Error("rider chat socket did not connect")), 8000);
    });
    const locationEventPromise = waitForEvent(riderChatSocket, "order.message.created");
    const locationMessage = await call("POST", `/orders/${orderId}/messages/location`, {
      token: customer.token,
      headers: { "idempotency-key": "location-message-1" },
      body: { lat: 13.04185, lng: 80.23415, label: "Side gate", source: "GOOGLE_MAPS", accuracyM: 8 },
    });
    check(
      "customer sends structured location",
      locationMessage.status === 201 && locationMessage.body.kind === "LOCATION" &&
        locationMessage.body.location.lat === 13.04185 && locationMessage.body.location.label === "Side gate" &&
        locationMessage.body.location.googleMapsUrl.includes("13.041850%2C80.234150"),
      locationMessage,
    );
    const locationEvent = await locationEventPromise;
    check(
      "assigned rider receives structured realtime location",
      locationEvent.orderId === orderId && locationEvent.message.id === locationMessage.body.id &&
        locationEvent.message.kind === "LOCATION" && locationEvent.message.location.googleMapsUrl === locationMessage.body.location.googleMapsUrl,
      locationEvent,
    );
    const locationReplay = await call("POST", `/orders/${orderId}/messages/location`, {
      token: customer.token,
      headers: { "idempotency-key": "location-message-1" },
      body: { lat: 13.04185, lng: 80.23415, label: "Side gate", source: "GOOGLE_MAPS", accuracyM: 8 },
    });
    check("location idempotency replays same message", locationReplay.body.id === locationMessage.body.id, locationReplay);
    const concurrentLocationBody = { lat: 13.04186, lng: 80.23416, label: "Concurrent gate", source: "GPS", accuracyM: 6 };
    const [concurrentA, concurrentB] = await Promise.all([
      call("POST", `/orders/${orderId}/messages/location`, {
        token: customer.token,
        headers: { "idempotency-key": "location-concurrent" },
        body: concurrentLocationBody,
      }),
      call("POST", `/orders/${orderId}/messages/location`, {
        token: customer.token,
        headers: { "idempotency-key": "location-concurrent" },
        body: concurrentLocationBody,
      }),
    ]);
    check(
      "concurrent location retries return one message",
      concurrentA.status === 201 && concurrentB.status === 201 && concurrentA.body.id === concurrentB.body.id,
      { concurrentA, concurrentB },
    );
    const concurrentLocationCount = await databaseQuery(
      "SELECT count(*)::int AS count FROM order_messages WHERE order_id = $1 AND body = 'Concurrent gate'",
      [orderId],
    );
    check("concurrent location retry inserts exactly once", concurrentLocationCount.rows[0].count === 1, concurrentLocationCount.rows);
    const invalidLocation = await call("POST", `/orders/${orderId}/messages/location`, {
      token: customer.token,
      headers: { "idempotency-key": "location-invalid" },
      body: { lat: 99, lng: 80.23415, source: "GPS" },
    });
    check("invalid location coordinates rejected", invalidLocation.status === 400, invalidLocation);
    const blankLocation = await call("POST", `/orders/${orderId}/messages/location`, {
      token: customer.token,
      headers: { "idempotency-key": "location-blank" },
      body: { lat: "", lng: "", source: "GPS" },
    });
    check("blank location coordinates are not coerced to Null Island", blankLocation.status === 400, blankLocation);
    const booleanLocation = await call("POST", `/orders/${orderId}/messages/location`, {
      token: customer.token,
      headers: { "idempotency-key": "location-boolean" },
      body: { lat: true, lng: false, source: "GPS" },
    });
    check("boolean location coordinates rejected", booleanLocation.status === 400, booleanLocation);
    let incompleteLocationSqlCode = null;
    try {
      await databaseQuery(
        "INSERT INTO order_messages (order_id, sender_id, sender_role, kind) VALUES ($1, $2, 'CUSTOMER', 'LOCATION')",
        [orderId, customer.user.id],
      );
    } catch (error) {
      incompleteLocationSqlCode = error.code;
    }
    check("database rejects incomplete LOCATION rows", incompleteLocationSqlCode === "23514", incompleteLocationSqlCode);

    const require = createRequire(import.meta.url);
    const { Db } = require("../dist/db/db.service.js");
    const { Idempotency } = require("../dist/common/idempotency.service.js");
    const atomicDb = new Db({ databaseUrl: DATABASE_URL });
    await atomicDb.onModuleInit();
    try {
      const atomicIdempotency = new Idempotency(atomicDb);
      const atomicBody = { orderId, label: "Atomic rollback" };
      let forcedFailure = false;
      try {
        await atomicIdempotency.run("location-atomic-rollback", customer.user.id, "atomic location test", atomicBody, async () => {
          await atomicDb.query(
            "INSERT INTO order_messages (order_id, sender_id, sender_role, kind, body) VALUES ($1, $2, 'CUSTOMER', 'TEXT', 'Atomic rollback sentinel')",
            [orderId, customer.user.id],
          );
          throw new Error("forced post-mutation failure");
        });
      } catch (error) {
        forcedFailure = error.message === "forced post-mutation failure";
      }
      const rollbackCounts = await databaseQuery(
        `SELECT
          (SELECT count(*)::int FROM order_messages WHERE order_id = $1 AND body = 'Atomic rollback sentinel') AS messages,
          (SELECT count(*)::int FROM idempotency_records WHERE key = 'location-atomic-rollback' AND user_id = $2) AS records`,
        [orderId, customer.user.id],
      );
      check(
        "post-mutation failure rolls back business row and idempotency response",
        forcedFailure && rollbackCounts.rows[0].messages === 0 && rollbackCounts.rows[0].records === 0,
        { forcedFailure, rows: rollbackCounts.rows },
      );
      let recoveryCalls = 0;
      const recovered = await atomicIdempotency.run("location-atomic-rollback", customer.user.id, "atomic location test", atomicBody, async () => {
        recoveryCalls += 1;
        return { status: 201, body: { recovered: true } };
      });
      const recoveredReplay = await atomicIdempotency.run("location-atomic-rollback", customer.user.id, "atomic location test", atomicBody, async () => {
        recoveryCalls += 1;
        return { status: 201, body: { recovered: false } };
      });
      check(
        "rolled-back key retries and replays without pending residue",
        recoveryCalls === 1 && recovered.body.recovered === true && recoveredReplay.body.recovered === true && recoveredReplay.replayed === true,
        { recoveryCalls, recovered, recoveredReplay },
      );
    } finally {
      await atomicDb.onModuleDestroy();
    }

    const foreignLocation = await call("POST", `/orders/${orderId}/messages/location`, {
      token: otherRider.token,
      headers: { "idempotency-key": "location-foreign" },
      body: { lat: 13.04185, lng: 80.23415, source: "GPS" },
    });
    check("unassigned rider cannot send location", foreignLocation.status === 403, foreignLocation);
    const foreignLocationRead = await call("GET", `/orders/${orderId}/messages`, { token: otherRider.token });
    check("unassigned rider cannot read locations", foreignLocationRead.status === 403, foreignLocationRead);
    const participantMessages = await call("GET", `/orders/${orderId}/messages`, { token: customer.token });
    check(
      "participant reads location DTO without audio fields",
      participantMessages.status === 200 && participantMessages.body.messages.some((message) => message.id === locationMessage.body.id && message.location && !message.audioUrl),
      participantMessages.body,
    );
    const directMap = await call("POST", "/locations/resolve", {
      token: customer.token,
      body: { url: "https://www.google.com/maps/search/?api=1&query=13.0418,80.2341&title=Home" },
    });
    check("direct Google map resolves coordinates", directMap.status === 201 && directMap.body.lat === 13.0418 && directMap.body.requiresPin === false, directMap);
    const placeOnlyMap = await call("POST", "/locations/resolve", {
      token: customer.token,
      body: { url: "https://www.google.com/maps/place/T.+Nagar,+Chennai" },
    });
    check("place-only map requests manual pin", placeOnlyMap.status === 201 && placeOnlyMap.body.requiresPin === true, placeOnlyMap);
    const unsafeMap = await call("POST", "/locations/resolve", {
      token: customer.token,
      body: { url: "https://google.com.evil.test/?q=13,80" },
    });
    check("unsafe map host rejected", unsafeMap.status === 400, unsafeMap);

    const doubleAccept = await call("POST", `/delivery/jobs/${job.id}/accept`, { token: rider.token });
    check("second accept is refused", doubleAccept.status === 409, doubleAccept);

    const wrongPickup = await call("POST", `/delivery/jobs/${job.id}/pickup`, {
      token: rider.token,
      body: { otp: "999999" },
    });
    check("wrong pickup OTP refused", wrongPickup.status === 400, wrongPickup);

    const picked = await call("POST", `/delivery/jobs/${job.id}/pickup`, {
      token: rider.token,
      body: { otp: pickupCode.body.code },
    });
    check("pickup recorded with correct OTP", picked.status === 200, picked);

    const started = await call("POST", `/delivery/jobs/${job.id}/start`, { token: rider.token });
    check("rider starts the delivery", started.status === 200 && started.body.status === "HEADING_TO_CUSTOMER", started);

    const deliveryCode = await call("POST", `/order-codes/${orderId}/delivery/reveal`, { token: customer.token });
    check("customer can reveal the delivery code", /^\d{6}$/.test(deliveryCode.body.code), deliveryCode.body);

    await call("POST", "/riders/location", { token: rider.token, body: { lat: 13.0418, lng: 80.2341 } });
    const tracking = await call("GET", `/orders/${orderId}/tracking`, { token: customer.token });
    check("tracking shows rider position after pickup", tracking.body.rider?.lat === 13.0418, tracking.body.rider);

    // POD photo: only allowed on the customer-bound leg
    const wrongRiderPod = await multipart("POST", `/delivery/jobs/${job.id}/pod`, { token: otherRider.token, bytes: validPng });
    check("POD refused for a non-assigned rider", wrongRiderPod.status === 403, wrongRiderPod);
    const podUpload = await multipart("POST", `/delivery/jobs/${job.id}/pod`, { token: rider.token, bytes: validPng });
    check("rider uploads POD photo on the way to the customer", podUpload.status === 200, podUpload);
    const podRead = await binary(`/orders/${orderId}/pod`, customer.token);
    check("customer reads the exact POD bytes", podRead.status === 200 && podRead.bytes.equals(validPng) && podRead.contentType === "image/png", podRead.status);
    const podForeign = await binary(`/orders/${orderId}/pod`, secondCustomer.token);
    check("foreign customer cannot read POD", podForeign.status === 403, podForeign.status);
    const podAnon = await binary(`/orders/${orderId}/pod`);
    check("anonymous cannot read POD", podAnon.status === 401, podAnon.status);

    const delivered = await call("POST", `/delivery/jobs/${job.id}/deliver`, {
      token: rider.token,
      body: { otp: deliveryCode.body.code },
    });
    check("delivery confirmed", delivered.status === 200, delivered);

    const finalOrder = await call("GET", `/orders/${orderId}`, { token: customer.token });
    check("order completed after delivery", finalOrder.body.status === "COMPLETED", finalOrder.body.status);
    check("COD marked paid", finalOrder.body.payment.status === "PAID", finalOrder.body.payment);
    check(
      "timeline records the full lifecycle",
      ["CONFIRMED", "READY_FOR_PICKUP", "PICKED_UP", "DELIVERED", "COMPLETED"].every((status) =>
        finalOrder.body.timeline.some((event) => event.to_status === status),
      ),
      finalOrder.body.timeline.map((event) => event.to_status),
    );

    // --------------------------------------------------------- ledger
    section("settlement");
    const ledger = await call("GET", `/admin/ledger/${orderId}`, { token: admin.token });
    check("three ledger entries posted", ledger.body.length === 3, ledger.body);
    const ledgerTotal = ledger.body.reduce((sum, entry) => sum + entry.amount_paise, 0);
    check("ledger balances against the order total", ledgerTotal === finalOrder.body.totals.totalPaise, {
      ledgerTotal,
      orderTotal: finalOrder.body.totals.totalPaise,
    });
    check(
      "shop, rider and platform are all credited",
      ["SHOP", "RIDER", "PLATFORM"].every((account) => ledger.body.some((entry) => entry.account === account)),
      ledger.body.map((entry) => entry.account),
    );

    const earnings = await call("GET", "/riders/earnings", { token: rider.token });
    check("rider earnings include the delivery", earnings.body.lifetimePaise >= finalOrder.body.riderPayoutPaise, earnings.body);

    const dashboard = await call("GET", "/admin/dashboard", { token: admin.token });
    check("admin dashboard reports GMV", dashboard.body.lifetime.gmvPaise >= finalOrder.body.totals.totalPaise, dashboard.body.lifetime);

    // ------------------------------------------------ fixed price + cancel
    section("fixed price and cancellation");
    const listings = await call("GET", `/shops/${balajiShop.id}/products`);
    let listing = listings.body.find((entry) => entry.stock_qty >= 5);
    check("shop has a listable product", Boolean(listing), listings.body.length);

    const quote = await call("POST", `/shops/${balajiShop.id}/quote`, {
      body: { items: [{ shopProductId: listing.id, quantity: 2 }] },
    });
    check(
      "basket quote matches unit price",
      quote.body.itemsTotalPaise === listing.price_paise * 2,
      quote.body,
    );

    const rejectedCheckoutBody = {
      shopId: balajiShop.id,
      items: [{ shopProductId: listing.id, quantity: 2 }],
      addressId,
    };
    const foreignCheckout = await call("POST", "/orders/checkout", {
      token: secondCustomer.token,
      headers: { "idempotency-key": "checkout-foreign-address" },
      body: rejectedCheckoutBody,
    });
    check("checkout rejects another customer's address", foreignCheckout.status === 400 && foreignCheckout.body.error.code === "invalid_delivery_address", foreignCheckout);
    const missingAddressCheckout = await call("POST", "/orders/checkout", {
      token: customer.token,
      headers: { "idempotency-key": "checkout-missing-address" },
      body: { ...rejectedCheckoutBody, addressId: "00000000-0000-4000-8000-000000000001" },
    });
    check("checkout rejects deleted or missing address", missingAddressCheckout.status === 400, missingAddressCheckout);
    const farAddress = await call("POST", "/customer/addresses", {
      token: secondCustomer.token,
      body: {
        label: "Far",
        line1: "Outside delivery radius",
        area: "Far away",
        city: "Chennai",
        pincode: "600001",
        lat: 12.9,
        lng: 80.1,
      },
    });
    check("second customer has an owned address", farAddress.status === 201, farAddress);
    const unserviceableCheckout = await call("POST", "/orders/checkout", {
      token: secondCustomer.token,
      headers: { "idempotency-key": "checkout-unserviceable-address" },
      body: { ...rejectedCheckoutBody, addressId: farAddress.body.id },
    });
    check("checkout rejects an unserviceable address", unserviceableCheckout.status === 409 && unserviceableCheckout.body.error.code === "address_not_serviceable", unserviceableCheckout);
    const stockAfterRejected = (await call("GET", `/shops/${balajiShop.id}/products`)).body.find(
      (entry) => entry.id === listing.id,
    ).stock_qty;
    check("rejected addresses do not reserve stock", stockAfterRejected === listing.stock_qty, { before: listing.stock_qty, after: stockAfterRejected });
    const secondCustomerOrders = await databaseQuery("SELECT count(*)::int AS count FROM orders WHERE customer_id = $1", [secondCustomer.user.id]);
    check("rejected addresses do not create orders", secondCustomerOrders.rows[0].count === 0, secondCustomerOrders.rows);

    const fixedOrder = await call("POST", "/orders/checkout", {
      token: customer.token,
      headers: { "idempotency-key": "checkout-fixed-1" },
      body: {
        ...rejectedCheckoutBody,
        recipient: { name: "Suresh Recipient", phone: "9123456789" },
      },
    });
    check("fixed-price order created", fixedOrder.status === 201 && fixedOrder.body.mode === "FIXED", fixedOrder);
    check(
      "fixed checkout stores explicit recipient snapshot",
      fixedOrder.body.recipient?.name === "Suresh Recipient" && fixedOrder.body.recipient?.phone === "+919123456789",
      fixedOrder.body.recipient,
    );
    const stockAfterOrder = (await call("GET", `/shops/${balajiShop.id}/products`)).body.find(
      (entry) => entry.id === listing.id,
    ).stock_qty;
    check("stock reserved at checkout", stockAfterOrder === listing.stock_qty - 2, {
      before: listing.stock_qty,
      after: stockAfterOrder,
    });

    const requested = await call("POST", `/orders/${fixedOrder.body.id}/cancel`, {
      token: customer.token,
      body: { reason: "Ordered by mistake" },
    });
    check("customer cancellation is a request", requested.body.status === "CANCELLATION_REQUESTED", requested.body);

    const cancelled = await call("PATCH", `/merchant/orders/${fixedOrder.body.id}/status`, {
      token: merchantA.token,
      body: { status: "CANCELLED", reason: "Customer requested" },
    });
    check("merchant confirms cancellation", cancelled.body.status === "CANCELLED", cancelled.body);

    const stockAfterCancel = (await call("GET", `/shops/${balajiShop.id}/products`)).body.find(
      (entry) => entry.id === listing.id,
    ).stock_qty;
    check("stock restored on cancellation", stockAfterCancel === listing.stock_qty, {
      before: listing.stock_qty,
      after: stockAfterCancel,
    });

    // --------------------------------------------------- UPI stub + demo pay
    section("upi stub and demo payment");
    const upiOrder = await call("POST", "/orders/checkout", {
      token: customer.token,
      headers: { "idempotency-key": "checkout-upi-1" },
      body: {
        shopId: balajiShop.id,
        items: [{ shopProductId: listing.id, quantity: 1 }],
        addressId,
        paymentMethod: "UPI",
      },
    });
    check("upi order starts awaiting payment", upiOrder.status === 201 && upiOrder.body.status === "AWAITING_PAYMENT", upiOrder.body);
    const upiJobsBefore = await call("GET", "/delivery/jobs", { token: rider.token });
    check("no job offered before payment", !upiJobsBefore.body.available.some((entry) => entry.order_id === upiOrder.body.id), upiJobsBefore.body);
    const editedAddress = await call("PATCH", `/customer/addresses/${addressId}`, {
      token: customer.token,
      body: { line1: "Changed after checkout", lat: 13.043 },
    });
    check("saved address can change after checkout", editedAddress.status === 200, editedAddress);
    const paid = await call("POST", `/orders/${upiOrder.body.id}/pay`, { token: customer.token });
    check("demo pay confirms and releases", paid.body.status === "CONFIRMED" && paid.body.payment.status === "PAID", paid.body);
    check(
      "paid finalization retains original delivery snapshot",
      paid.body.address?.line1 === originalAddress.line1 && Number(paid.body.address?.lat) === Number(originalAddress.lat),
      paid.body.address,
    );
    check(
      "self checkout snapshots purchaser profile",
      paid.body.recipient?.name === "Arun Customer" && paid.body.recipient?.phone === "+919000000001",
      paid.body.recipient,
    );
    const upiJobsAfter = await call("GET", "/delivery/jobs", { token: rider.token });
    check("job offered after payment", upiJobsAfter.body.available.some((entry) => entry.order_id === upiOrder.body.id), upiJobsAfter.body);
    const upiJob = upiJobsAfter.body.available.find((entry) => entry.order_id === upiOrder.body.id);
    check(
      "unassigned rider jobs hide exact delivery coordinates",
      upiJob && !("drop_lat" in upiJob) && !("drop_lng" in upiJob),
      upiJob,
    );
    const acceptedUpi = await call("POST", `/delivery/jobs/${upiJob.id}/accept`, { token: otherRider.token });
    check("second rider can accept the paid job", acceptedUpi.status === 200, acceptedUpi);
    const paidJobDetail = await call("GET", `/delivery/jobs/${upiJob.id}`, { token: otherRider.token });
    check(
      "assigned paid job uses snapshot coordinates",
      Number(paidJobDetail.body.drop_lat) === Number(originalAddress.lat) &&
        Number(paidJobDetail.body.drop_lng) === Number(originalAddress.lng),
      paidJobDetail.body,
    );
    const deletedOriginal = await call("DELETE", `/customer/addresses/${addressId}`, { token: customer.token });
    check("used saved address can be deleted", deletedOriginal.status === 200, deletedOriginal);
    for (const [label, historicalOrderId] of [["offer", orderId], ["fixed", fixedOrder.body.id], ["paid", upiOrder.body.id]]) {
      const historical = await call("GET", `/orders/${historicalOrderId}`, { token: customer.token });
      check(
        `${label} order survives address edit and deletion`,
        historical.status === 200 && historical.body.address?.line1 === originalAddress.line1 &&
          Number(historical.body.address?.lat) === Number(originalAddress.lat),
        historical.body.address,
      );
    }
    const profileAfterOrders = await call("GET", "/customer/profile", { token: customer.token });
    check("recipient ordering never renames purchaser", profileAfterOrders.body.displayName === "Arun Customer", profileAfterOrders.body);

    // --------------------------------------------------- KYC onboarding
    section("rider KYC and eligibility");
    const freshRider = await login("+919000000023", "RIDER");
    const freshRiderSocket = io(`${HTTP}/rt`, {
      auth: { token: freshRider.token },
      transports: ["websocket"],
      reconnection: false,
      autoConnect: false,
    });
    sockets.push(freshRiderSocket);
    freshRiderSocket.connect();
    const freshSocketStarted = Date.now();
    while (!freshRiderSocket.connected && Date.now() - freshSocketStarted < 8000) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    check("fresh rider socket connected", freshRiderSocket.connected === true, {
      state: freshRiderSocket.io.engine?.readyState,
      transport: freshRiderSocket.io.engine?.transport?.name,
    });
    const freshRiderOffers = [];
    freshRiderSocket.on("rider.job.offered", (payload) => freshRiderOffers.push(payload));

    const initialRider = await call("GET", "/rider/onboarding", { token: freshRider.token });
    check("new rider starts in DRAFT", initialRider.status === 200 && initialRider.body.kycStatus === "DRAFT" && initialRider.body.testMode === true, initialRider);
    const unapprovedOnline = await call("PATCH", "/riders/availability", { token: freshRider.token, body: { isOnline: true } });
    check("unapproved rider cannot go online", unapprovedOnline.status === 403 && unapprovedOnline.body.error.code === "rider_not_approved", unapprovedOnline);
    const riderDetails = await call("PATCH", "/rider/onboarding", {
      token: freshRider.token,
      body: { displayName: "Test Rider", vehicleType: "BIKE", vehicleRegistration: "TN09AB1234", localAddress: "Fake local address, Chennai" },
    });
    check("rider details saved", riderDetails.status === 200 && riderDetails.body.displayName === "Test Rider", riderDetails);
    const incompleteRider = await call("POST", "/rider/onboarding/submit", { token: freshRider.token });
    check("incomplete rider submission denied", incompleteRider.status === 409 && incompleteRider.body.error.code === "kyc_incomplete", incompleteRider);
    const incompleteRiderApproval = await call("PATCH", `/admin/kyc/riders/${freshRider.user.id}`, {
      token: admin.token,
      body: { status: "APPROVED" },
    });
    check("incomplete rider cannot be admin approved", incompleteRiderApproval.status === 409, incompleteRiderApproval);
    const missingDeclaration = await kycMultipart("PUT", "/rider/onboarding/documents/driving-licence", {
      token: freshRider.token,
      bytes: validPng,
    });
    check("KYC requires explicit fake declaration", missingDeclaration.status === 400 && missingDeclaration.body.error.code === "test_declaration_required", missingDeclaration);
    const invalidDocument = await kycMultipart("PUT", "/rider/onboarding/documents/driving-licence", {
      token: freshRider.token,
      bytes: Buffer.from("not a real document"),
      testDocument: "true",
    });
    check("KYC document signature is validated", invalidDocument.status === 400 && invalidDocument.body.error.code === "invalid_document_content", invalidDocument);

    const riderDocuments = {};
    for (const [type, marker] of [
      ["driving-licence", "FAKE_RIDER_DL_MARKER"],
      ["rc-book", "FAKE_RIDER_RC_MARKER"],
      ["address-proof", "FAKE_RIDER_ADDRESS_MARKER"],
      ["aadhaar", "FAKE_RIDER_AADHAAR_MARKER"],
    ]) {
      const bytes = Buffer.concat([validPng, Buffer.from(marker)]);
      const uploaded = await kycMultipart("PUT", `/rider/onboarding/documents/${type}`, {
        token: freshRider.token,
        bytes,
        testDocument: "true",
      });
      check(`${type} encrypted upload accepted`, uploaded.status === 200 && uploaded.body.isTest === true, uploaded);
      riderDocuments[type] = { id: uploaded.body.id, bytes };
    }
    const encryptedRiderDocuments = await databaseQuery(
      "SELECT document_type, ciphertext FROM kyc_documents WHERE owner_user_id = $1 AND is_current",
      [freshRider.user.id],
    );
    check(
      "rider ciphertext does not contain plaintext markers",
      encryptedRiderDocuments.rowCount === 4 && encryptedRiderDocuments.rows.every((row) => !row.ciphertext.includes("FAKE_RIDER")),
      encryptedRiderDocuments.rows.map((row) => row.document_type),
    );
    const pendingRider = await call("POST", "/rider/onboarding/submit", { token: freshRider.token });
    check("complete rider submitted for review", pendingRider.status === 200 && pendingRider.body.kycStatus === "PENDING", pendingRider);
    const pendingRiderJobs = await call("GET", "/delivery/jobs", { token: freshRider.token });
    check("pending rider receives no available jobs", pendingRiderJobs.status === 200 && pendingRiderJobs.body.available.length === 0, pendingRiderJobs.body);
    const riderAdminDetail = await call("GET", `/admin/kyc/riders/${freshRider.user.id}`, { token: admin.token });
    check("admin sees rider metadata without document bytes", riderAdminDetail.status === 200 && riderAdminDetail.body.documents.length === 4 && !("ciphertext" in riderAdminDetail.body), riderAdminDetail.body);
    const riderDocumentRead = await binary(`/admin/kyc/documents/${riderDocuments["driving-licence"].id}/content`, admin.token);
    check("admin decrypts the exact rider document", riderDocumentRead.status === 200 && riderDocumentRead.bytes.equals(riderDocuments["driving-licence"].bytes) && riderDocumentRead.cacheControl.includes("no-store"), { status: riderDocumentRead.status, cacheControl: riderDocumentRead.cacheControl });
    const originalAuthTag = await databaseQuery("SELECT auth_tag FROM kyc_documents WHERE id = $1", [riderDocuments["driving-licence"].id]);
    await databaseQuery("UPDATE kyc_documents SET auth_tag = $2 WHERE id = $1", [riderDocuments["driving-licence"].id, Buffer.alloc(16)]);
    const tamperedDocumentRead = await binary(`/admin/kyc/documents/${riderDocuments["driving-licence"].id}/content`, admin.token);
    check("tampered GCM tag fails closed", tamperedDocumentRead.status === 400 && tamperedDocumentRead.bytes.toString().includes("document_decrypt_failed"), tamperedDocumentRead.status);
    await databaseQuery("UPDATE kyc_documents SET auth_tag = $2 WHERE id = $1", [riderDocuments["driving-licence"].id, originalAuthTag.rows[0].auth_tag]);
    const restoredDocumentRead = await binary(`/admin/kyc/documents/${riderDocuments["driving-licence"].id}/content`, admin.token);
    check("restored GCM tag recovers exact bytes", restoredDocumentRead.status === 200 && restoredDocumentRead.bytes.equals(riderDocuments["driving-licence"].bytes), restoredDocumentRead.status);
    const applicantDocumentRead = await binary(`/admin/kyc/documents/${riderDocuments["driving-licence"].id}/content`, freshRider.token);
    check("applicant cannot use admin document route", applicantDocumentRead.status === 403, applicantDocumentRead.status);
    const customerDocumentRead = await binary(`/admin/kyc/documents/${riderDocuments["driving-licence"].id}/content`, customer.token);
    check("customer cannot read rider KYC", customerDocumentRead.status === 403, customerDocumentRead.status);

    const rejectedRc = await call("PATCH", `/admin/kyc/documents/${riderDocuments["rc-book"].id}`, {
      token: admin.token,
      body: { status: "REJECTED", note: "Replace the fake RC copy" },
    });
    check("admin rejects one rider document", rejectedRc.status === 200, rejectedRc);
    const rejectedRider = await call("GET", "/rider/onboarding", { token: freshRider.token });
    check("document rejection returns rider to changes required", rejectedRider.body.kycStatus === "REJECTED" && rejectedRider.body.reviewNote.includes("RC"), rejectedRider.body);
    const replacementRcBytes = Buffer.concat([validPng, Buffer.from("FAKE_RIDER_RC_REPLACEMENT")]);
    const replacementRc = await kycMultipart("PUT", "/rider/onboarding/documents/rc-book", {
      token: freshRider.token,
      bytes: replacementRcBytes,
      testDocument: "true",
    });
    check("rejected rider document can be replaced", replacementRc.status === 200, replacementRc);
    const supersededRc = await databaseQuery("SELECT status, is_current FROM kyc_documents WHERE id = $1", [riderDocuments["rc-book"].id]);
    check("replaced document is superseded", supersededRc.rows[0].status === "SUPERSEDED" && supersededRc.rows[0].is_current === false, supersededRc.rows);
    const resubmittedRider = await call("POST", "/rider/onboarding/submit", { token: freshRider.token });
    check("rider resubmits after replacement", resubmittedRider.status === 200 && resubmittedRider.body.kycStatus === "PENDING", resubmittedRider);
    const approvedRider = await call("PATCH", `/admin/kyc/riders/${freshRider.user.id}`, {
      token: admin.token,
      body: { status: "APPROVED" },
    });
    check("admin approves complete rider", approvedRider.status === 200 && approvedRider.body.kycStatus === "APPROVED", approvedRider);
    const lockedRiderEdit = await call("PATCH", "/rider/onboarding", {
      token: freshRider.token,
      body: { displayName: "Should Not Replace" },
    });
    check("approved rider details stay locked", lockedRiderEdit.status === 409, lockedRiderEdit);
    const lockedRiderUpload = await kycMultipart("PUT", "/rider/onboarding/documents/driving-licence", {
      token: freshRider.token,
      bytes: validPng,
      testDocument: "true",
    });
    check("approved rider document cannot be replaced", lockedRiderUpload.status === 409, lockedRiderUpload);
    const approvedOnline = await call("PATCH", "/riders/availability", { token: freshRider.token, body: { isOnline: true } });
    check("approved rider can go online", approvedOnline.status === 200 && approvedOnline.body.is_online === true, approvedOnline);
    const riderAudit = await call("GET", `/admin/kyc/audit?subjectType=RIDER&subjectId=${freshRider.user.id}`, { token: admin.token });
    check("rider review audit is preserved", riderAudit.status === 200 && riderAudit.body.some((entry) => entry.action === "kyc.rider.reviewed"), riderAudit.body);

    // A job created while this rider is offline never reaches its socket or
    // transactional accept path. The next job reaches it after going online.
    const approvedOffline = await call("PATCH", "/riders/availability", { token: freshRider.token, body: { isOnline: false } });
    check("approved rider can go offline", approvedOffline.status === 200, approvedOffline);
    const preApprovalOrder = await call("POST", "/orders/checkout", {
      token: customer.token,
      headers: { "idempotency-key": "kyc-pre-approval-order" },
      body: { shopId: balajiShop.id, items: [{ shopProductId: listing.id, quantity: 1 }], addressId: familyAddress.body.id, paymentMethod: "COD" },
    });
    check("pre-approval test order created", preApprovalOrder.status === 201, preApprovalOrder);
    const preApprovalJob = await databaseQuery("SELECT id FROM delivery_jobs WHERE order_id = $1", [preApprovalOrder.body.id]);
    const preApprovalAccept = await call("POST", `/delivery/jobs/${preApprovalJob.rows[0].id}/accept`, { token: freshRider.token });
    check("approved rider cannot accept an old job while offline", preApprovalAccept.status === 409 && preApprovalAccept.body.error.code === "rider_offline", preApprovalAccept);
    await new Promise((resolve) => setTimeout(resolve, 250));
    check("no pre-approval realtime offer was received", freshRiderOffers.length === 0, freshRiderOffers);
    await call("POST", `/orders/${preApprovalOrder.body.id}/cancel`, { token: customer.token, body: { reason: "KYC test cleanup" } });
    await call("PATCH", `/merchant/orders/${preApprovalOrder.body.id}/status`, { token: merchantA.token, body: { status: "CANCELLED", reason: "KYC test cleanup" } });

    const onlineAgain = await call("PATCH", "/riders/availability", { token: freshRider.token, body: { isOnline: true } });
    check("rider can resume eligible offers", onlineAgain.status === 200, onlineAgain);
    const approvedOfferEvent = waitForEvent(freshRiderSocket, "rider.job.offered");
    const postApprovalOrder = await call("POST", "/orders/checkout", {
      token: customer.token,
      headers: { "idempotency-key": "kyc-post-approval-order" },
      body: { shopId: balajiShop.id, items: [{ shopProductId: listing.id, quantity: 1 }], addressId: familyAddress.body.id, paymentMethod: "COD" },
    });
    check("post-approval test order created", postApprovalOrder.status === 201, postApprovalOrder);
    const approvedOffer = await approvedOfferEvent;
    check("approved online rider receives realtime offer", approvedOffer.orderId === postApprovalOrder.body.id, approvedOffer);
    await call("POST", `/orders/${postApprovalOrder.body.id}/cancel`, { token: customer.token, body: { reason: "KYC test cleanup" } });
    await call("PATCH", `/merchant/orders/${postApprovalOrder.body.id}/status`, { token: merchantA.token, body: { status: "CANCELLED", reason: "KYC test cleanup" } });

    section("merchant and shop KYC");
    const freshMerchant = await login("+919000000015", "MERCHANT");
    const ownerSaved = await call("PATCH", "/merchant/owner", { token: freshMerchant.token, body: { ownerName: "Test Shop Owner" } });
    check("merchant owner profile saved", ownerSaved.status === 200 && ownerSaved.body.ownerName === "Test Shop Owner", ownerSaved);
    const draftShop = await call("POST", "/merchant/shop", {
      token: freshMerchant.token,
      body: {
        name: "Fake KYC Shop",
        description: "Test only",
        phone: "+919876543210",
        addressLine: "1 Fake Shop Street",
        area: "T. Nagar",
        pincode: "600017",
        lat: 13.0418,
        lng: 80.2341,
      },
    });
    check("new shop starts in DRAFT", draftShop.status === 201 && draftShop.body.status === "DRAFT", draftShop);
    const draftShopId = draftShop.body.id;
    const incompleteShopApproval = await call("PATCH", `/admin/shops/${draftShopId}`, {
      token: admin.token,
      body: { status: "APPROVED" },
    });
    check("legacy admin route cannot approve incomplete shop", incompleteShopApproval.status === 409 && incompleteShopApproval.body.error.code === "kyc_incomplete", incompleteShopApproval);
    const draftListing = await call("POST", "/merchant/shop/products", {
      token: freshMerchant.token,
      body: { productId: milk.id, pricePaise: 3000, stockQty: 5 },
    });
    check("inventory drafting works before approval", draftListing.status === 201, draftListing);
    const openDraft = await call("PATCH", `/merchant/shops/${draftShopId}`, { token: freshMerchant.token, body: { isOpen: true } });
    check("draft shop cannot open", openDraft.status === 403, openDraft);
    const publicDraft = await call("GET", `/shops/${draftShopId}`);
    check("draft shop is not public", publicDraft.status === 404, publicDraft);
    const publicDraftListings = await call("GET", `/shops/${draftShopId}/products`);
    check("draft inventory is not public", publicDraftListings.status === 404, publicDraftListings);
    const merchantBidsDraft = await call("GET", "/merchant/bids", { token: freshMerchant.token });
    check("draft shop cannot receive bid inbox", merchantBidsDraft.status === 403, merchantBidsDraft);
    const draftCheckout = await call("POST", "/orders/checkout", {
      token: customer.token,
      headers: { "idempotency-key": "kyc-draft-shop-checkout" },
      body: { shopId: draftShopId, items: [{ shopProductId: draftListing.body.id, quantity: 1 }], addressId: familyAddress.body.id },
    });
    check("draft shop cannot accept checkout", draftCheckout.status === 409 && draftCheckout.body.error.code === "shop_unavailable", draftCheckout);
    const incompleteShopSubmit = await call("POST", `/merchant/shops/${draftShopId}/submit`, { token: freshMerchant.token });
    check("incomplete shop submission denied", incompleteShopSubmit.status === 409, incompleteShopSubmit);

    const merchantAadhaarBytes = Buffer.from("%PDF-1.4\nFAKE_MERCHANT_AADHAAR_MARKER");
    const merchantAadhaar = await kycMultipart("PUT", "/merchant/onboarding/aadhaar", {
      token: freshMerchant.token,
      bytes: merchantAadhaarBytes,
      mime: "application/pdf",
      testDocument: "true",
    });
    check("merchant uploads one owner Aadhaar", merchantAadhaar.status === 200 && merchantAadhaar.body.isTest === true, merchantAadhaar);
    const shopPhotoBytes = Buffer.concat([validPng, Buffer.from("FAKE_SHOP_PHOTO_MARKER")]);
    const shopPhoto = await kycMultipart("PUT", `/merchant/shops/${draftShopId}/photo`, {
      token: freshMerchant.token,
      bytes: shopPhotoBytes,
      testDocument: "true",
    });
    check("shop photo uploads privately", shopPhoto.status === 200 && shopPhoto.body.shops[0].hasPhoto === true, shopPhoto);
    const pendingShopPhoto = await binary(`/shops/${draftShopId}/photo`);
    check("pending shop photo is not public", pendingShopPhoto.status === 404, pendingShopPhoto.status);
    const ownerShopPhoto = await binary(`/merchant/shops/${draftShopId}/photo`, freshMerchant.token);
    check("owner can privately preview shop photo", ownerShopPhoto.status === 200 && ownerShopPhoto.bytes.equals(shopPhotoBytes), ownerShopPhoto.status);
    const pendingShop = await call("POST", `/merchant/shops/${draftShopId}/submit`, { token: freshMerchant.token });
    check("complete shop submitted for review", pendingShop.status === 200 && pendingShop.body.shops[0].status === "PENDING", pendingShop);
    const encryptedMerchantDocument = await databaseQuery("SELECT ciphertext FROM kyc_documents WHERE id = $1", [merchantAadhaar.body.id]);
    check("merchant Aadhaar is encrypted", !encryptedMerchantDocument.rows[0].ciphertext.includes("FAKE_MERCHANT"), "ciphertext marker absent");
    const merchantDocumentRead = await binary(`/admin/kyc/documents/${merchantAadhaar.body.id}/content`, admin.token);
    check("admin decrypts exact merchant Aadhaar", merchantDocumentRead.status === 200 && merchantDocumentRead.bytes.equals(merchantAadhaarBytes), merchantDocumentRead.status);
    const rejectedAadhaar = await call("PATCH", `/admin/kyc/documents/${merchantAadhaar.body.id}`, {
      token: admin.token,
      body: { status: "REJECTED", note: "Replace the fake Aadhaar PDF" },
    });
    check("admin rejects merchant Aadhaar", rejectedAadhaar.status === 200, rejectedAadhaar);
    const rejectedShop = await call("GET", "/merchant/onboarding", { token: freshMerchant.token });
    check("Aadhaar rejection rejects pending shop", rejectedShop.body.shops[0].status === "REJECTED", rejectedShop.body);
    const replacementAadhaarBytes = Buffer.from("%PDF-1.4\nFAKE_MERCHANT_AADHAAR_REPLACEMENT");
    const replacementAadhaar = await kycMultipart("PUT", "/merchant/onboarding/aadhaar", {
      token: freshMerchant.token,
      bytes: replacementAadhaarBytes,
      mime: "application/pdf",
      testDocument: "true",
    });
    check("merchant replaces rejected Aadhaar", replacementAadhaar.status === 200, replacementAadhaar);
    const resubmittedShop = await call("POST", `/merchant/shops/${draftShopId}/submit`, { token: freshMerchant.token });
    check("shop resubmits with replacement", resubmittedShop.status === 200 && resubmittedShop.body.shops[0].status === "PENDING", resubmittedShop);
    const approvedShop = await call("PATCH", `/admin/kyc/shops/${draftShopId}`, {
      token: admin.token,
      body: { status: "APPROVED" },
    });
    check("admin approves complete shop", approvedShop.status === 200 && approvedShop.body.status === "APPROVED", approvedShop);
    const lockedShopPhoto = await kycMultipart("PUT", `/merchant/shops/${draftShopId}/photo`, {
      token: freshMerchant.token,
      bytes: validPng,
      testDocument: "true",
    });
    check("approved shop photo cannot be replaced", lockedShopPhoto.status === 409, lockedShopPhoto);
    const publicApprovedShop = await call("GET", `/shops/${draftShopId}`);
    check("approved shop becomes public with photo URL", publicApprovedShop.status === 200 && publicApprovedShop.body.photoUrl === `/shops/${draftShopId}/photo`, publicApprovedShop.body);
    const publicApprovedPhoto = await binary(`/shops/${draftShopId}/photo`);
    check("approved shop photo is publicly readable", publicApprovedPhoto.status === 200 && publicApprovedPhoto.bytes.equals(shopPhotoBytes), publicApprovedPhoto.status);
    const openedShop = await call("PATCH", `/merchant/shops/${draftShopId}`, { token: freshMerchant.token, body: { isOpen: true } });
    check("approved shop can open", openedShop.status === 200 && openedShop.body.isOpen === true, openedShop);
    const shopAudit = await call("GET", `/admin/kyc/audit?subjectType=SHOP&subjectId=${draftShopId}`, { token: admin.token });
    check("shop review audit is preserved", shopAudit.status === 200 && shopAudit.body.some((entry) => entry.action === "kyc.shop.reviewed"), shopAudit.body);

    // -------------------------------------- rider availability and tracking
    section("rider availability and tracking");
    const shopCoords = (await databaseQuery("SELECT lat, lng FROM shops WHERE id = $1", [balajiShop.id])).rows[0];
    const shopLat = Number(shopCoords.lat);
    const shopLng = Number(shopCoords.lng);

    const anonCount = await call("GET", `/discovery/riders/count?shopId=${balajiShop.id}`);
    check("rider count requires authentication", anonCount.status === 401, anonCount);
    const anonList = await call("GET", `/discovery/riders?lat=${shopLat}&lng=${shopLng}`);
    check("rider list requires authentication", anonList.status === 401, anonList);
    const badShop = await call("GET", "/discovery/riders/count?shopId=not-a-uuid", { token: customer.token });
    check("count rejects invalid shopId", badShop.status === 400, badShop);
    const unknownShop = await call("GET", "/discovery/riders/count?shopId=00000000-0000-4000-8000-000000000009", { token: customer.token });
    check("count 404 for unknown shop", unknownShop.status === 404, unknownShop);

    await call("PATCH", "/riders/availability", { token: rider.token, body: { isOnline: true } });
    await call("PATCH", "/riders/availability", { token: otherRider.token, body: { isOnline: false } });
    await call("POST", "/riders/location", { token: rider.token, body: { lat: shopLat + 0.002, lng: shopLng + 0.002 } });

    const countDefault = await call("GET", `/discovery/riders/count?shopId=${balajiShop.id}`, { token: customer.token });
    check("count defaults to 2 km radius", countDefault.status === 200 && countDefault.body.radiusM === 2000, countDefault.body);
    check(
      "free online approved rider counted as available",
      countDefault.body.onlineCount === 1 && countDefault.body.availableCount === 1,
      countDefault.body,
    );
    const countClamped = await call("GET", `/discovery/riders/count?shopId=${balajiShop.id}&radiusM=1`, { token: customer.token });
    check("count radius clamps to 100 m", countClamped.body.radiusM === 100, countClamped.body);
    const countFar = await call("GET", `/discovery/riders/count?shopId=${balajiShop.id}&radiusM=100`, { token: customer.token });
    check("100 m radius excludes rider ~300 m away", countFar.body.onlineCount === 0 && countFar.body.availableCount === 0, countFar.body);

    const riderList = await call("GET", `/discovery/riders?lat=${shopLat}&lng=${shopLng}&radiusM=2000`, { token: customer.token });
    check(
      "nearby riders list returns the online rider as free",
      riderList.status === 200 && riderList.body.items.length === 1 && riderList.body.items[0].busy === false,
      riderList.body,
    );
    check(
      "rider list leaks no coordinates or user ids",
      riderList.body.items.every((entry) => !("lat" in entry) && !("lng" in entry) && !("userId" in entry) && !("user_id" in entry)),
      riderList.body.items,
    );
    check(
      "rider distance is banded to 500 m",
      riderList.body.items.every((entry) => entry.distanceBandM % 500 === 0),
      riderList.body.items.map((entry) => entry.distanceBandM),
    );
    const merchantList = await call("GET", `/discovery/riders?lat=${shopLat}&lng=${shopLng}`, { token: merchantA.token });
    check("merchants can list nearby riders", merchantList.status === 200 && merchantList.body.items.length === 1, merchantList.status);
    const riderRoleList = await call("GET", `/discovery/riders?lat=${shopLat}&lng=${shopLng}`, { token: rider.token });
    check("riders cannot list nearby riders", riderRoleList.status === 403, riderRoleList.status);

    const visMe = await call("GET", "/auth/me", { token: customer.token });
    const visAddressId = visMe.body.addresses[0].id;
    const visOrder = await call("POST", "/orders/checkout", {
      token: customer.token,
      headers: { "idempotency-key": "checkout-rider-vis" },
      body: { shopId: balajiShop.id, items: [{ shopProductId: listing.id, quantity: 1 }], addressId: visAddressId },
    });
    check("visibility test order created", visOrder.status === 201, visOrder);
    const visOrderId = visOrder.body.id;

    const preAcceptTracking = await call("GET", `/orders/${visOrderId}/tracking`, { token: customer.token });
    check(
      "no rider pin before acceptance",
      preAcceptTracking.status === 200 && preAcceptTracking.body.rider === null,
      preAcceptTracking.body.rider,
    );

    for (const status of ["SHOP_ACCEPTED", "PREPARING", "READY_FOR_PICKUP"]) {
      await call("PATCH", `/merchant/orders/${visOrderId}/status`, { token: merchantA.token, body: { status } });
    }
    const visJobs = await call("GET", "/delivery/jobs", { token: rider.token });
    const visJob = visJobs.body.available.find((entry) => entry.order_id === visOrderId);
    check("job offered for visibility order", Boolean(visJob), visJobs.body.available.length);
    const visAccept = await call("POST", `/delivery/jobs/${visJob.id}/accept`, { token: rider.token });
    check("rider accepted visibility job (heading to shop)", visAccept.status === 200, visAccept);

    const countBusy = await call("GET", `/discovery/riders/count?shopId=${balajiShop.id}`, { token: customer.token });
    check(
      "busy rider still online but not available",
      countBusy.body.onlineCount === 1 && countBusy.body.availableCount === 0,
      countBusy.body,
    );
    const listBusy = await call("GET", `/discovery/riders?lat=${shopLat}&lng=${shopLng}`, { token: customer.token });
    check("list marks the busy rider", listBusy.body.items[0]?.busy === true, listBusy.body.items);

    const visTracking = await call("GET", `/orders/${visOrderId}/tracking`, { token: customer.token });
    check(
      "customer sees rider pin on the shop-bound leg",
      visTracking.status === 200 && visTracking.body.rider?.lat != null && visTracking.body.rider?.lng != null &&
        visTracking.body.rider?.job_status === "HEADING_TO_SHOP",
      visTracking.body.rider,
    );
    const merchantTracking = await call("GET", `/orders/${visOrderId}/tracking`, { token: merchantA.token });
    check(
      "shop owner sees the rider pin on their order",
      merchantTracking.status === 200 && merchantTracking.body.rider?.lat != null,
      merchantTracking.body.rider,
    );
    const foreignTracking = await call("GET", `/orders/${visOrderId}/tracking`, { token: secondCustomer.token });
    check("foreign customer denied tracking", foreignTracking.status === 403, foreignTracking.status);

    const customerSocket = io(`${HTTP}/rt`, {
      auth: { token: customer.token },
      transports: ["websocket"],
      reconnection: false,
    });
    const merchantSocket = io(`${HTTP}/rt`, {
      auth: { token: merchantA.token },
      transports: ["websocket"],
      reconnection: false,
    });
    sockets.push(customerSocket, merchantSocket);
    await Promise.all([
      new Promise((resolve, reject) => {
        customerSocket.once("connect", resolve);
        customerSocket.once("connect_error", reject);
        setTimeout(() => reject(new Error("customer socket did not connect")), 8000);
      }),
      new Promise((resolve, reject) => {
        merchantSocket.once("connect", resolve);
        merchantSocket.once("connect_error", reject);
        setTimeout(() => reject(new Error("merchant socket did not connect")), 8000);
      }),
    ]);
    const customerLocPromise = waitForEvent(customerSocket, "rider.location.updated");
    const merchantLocPromise = waitForEvent(merchantSocket, "rider.location.updated");
    await call("POST", "/riders/location", { token: rider.token, body: { lat: shopLat + 0.003, lng: shopLng } });
    const customerLoc = await customerLocPromise;
    check(
      "customer receives live location on the shop-bound leg",
      customerLoc.orderId === visOrderId && typeof customerLoc.lat === "number",
      customerLoc,
    );
    const merchantLoc = await merchantLocPromise;
    check("shop owner receives live location on the shop-bound leg", merchantLoc.orderId === visOrderId, merchantLoc);

    // ------------------------------------- wave 2: search, reviews, issues, support
    section("wave 2 — search, reviews, issues, support");

    const earlyPod = await multipart("POST", `/delivery/jobs/${visJob.id}/pod`, { token: rider.token, bytes: validPng });
    check("POD refused before the customer-bound leg", earlyPod.status === 409, earlyPod);

    const seedProduct = (await databaseQuery("SELECT name FROM products WHERE is_active ORDER BY name LIMIT 1")).rows[0].name;
    const term = seedProduct.slice(0, 3);
    const suggest = await call("GET", `/catalog/autosuggest?q=${encodeURIComponent(term)}`);
    check("autosuggest returns matching products", suggest.status === 200 && suggest.body.products.some((entry) => entry.name.toLowerCase().includes(term.toLowerCase())), suggest.body.products?.length);
    check("autosuggest returns matching shops", Array.isArray(suggest.body.shops), suggest.body.shops?.length);
    const emptySuggest = await call("GET", "/catalog/autosuggest?q=");
    check("empty autosuggest query returns empty lists", emptySuggest.body.products.length === 0 && emptySuggest.body.shops.length === 0, emptySuggest.body);
    const priceFiltered = await call("GET", `/catalog/products?q=${encodeURIComponent(term)}&minPricePaise=99999999`);
    check("price floor filter excludes everything above it", priceFiltered.status === 200 && priceFiltered.body.items.length === 0, priceFiltered.body.items?.length);
    const priceOpen = await call("GET", `/catalog/products?q=${encodeURIComponent(term)}&maxPricePaise=99999999`);
    check("price ceiling filter keeps results", priceOpen.status === 200 && priceOpen.body.items.length >= 1, priceOpen.body.items?.length);

    const orderShopRow = (await databaseQuery("SELECT shop_id FROM orders WHERE id = $1", [orderId])).rows[0];
    const shopOwner = (await databaseQuery("SELECT owner_user_id FROM shops WHERE id = $1", [orderShopRow.shop_id])).rows[0].owner_user_id;
    const ownerToken = shopOwner === merchantA.user.id ? merchantA.token : merchantB.token;

    const reviewsBefore = await call("GET", `/shops/${orderShopRow.shop_id}/reviews`);
    const hadReview = reviewsBefore.status === 200 && reviewsBefore.body.some((entry) => entry.orderCode === finalOrder.body.code);
    const customerReview = await call("PUT", `/orders/${orderId}/feedback`, {
      token: customer.token,
      body: { targetRole: "SHOP", rating: 5, comment: "Fresh and on time" },
    });
    check("customer submits a review on the delivered order", customerReview.status === 200, customerReview);
    const pendingList = await call("GET", "/admin/feedback?status=PENDING", { token: admin.token });
    const pending = pendingList.body.find((entry) => entry.orderId === orderId && entry.targetRole === "SHOP");
    check("review starts pending moderation", Boolean(pending), pendingList.body.length);
    const approved = await call("PATCH", `/admin/feedback/${pending.id}`, { token: admin.token, body: { status: "APPROVED" } });
    check("admin approves the review", approved.status === 200, approved);
    const reviewsAfter = await call("GET", `/shops/${orderShopRow.shop_id}/reviews`);
    const publicReview = reviewsAfter.body.find((entry) => entry.orderCode === finalOrder.body.code);
    check("public shop reviews show a verified badge", publicReview?.verified === true && publicReview?.rating === 5, publicReview);
    check("review moderation state is not leaked as unverified", reviewsAfter.body.every((entry) => entry.verified === true), reviewsAfter.body.length);
    const anonReviews = await call("GET", `/shops/${orderShopRow.shop_id}/reviews`);
    check("shop reviews are public", anonReviews.status === 200, anonReviews.status);

    const badIssueType = await call("POST", `/orders/${orderId}/issue`, { token: customer.token, body: { type: "NOPE", description: "x" } });
    check("invalid issue type rejected", badIssueType.status === 400, badIssueType);
    const earlyIssue = await call("POST", `/orders/${visOrderId}/issue`, { token: customer.token, body: { type: "LATE", description: "not delivered yet" } });
    check("issue refused on an undelivered order", earlyIssue.status === 409, earlyIssue);
    const foreignIssue = await call("POST", `/orders/${orderId}/issue`, { token: secondCustomer.token, body: { type: "LATE", description: "x" } });
    check("foreign customer cannot open an issue", foreignIssue.status === 403, foreignIssue);
    const issue = await call("POST", `/orders/${orderId}/issue`, {
      token: customer.token,
      body: { type: "DAMAGED", description: "One item arrived crushed" },
    });
    check("customer opens an issue on the delivered order", issue.status === 201 && issue.body.status === "OPEN", issue);
    const dupIssue = await call("POST", `/orders/${orderId}/issue`, { token: customer.token, body: { type: "OTHER", description: "again" } });
    check("duplicate issue refused", dupIssue.status === 409, dupIssue);
    const paymentRow = (await databaseQuery("SELECT amount_paise FROM payments WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1", [orderId])).rows[0];
    const hugeRefund = await call("PATCH", `/issues/${issue.body.id}`, {
      token: ownerToken,
      body: { status: "RESOLVED", refundPaise: 99_999_999, note: "Full refund" },
    });
    check("issue resolved by the shop owner", hugeRefund.status === 200 && hugeRefund.body.status === "RESOLVED", hugeRefund);
    check("refund is capped at the paid amount", hugeRefund.body.refundPaise === paymentRow.amount_paise, hugeRefund.body.refundPaise);
    const refundDb = (await databaseQuery("SELECT refunded_paise FROM payments WHERE order_id = $1 ORDER BY created_at DESC LIMIT 1", [orderId])).rows[0];
    check("refund recorded on the payment row", refundDb.refunded_paise === paymentRow.amount_paise, refundDb);
    const refundLedger = (await databaseQuery("SELECT account, kind, amount_paise FROM ledger_entries WHERE order_id = $1 AND kind LIKE 'REFUND%' ORDER BY kind", [orderId])).rows;
    check("refund posts customer credit + shop debit", refundLedger.length === 2 && refundLedger.every((entry) => entry.amount_paise === paymentRow.amount_paise), refundLedger);
    const illegalIssue = await call("PATCH", `/issues/${issue.body.id}`, { token: ownerToken, body: { status: "OPEN" } });
    check("terminal issue cannot reopen", illegalIssue.status === 409, illegalIssue);
    const issueRead = await call("GET", `/orders/${orderId}/issue`, { token: customer.token });
    check("customer reads back the issue with refund", issueRead.body.issue?.refundPaise === paymentRow.amount_paise, issueRead.body.issue);

    const anonTicket = await call("POST", "/support/tickets", { body: { subject: "x", message: "y" } });
    check("support ticket requires auth", anonTicket.status === 401, anonTicket);
    const ticket = await call("POST", "/support/tickets", {
      token: customer.token,
      body: { subject: "Where is my refund?", message: "Order " + finalOrder.body.code },
    });
    check("customer opens a support ticket", ticket.status === 201 && ticket.body.ticket.status === "OPEN", ticket);
    const supportInbox = await call("GET", "/support/inbox", { token: admin.token });
    const inboxEntry = supportInbox.body.find((entry) => entry.id === ticket.body.ticket.id);
    check("admin inbox lists the ticket with unread count", Boolean(inboxEntry) && inboxEntry.unread === 1, inboxEntry);
    const foreignTicket = await call("GET", `/support/tickets/${ticket.body.ticket.id}`, { token: secondCustomer.token });
    check("foreign user cannot read the ticket", foreignTicket.status === 403, foreignTicket.status);
    const adminReply = await call("POST", `/support/tickets/${ticket.body.ticket.id}/messages`, {
      token: admin.token,
      body: { body: "Refund issued to your wallet/original method." },
    });
    check("admin replies to the ticket", adminReply.status === 201, adminReply);
    const thread = await call("GET", `/support/tickets/${ticket.body.ticket.id}`, { token: customer.token });
    check("customer sees the full thread", thread.body.messages.length === 2, thread.body.messages?.length);
    const myTickets = await call("GET", "/support/tickets", { token: customer.token });
    check("customer lists own tickets with admin unread", myTickets.body.some((entry) => entry.id === ticket.body.ticket.id && entry.unread === 1), myTickets.body);
    const nonAdminStatus = await call("PATCH", `/support/tickets/${ticket.body.ticket.id}/status`, { token: secondCustomer.token, body: { status: "RESOLVED" } });
    check("non-admin cannot change ticket status", nonAdminStatus.status === 403, nonAdminStatus.status);
    const adminResolve = await call("PATCH", `/support/tickets/${ticket.body.ticket.id}/status`, { token: admin.token, body: { status: "RESOLVED" } });
    check("admin resolves the ticket", adminResolve.status === 200 && adminResolve.body.status === "RESOLVED", adminResolve);
    const ownerClose = await call("PATCH", `/support/tickets/${ticket.body.ticket.id}/status`, { token: customer.token, body: { status: "CLOSED" } });
    check("owner can close their own ticket", ownerClose.status === 200 && ownerClose.body.status === "CLOSED", ownerClose);
    const adminInboxForbidden = await call("GET", "/support/inbox", { token: customer.token });
    check("inbox is admin-only", adminInboxForbidden.status === 403, adminInboxForbidden.status);

    section("wave 3 — wallet, coupons, referral, reorder, favorites, slots, scheduled, tip, analytics, insights");

    // Earlier sections consumed stock and churned the address book; refresh both.
    await databaseQuery("UPDATE shop_products SET stock_qty = 500");
    const meNow = await call("GET", "/auth/me", { token: customer.token });
    const wave3AddressId = meNow.body.addresses[0].id;

    const anonWallet = await call("GET", "/wallet");
    check("wallet requires auth", anonWallet.status === 401, anonWallet.status);
    const walletBefore = await call("GET", "/wallet", { token: customer.token });
    check("wallet starts readable with integer paise", walletBefore.status === 200 && Number.isInteger(walletBefore.body.balancePaise), walletBefore.body);
    const badTopup = await call("POST", "/wallet/topup", { token: customer.token, body: { amountPaise: 50 } });
    check("tiny top-up rejected", badTopup.status === 400, badTopup);
    const topup = await call("POST", "/wallet/topup", { token: customer.token, body: { amountPaise: 100_000 } });
    check("dev top-up credits the wallet", topup.status === 201 && topup.body.balancePaise === 100_000, topup.body.balancePaise);

    const couponsForbidden = await call("GET", "/admin/coupons", { token: customer.token });
    check("coupon admin is admin-only", couponsForbidden.status === 403, couponsForbidden.status);
    const coupon = await call("POST", "/admin/coupons", {
      token: admin.token,
      body: { code: "TEST20", kind: "PERCENT", value: 2000, minOrderPaise: 0, maxDiscountPaise: 10_000 },
    });
    check("admin creates a coupon", coupon.status === 201 && coupon.body.code === "TEST20", coupon);
    const dupCoupon = await call("POST", "/admin/coupons", {
      token: admin.token,
      body: { code: "TEST20", kind: "FLAT", value: 100 },
    });
    check("duplicate coupon code refused", dupCoupon.status === 409, dupCoupon.status);
    const seededCoupons = await call("GET", "/admin/coupons", { token: admin.token });
    check("launch coupons seeded by migration", seededCoupons.body.some((entry) => entry.code === "WELCOME10"), seededCoupons.body.map((entry) => entry.code));

    const badCouponCheckout = await call("POST", "/orders/checkout", {
      token: customer.token,
      headers: { "idempotency-key": "wave3-bad-coupon" },
      body: { shopId: balajiShop.id, items: [{ shopProductId: listing.id, quantity: 1 }], addressId: wave3AddressId, couponCode: "NOPE" },
    });
    check("unknown coupon rejected at checkout", badCouponCheckout.status === 404, { status: badCouponCheckout.status, body: badCouponCheckout.body });
    const couponCheckout = await call("POST", "/orders/checkout", {
      token: customer.token,
      headers: { "idempotency-key": "wave3-coupon" },
      body: { shopId: balajiShop.id, items: [{ shopProductId: listing.id, quantity: 2 }], addressId: wave3AddressId, paymentMethod: "COD", couponCode: "test20" },
    });
    check("checkout applies a coupon (case-insensitive)", couponCheckout.status === 201, { status: couponCheckout.status, body: couponCheckout.body });
    const expectedDiscount = Math.min(Math.floor((couponCheckout.body.totals?.itemsTotalPaise ?? 0) * 2000 / 10_000), 10_000);
    check("coupon discount math matches domain rule", couponCheckout.body.totals?.discountPaise === expectedDiscount, couponCheckout.body.totals);
    check("coupon code recorded on the order", couponCheckout.body.couponCode === "TEST20", couponCheckout.body.couponCode);

    const walletCheckout = await call("POST", "/orders/checkout", {
      token: customer.token,
      headers: { "idempotency-key": "wave3-wallet" },
      body: {
        shopId: balajiShop.id,
        items: [{ shopProductId: listing.id, quantity: 1 }],
        addressId: wave3AddressId,
        paymentMethod: "COD",
        walletPaise: 100_000,
        tipPaise: 500,
      },
    });
    check("wallet-covered checkout is paid instantly", walletCheckout.status === 201 && walletCheckout.body.paymentStatus === "PAID", { status: walletCheckout.status, body: walletCheckout.body });
    const walletAfter = await call("GET", "/wallet", { token: customer.token });
    const walletOrderRow = (await databaseQuery(
      "SELECT o.total_paise, o.tip_paise, p.provider, p.amount_paise FROM orders o JOIN payments p ON p.order_id = o.id WHERE o.id = $1",
      [walletCheckout.body.id ?? "00000000-0000-4000-8000-000000000000"],
    )).rows[0] ?? { total_paise: 0, tip_paise: 0, provider: null, amount_paise: null };
    check(
      "wallet debited exactly the payable amount (order + tip) and provider sees zero",
      walletAfter.body.balancePaise === 100_000 - walletOrderRow.total_paise - walletOrderRow.tip_paise && walletOrderRow.provider === "wallet" && walletOrderRow.amount_paise === 0,
      { balance: walletAfter.body.balancePaise, row: walletOrderRow },
    );
    check("tip recorded on the order", walletOrderRow.tip_paise === 500, walletOrderRow.tip_paise);
    const walletTx = (await databaseQuery("SELECT type, amount_paise, reason FROM wallet_transactions WHERE order_id = $1", [walletCheckout.body.id ?? "00000000-0000-4000-8000-000000000000"])).rows;
    check("wallet debit is journaled", walletTx.length === 1 && walletTx[0].type === "DEBIT" && walletTx[0].reason === "ORDER_PAYMENT", walletTx);
    const hugeTip = await call("POST", "/orders/checkout", {
      token: customer.token,
      headers: { "idempotency-key": "wave3-huge-tip" },
      body: { shopId: balajiShop.id, items: [{ shopProductId: listing.id, quantity: 1 }], addressId: wave3AddressId, paymentMethod: "COD", tipPaise: 999_999_999 },
    });
    const hugeTipRow = (await databaseQuery("SELECT tip_paise FROM orders WHERE id = $1", [hugeTip.body.id ?? "00000000-0000-4000-8000-000000000000"])).rows[0] ?? { tip_paise: -1 };
    check("tip is clamped to the configured maximum", hugeTip.status === 201 && hugeTipRow.tip_paise === 100_000, { status: hugeTip.status, tip: hugeTipRow.tip_paise });

    const tooSoon = new Date(Date.now() + 10 * 60_000).toISOString();
    const soonCheckout = await call("POST", "/orders/checkout", {
      token: customer.token,
      headers: { "idempotency-key": "wave3-too-soon" },
      body: { shopId: balajiShop.id, items: [{ shopProductId: listing.id, quantity: 1 }], addressId: wave3AddressId, scheduledFor: tooSoon },
    });
    check("scheduling inside 30 minutes refused", soonCheckout.status === 400 && soonCheckout.body.error?.code === "scheduled_window", soonCheckout);
    const later = new Date(Date.now() + 2 * 3_600_000).toISOString();
    const scheduledCheckout = await call("POST", "/orders/checkout", {
      token: customer.token,
      headers: { "idempotency-key": "wave3-scheduled" },
      body: { shopId: balajiShop.id, items: [{ shopProductId: listing.id, quantity: 1 }], addressId: wave3AddressId, paymentMethod: "COD", scheduledFor: later },
    });
    check("scheduled order is confirmed for later", scheduledCheckout.status === 201 && scheduledCheckout.body.scheduledFor === later, { status: scheduledCheckout.status, scheduledFor: scheduledCheckout.body.scheduledFor });
    const scheduledJobs = (await databaseQuery("SELECT count(*)::text AS c FROM delivery_jobs WHERE order_id = $1", [scheduledCheckout.body.id ?? "00000000-0000-4000-8000-000000000000"])).rows[0].c;
    check("scheduled order waits for the sweeper (no job yet)", Number(scheduledJobs) === 0, scheduledJobs);

    const reordered = await call("POST", `/orders/${orderId}/reorder`, { token: customer.token });
    check("one-tap reorder clones the basket", reordered.status === 201 && reordered.body.id !== orderId && (reordered.body.items?.length ?? 0) > 0, { status: reordered.status, items: reordered.body.items?.length });
    const foreignReorder = await call("POST", `/orders/${orderId}/reorder`, { token: secondCustomer.token });
    check("reorder is owner-only", foreignReorder.status === 404, foreignReorder.status);

    const anonFav = await call("POST", `/favorites/${balajiShop.id}`);
    check("favorites require auth", anonFav.status === 401, anonFav.status);
    const favAdd = await call("POST", `/favorites/${balajiShop.id}`, { token: customer.token });
    check("shop favorited", favAdd.status === 201 && favAdd.body.favorited === true, favAdd.body);
    const favList = await call("GET", "/favorites", { token: customer.token });
    check("favorites list includes the shop", favList.body.some((entry) => entry.shopId === balajiShop.id), favList.body.length);
    const favRemove = await call("DELETE", `/favorites/${balajiShop.id}`, { token: customer.token });
    check("favorite removed", favRemove.status === 200 && favRemove.body.favorited === false, favRemove.body);
    const favEmpty = await call("GET", "/favorites", { token: customer.token });
    check("favorites list is empty again", favEmpty.body.length === 0, favEmpty.body.length);

    const slot = await call("POST", "/merchant/slots", {
      token: merchantA.token,
      body: { startMinute: 600, endMinute: 660, capacity: 1 },
    });
    check("merchant creates a delivery slot", slot.status === 201 && slot.body.capacity === 1, slot);
    const publicSlots = await call("GET", `/shops/${balajiShop.id}/slots`);
    check("slots are public with remaining capacity", publicSlots.status === 200 && publicSlots.body.some((entry) => entry.id === slot.body.id && entry.remaining === 1), publicSlots.body);
    const noSlotCheckout = await call("POST", "/orders/checkout", {
      token: customer.token,
      headers: { "idempotency-key": "wave3-no-slot" },
      body: { shopId: balajiShop.id, items: [{ shopProductId: listing.id, quantity: 1 }], addressId: wave3AddressId },
    });
    check("slot required once the shop offers slots", noSlotCheckout.status === 400 && noSlotCheckout.body.error?.code === "slot_required", noSlotCheckout);
    const slotCheckout = await call("POST", "/orders/checkout", {
      token: customer.token,
      headers: { "idempotency-key": "wave3-slot" },
      body: { shopId: balajiShop.id, items: [{ shopProductId: listing.id, quantity: 1 }], addressId: wave3AddressId, slotId: slot.body.id },
    });
    check("checkout in a slot succeeds", slotCheckout.status === 201, slotCheckout.status);
    const fullSlotCheckout = await call("POST", "/orders/checkout", {
      token: customer.token,
      headers: { "idempotency-key": "wave3-slot-full" },
      body: { shopId: balajiShop.id, items: [{ shopProductId: listing.id, quantity: 1 }], addressId: wave3AddressId, slotId: slot.body.id },
    });
    check("full slot is refused", fullSlotCheckout.status === 409 && fullSlotCheckout.body.error?.code === "slot_full", fullSlotCheckout);
    const slotOff = await call("PATCH", `/merchant/slots/${slot.body.id}`, { token: merchantA.token, body: { active: false } });
    check("slot can be deactivated", slotOff.status === 200 && slotOff.body.active === false, slotOff.body);
    const slotsAfter = await call("GET", `/shops/${balajiShop.id}/slots`);
    check("inactive slots disappear from the public list", slotsAfter.body.every((entry) => entry.id !== slot.body.id), slotsAfter.body.length);

    const analyticsForbidden = await call("GET", "/merchant/analytics", { token: customer.token });
    check("merchant analytics is merchant-only", analyticsForbidden.status === 403, analyticsForbidden.status);
    const analytics = await call("GET", "/merchant/analytics", { token: merchantA.token });
    check(
      "merchant analytics reports lifetime + daily + top products",
      analytics.status === 200 && Number.isInteger(analytics.body.lifetime.gmvPaise) && Array.isArray(analytics.body.daily) && Array.isArray(analytics.body.topProducts),
      analytics.body.lifetime,
    );

    const anonInsights = await call("GET", "/riders/insights");
    check("rider insights require auth", anonInsights.status === 401, anonInsights.status);
    const insights = await call("GET", "/riders/insights", { token: rider.token });
    check(
      "rider insights include funnel, tips and hourly demand",
      insights.status === 200 && typeof insights.body.funnel.acceptanceRate === "number" && Array.isArray(insights.body.hourly) && Number.isInteger(insights.body.tipsPaise),
      insights.body.funnel,
    );

    const referrer = await login("+919000000031", "CUSTOMER");
    check("new signup receives a referral code", Boolean(referrer.user.referralCode), referrer.user.referralCode);
    const referredRequest = await call("POST", "/auth/otp/request", { body: { phone: "+919000000032", role: "CUSTOMER" } });
    const referredVerify = await call("POST", "/auth/otp/verify", {
      body: { requestId: referredRequest.body.requestId, code: referredRequest.body.devCode, referralCode: referrer.user.referralCode },
    });
    check("referral code accepted at signup", referredVerify.status === 201, referredVerify.status);
    const referredWallet = await call("GET", "/wallet", { token: referredVerify.body.accessToken });
    const referrerWallet = await call("GET", "/wallet", { token: referrer.token });
    check("both sides credited the referral bonus", referredWallet.body.balancePaise === 5_000 && referrerWallet.body.balancePaise === 5_000, {
      referred: referredWallet.body.balancePaise,
      referrer: referrerWallet.body.balancePaise,
    });
    const selfReferral = await call("POST", "/auth/otp/request", { body: { phone: "+919000000033", role: "CUSTOMER" } });
    const selfVerify = await call("POST", "/auth/otp/verify", {
      body: { requestId: selfReferral.body.requestId, code: selfReferral.body.devCode, referralCode: "ZZZZZZZZ" },
    });
    check("unknown referral code is ignored, not an error", selfVerify.status === 201, selfVerify.status);

    section("wave 4 — media, push, rate limit, metrics");

    const podKeyRow = (await databaseQuery(
      "SELECT pod_photo_key FROM delivery_jobs WHERE order_id = $1 AND pod_photo_key IS NOT NULL LIMIT 1",
      [orderId],
    )).rows[0];
    check("POD upload stored a media key", Boolean(podKeyRow?.pod_photo_key), podKeyRow);
    const mediaRow = podKeyRow
      ? (await databaseQuery("SELECT key, mime, size_bytes FROM media_files WHERE key = $1", [podKeyRow.pod_photo_key])).rows[0]
      : null;
    check("media fallback keeps bytes in media_files (db driver)", Boolean(mediaRow) && mediaRow.size_bytes > 0, mediaRow);

    const anonPush = await call("POST", "/push/tokens", { body: { token: "ExponentPushToken[xxxxxxxx]", platform: "ANDROID" } });
    check("push token register requires auth", anonPush.status === 401, anonPush.status);
    const regPush = await call("POST", "/push/tokens", {
      token: customer.token,
      body: { token: "ExponentPushToken[wave4testcustomer]", platform: "ANDROID" },
    });
    check("push token registered", regPush.status === 201 && regPush.body.registered === true, regPush.body);
    const pushCount = await call("GET", "/push/tokens", { token: customer.token });
    check("push token listed for the owner", pushCount.status === 200 && pushCount.body.count >= 1, pushCount.body);
    const delPush = await call("DELETE", "/push/tokens", {
      token: customer.token,
      body: { token: "ExponentPushToken[wave4testcustomer]", platform: "ANDROID" },
    });
    check("push token removed", delPush.status === 200 && delPush.body.registered === false, delPush.body);
    const pushAfter = await call("GET", "/push/tokens", { token: customer.token });
    check("push token gone after delete", pushAfter.body.count === 0, pushAfter.body);

    const anonMetrics = await call("GET", "/metrics");
    check("metrics require auth", anonMetrics.status === 401, anonMetrics.status);
    const forbiddenMetrics = await call("GET", "/metrics", { token: customer.token });
    check("metrics are admin-only", forbiddenMetrics.status === 403, forbiddenMetrics.status);
    const metrics = await call("GET", "/metrics", { token: admin.token });
    check(
      "metrics expose prometheus counters and gauges",
      metrics.status === 200 && typeof metrics.body === "string" && metrics.body.includes("nego_http_requests_total") && metrics.body.includes("nego_orders_by_status"),
      typeof metrics.body === "string" ? metrics.body.slice(0, 120) : metrics.body,
    );

    let limited = null;
    for (let attempt = 0; attempt < 40 && !limited; attempt += 1) {
      const burst = await call("POST", "/wallet/topup", { token: customer.token, body: { amountPaise: 100 } });
      if (burst.status === 429) limited = burst;
    }
    check("burst on one endpoint trips the rate limit with 429", Boolean(limited) && limited.body.error?.code === "rate_limited", limited?.body);
    const stillServing = await call("GET", "/orders", { token: customer.token });
    check("reads stay available while writes are limited", stillServing.status === 200, stillServing.status);

    section("wave 5 — go-live: global product reuse + per-shop listings");

    const uniqueName = `Wave5 Test Dal ${Date.now()}`;
    const proposed = await call("POST", "/merchant/products", {
      token: merchantA.token,
      body: { name: uniqueName, brand: "Wave5", unit: "kg", packSize: "1 kg" },
    });
    check(
      "merchant-created product is immediately global (active)",
      proposed.status === 201 && proposed.body.is_active === true,
      proposed.body,
    );
    const searchHit = await call("GET", `/catalog/products?q=${encodeURIComponent(uniqueName)}`);
    check(
      "new global product is searchable publicly",
      searchHit.status === 200 && searchHit.body.items.some((item) => item.id === proposed.body.id),
      searchHit.body.items?.length,
    );
    const dupe = await call("POST", "/merchant/products", {
      token: merchantB.token,
      body: { name: uniqueName.toLowerCase(), unit: "pc" },
    });
    check(
      "same-name product is reused, not duplicated",
      dupe.status === 201 && dupe.body.reused === true && dupe.body.id === proposed.body.id,
      dupe.body,
    );
    const wave5Listing = await call("POST", "/merchant/shop/products", {
      token: merchantA.token,
      body: { productId: proposed.body.id, pricePaise: 12345, stockQty: 7 },
    });
    check(
      "listing via global productId keeps the shop's own price/stock",
      wave5Listing.status === 201 && wave5Listing.body.price_paise === 12345 && wave5Listing.body.stock_qty === 7,
      wave5Listing.body,
    );
    const wave5ReList = await call("POST", "/merchant/shop/products", {
      token: merchantB.token,
      body: { productId: proposed.body.id, pricePaise: 9999, stockQty: 3 },
    });
    check(
      "second shop lists the same global product with its own price/stock",
      wave5ReList.status === 201 && wave5ReList.body.price_paise === 9999 && wave5ReList.body.stock_qty === 3,
      wave5ReList.body,
    );
    const missingProduct = await call("POST", "/merchant/shop/products", {
      token: merchantA.token,
      body: { productId: "00000000-0000-4000-8000-000000000000", pricePaise: 100, stockQty: 1 },
    });
    check("listing with unknown productId is 404", missingProduct.status === 404, missingProduct.status);
    await databaseQuery(
      "INSERT INTO products (name, unit, is_active) VALUES ($1, 'pc', false)",
      [`Wave5 Inactive ${Date.now()}`],
    );
    const inactive = (await databaseQuery("SELECT id FROM products WHERE is_active = false ORDER BY created_at DESC LIMIT 1")).rows[0];
    const inactiveListing = await call("POST", "/merchant/shop/products", {
      token: merchantA.token,
      body: { productId: inactive.id, pricePaise: 100, stockQty: 1 },
    });
    check("inactive products cannot be listed", inactiveListing.status === 404, inactiveListing.status);

    // --------------------------------------------------- token rotation
    section("sessions");
    const refreshed = await call("POST", "/auth/refresh", { body: { refreshToken: customer.refreshToken } });
    check("refresh token rotates", refreshed.status === 201 && refreshed.body.accessToken, refreshed.status);
    const reuse = await call("POST", "/auth/refresh", { body: { refreshToken: customer.refreshToken } });
    check("old refresh token is rejected", reuse.status === 401, reuse.status);

    results.push("\n  API E2E: all checks passed");
  } finally {
    for (const socket of sockets) socket.close();
    server.kill();
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
}

main()
  .then(() => {
    console.log(results.join("\n"));
    console.log(`\n${failures === 0 ? "VERIFY OK" : "VERIFY FAILED"}`);
    process.exit(0);
  })
  .catch((error) => {
    dumpServerLog();
    console.log(results.join("\n"));
    console.error(`\nVERIFY FAILED\n${error.message}`);
    process.exit(1);
  });
