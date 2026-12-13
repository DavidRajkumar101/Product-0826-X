import { Client } from "pg";

const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgresql://nego:nego@localhost:5433/nego";
const RESET = process.argv.includes("--reset");

const CHENNAI = { lat: 13.0418, lng: 80.2341 }; // T. Nagar

interface ProductSeed {
  name: string;
  brand?: string;
  unit: string;
  pack?: string;
  category: string;
  price: number;
  mrp?: number;
}

// Real product photos (Unsplash CDN, verified to load). Null keeps the emoji fallback.
const unsplash = (id: string) => `https://images.unsplash.com/photo-${id}?w=400&q=80&auto=format&fit=crop`;
const IMAGE_BY_PRODUCT: Record<string, string> = {
  "Tomato (Nattu)": unsplash("1540420773420-3366772f4999"),
  Onion: unsplash("1508747703725-719777637510"),
  Potato: unsplash("1518977676601-b53f82aba655"),
  "Banana Robusta": unsplash("1571771894821-ce9b6c11b08e"),
  "Apple Shimla": unsplash("1560806887-1e4cd0b6cbd6"),
  "Coriander Leaves": unsplash("1540420773420-3366772f4999"),
  "Amul Taaza Toned Milk": unsplash("1563636619-e9143da7973b"),
  "Farm Eggs": unsplash("1587486913049-53fc88980cfc"),
  Curd: unsplash("1488477181946-6428a0291777"),
  Paneer: unsplash("1631452180519-c014fe946bc7"),
  "Amul Butter": unsplash("1589985270826-4b7bb135bc9d"),
  "Milk Bread": unsplash("1509440159596-0249088772ff"),
  "Sona Masoori Rice": unsplash("1601050690597-df0568f70950"),
  "Aashirvaad Whole Wheat Atta": unsplash("1627485937980-221c88ac04f9"),
  "Toor Dal": unsplash("1596040033229-a9821ebd058d"),
  "Sunflower Oil": unsplash("1474979266404-7eaacbcd87c5"),
  "Parle-G Gold Biscuits": unsplash("1558961363-fa8fdf82db35"),
  "Lay's Classic Salted": unsplash("1613919113640-25732ec5e61f"),
  "Haldiram Aloo Bhujia": unsplash("1613919113640-25732ec5e61f"),
  "Britannia Dark Fantasy": unsplash("1558961363-fa8fdf82db35"),
  "Tata Tea Gold": unsplash("1544787219-7f47ccb76574"),
  "Nescafe Classic": unsplash("1497935586351-b67a49e012bf"),
  "Real Orange Juice": unsplash("1600271886742-f049cd451bba"),
  "Bisleri Water": unsplash("1523362628745-0c100150b504"),
  "Surf Excel Easy Wash": unsplash("1556911220-e15b29be8c8f"),
  "Vim Dishwash Bar": unsplash("1556911220-e15b29be8c8f"),
  "Colgate Strong Teeth": unsplash("1556911220-e15b29be8c8f"),
  "Dettol Original Soap": unsplash("1556911220-e15b29be8c8f"),
  "Harpic Power Plus": unsplash("1556911220-e15b29be8c8f"),
};

const CATEGORIES = [
  "Fruits & Vegetables",
  "Dairy, Bread & Eggs",
  "Atta, Rice, Oil & Dals",
  "Snacks & Munchies",
  "Tea, Coffee & Beverages",
  "Household & Cleaning",
];

const PRODUCTS: ProductSeed[] = [
  { name: "Tomato (Nattu)", unit: "kg", category: "Fruits & Vegetables", price: 4000, mrp: 5000 },
  { name: "Onion", unit: "kg", category: "Fruits & Vegetables", price: 3500, mrp: 4200 },
  { name: "Potato", unit: "kg", category: "Fruits & Vegetables", price: 3000, mrp: 3600 },
  { name: "Banana Robusta", unit: "kg", category: "Fruits & Vegetables", price: 6000, mrp: 7000 },
  { name: "Apple Shimla", unit: "kg", category: "Fruits & Vegetables", price: 18000, mrp: 22000 },
  { name: "Coriander Leaves", unit: "bunch", pack: "100 g", category: "Fruits & Vegetables", price: 1500 },
  { name: "Amul Taaza Toned Milk", brand: "Amul", unit: "packet", pack: "500 ml", category: "Dairy, Bread & Eggs", price: 2900, mrp: 2900 },
  { name: "Farm Eggs", unit: "pack", pack: "6 pc", category: "Dairy, Bread & Eggs", price: 4200, mrp: 4800 },
  { name: "Curd", unit: "tub", pack: "400 g", category: "Dairy, Bread & Eggs", price: 3500, mrp: 4000 },
  { name: "Paneer", unit: "pack", pack: "200 g", category: "Dairy, Bread & Eggs", price: 9000, mrp: 10500 },
  { name: "Amul Butter", brand: "Amul", unit: "pack", pack: "100 g", category: "Dairy, Bread & Eggs", price: 6000, mrp: 6200 },
  { name: "Milk Bread", unit: "pack", pack: "400 g", category: "Dairy, Bread & Eggs", price: 4500, mrp: 5000 },
  { name: "Sona Masoori Rice", unit: "bag", pack: "5 kg", category: "Atta, Rice, Oil & Dals", price: 42000, mrp: 47000 },
  { name: "Aashirvaad Whole Wheat Atta", brand: "Aashirvaad", unit: "bag", pack: "5 kg", category: "Atta, Rice, Oil & Dals", price: 27500, mrp: 31000 },
  { name: "Toor Dal", unit: "pack", pack: "1 kg", category: "Atta, Rice, Oil & Dals", price: 16000, mrp: 18000 },
  { name: "Sunflower Oil", unit: "bottle", pack: "1 L", category: "Atta, Rice, Oil & Dals", price: 14000, mrp: 15500 },
  { name: "Sugar", unit: "pack", pack: "1 kg", category: "Atta, Rice, Oil & Dals", price: 4500, mrp: 5200 },
  { name: "Tata Salt", brand: "Tata", unit: "pack", pack: "1 kg", category: "Atta, Rice, Oil & Dals", price: 2200, mrp: 2600 },
  { name: "Parle-G Gold Biscuits", brand: "Parle", unit: "pack", pack: "800 g", category: "Snacks & Munchies", price: 9000, mrp: 10000 },
  { name: "Lay's Classic Salted", brand: "Lay's", unit: "pack", pack: "52 g", category: "Snacks & Munchies", price: 2000, mrp: 2000 },
  { name: "Haldiram Aloo Bhujia", brand: "Haldiram", unit: "pack", pack: "200 g", category: "Snacks & Munchies", price: 5500, mrp: 6000 },
  { name: "Britannia Dark Fantasy", brand: "Britannia", unit: "pack", pack: "300 g", category: "Snacks & Munchies", price: 4000, mrp: 5000 },
  { name: "Tata Tea Gold", brand: "Tata", unit: "pack", pack: "250 g", category: "Tea, Coffee & Beverages", price: 13000, mrp: 14500 },
  { name: "Nescafe Classic", brand: "Nescafe", unit: "jar", pack: "100 g", category: "Tea, Coffee & Beverages", price: 29000, mrp: 32000 },
  { name: "Real Orange Juice", brand: "Real", unit: "bottle", pack: "1 L", category: "Tea, Coffee & Beverages", price: 11000, mrp: 12500 },
  { name: "Bisleri Water", brand: "Bisleri", unit: "bottle", pack: "1 L", category: "Tea, Coffee & Beverages", price: 2000, mrp: 2000 },
  { name: "Surf Excel Easy Wash", brand: "Surf Excel", unit: "pack", pack: "1 kg", category: "Household & Cleaning", price: 12000, mrp: 13500 },
  { name: "Vim Dishwash Bar", brand: "Vim", unit: "pack", pack: "300 g", category: "Household & Cleaning", price: 3000, mrp: 3500 },
  { name: "Colgate Strong Teeth", brand: "Colgate", unit: "tube", pack: "200 g", category: "Household & Cleaning", price: 11000, mrp: 12000 },
  { name: "Dettol Original Soap", brand: "Dettol", unit: "pack", pack: "125 g", category: "Household & Cleaning", price: 4500, mrp: 5000 },
  { name: "Harpic Power Plus", brand: "Harpic", unit: "bottle", pack: "500 ml", category: "Household & Cleaning", price: 9000, mrp: 10500 },
];

interface ShopSeed {
  name: string;
  area: string;
  lat: number;
  lng: number;
  ownerPhone: string;
  deliveryFee: number;
  prep: number;
  rating: number;
  categories: string[];
  priceFactor: number;
  stock: number;
}

const SHOPS: ShopSeed[] = [
  {
    name: "Sri Balaji Stores",
    area: "T. Nagar",
    lat: 13.0405,
    lng: 80.2338,
    ownerPhone: "+919000000011",
    deliveryFee: 2000,
    prep: 12,
    rating: 4.5,
    categories: ["Dairy, Bread & Eggs", "Atta, Rice, Oil & Dals", "Household & Cleaning", "Snacks & Munchies"],
    priceFactor: 1.0,
    stock: 40,
  },
  {
    name: "Pazhamudhir Solai Fruits",
    area: "T. Nagar",
    lat: 13.0432,
    lng: 80.236,
    ownerPhone: "+919000000012",
    deliveryFee: 2500,
    prep: 10,
    rating: 4.3,
    categories: ["Fruits & Vegetables", "Snacks & Munchies", "Tea, Coffee & Beverages"],
    priceFactor: 0.94,
    stock: 30,
  },
  {
    name: "Annapoorna Daily Needs",
    area: "West Mambalam",
    lat: 13.0389,
    lng: 80.231,
    ownerPhone: "+919000000013",
    deliveryFee: 1500,
    prep: 18,
    rating: 4.1,
    categories: [
      "Dairy, Bread & Eggs",
      "Atta, Rice, Oil & Dals",
      "Fruits & Vegetables",
      "Tea, Coffee & Beverages",
      "Household & Cleaning",
      "Snacks & Munchies",
    ],
    priceFactor: 1.04,
    stock: 25,
  },
  {
    // ~7 km away: proves the 1 km discovery radius excludes distant shops.
    name: "MegaMart Velachery",
    area: "Velachery",
    lat: 12.9791,
    lng: 80.2207,
    ownerPhone: "+919000000014",
    deliveryFee: 4000,
    prep: 25,
    rating: 4.0,
    categories: ["Dairy, Bread & Eggs", "Atta, Rice, Oil & Dals", "Household & Cleaning"],
    priceFactor: 0.9,
    stock: 100,
  },
];

async function main(): Promise<void> {
  const client = new Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    if (RESET) {
      console.log("resetting application tables...");
      await client.query(`
        TRUNCATE TABLE
          kyc_documents, merchant_profiles, ledger_entries, payments, delivery_jobs, inventory_movements,
          inventory_reservations, order_events, order_items, orders,
          bidding_events, offer_items, shop_offers, request_shops,
          request_items, price_requests, shop_products, products, categories,
          shops, rider_profiles, addresses, customer_profiles, refresh_tokens,
          otp_requests, audit_logs, idempotency_records, reviews, users,
          issues, support_tickets, support_messages,
          wallets, wallet_transactions, coupons, shop_delivery_slots, favorites
        RESTART IDENTITY CASCADE
      `);
      // Launch coupons are seeded by migration 015 on a fresh database; re-seed
      // them here too so --reset (which truncates coupons) stays idempotent.
      await client.query(`
        INSERT INTO coupons (code, kind, value, min_order_paise, max_discount_paise, usage_limit)
        VALUES ('WELCOME10', 'PERCENT', 1000, 20000, 5000, NULL),
               ('FLAT50', 'FLAT', 5000, 30000, NULL, NULL)
        ON CONFLICT (code) DO NOTHING
      `);
    }

    const existing = await client.query<{ count: string }>("SELECT count(*)::text FROM users");
    if (Number(existing.rows[0]?.count ?? 0) > 0 && !RESET) {
      console.log("database already seeded; pass --reset to rebuild");
      return;
    }

    // ------------------------------------------------------------- users
    const users = [
      { phone: "+919000000000", role: "ADMIN" },
      { phone: "+919000000001", role: "CUSTOMER" },
      { phone: "+919000000011", role: "MERCHANT" },
      { phone: "+919000000012", role: "MERCHANT" },
      { phone: "+919000000013", role: "MERCHANT" },
      { phone: "+919000000014", role: "MERCHANT" },
      { phone: "+919000000021", role: "RIDER" },
      { phone: "+919000000022", role: "RIDER" },
    ];
    const userIds = new Map<string, string>();
    for (const user of users) {
      const result = await client.query<{ id: string }>(
        `INSERT INTO users (phone, role) VALUES ($1,$2)
         ON CONFLICT (phone) DO UPDATE SET updated_at = now() RETURNING id`,
        [user.phone, user.role],
      );
      userIds.set(user.phone, result.rows[0]!.id);
    }

    await client.query(
      "INSERT INTO customer_profiles (user_id, display_name) VALUES ($1,'Arun') ON CONFLICT (user_id) DO NOTHING",
      [userIds.get("+919000000001")],
    );
    for (const [phone, ownerName] of [
      ["+919000000011", "Balaji Owner"],
      ["+919000000012", "Pazhamudhir Owner"],
      ["+919000000013", "Annapoorna Owner"],
      ["+919000000014", "Velachery Owner"],
    ]) {
      await client.query(
        "INSERT INTO merchant_profiles (user_id, owner_name) VALUES ($1,$2) ON CONFLICT (user_id) DO NOTHING",
        [userIds.get(phone!)!, ownerName!],
      );
    }

    await client.query(
      "INSERT INTO addresses (customer_id, label, line1, area, city, pincode, lat, lng, is_default) VALUES ($1,'Home','12, Thanikachalam Road','T. Nagar','Chennai','600017',$2,$3,true)",
      [userIds.get("+919000000001"), CHENNAI.lat, CHENNAI.lng],
    );

    for (const rider of [
      { phone: "+919000000021", name: "Karthik" },
      { phone: "+919000000022", name: "Suresh" },
    ]) {
      await client.query(
        `INSERT INTO rider_profiles (user_id, display_name, is_online, rating, rating_count, kyc_status)
         VALUES ($1,$2,true,4.8,120,'APPROVED') ON CONFLICT (user_id) DO NOTHING`,
        [userIds.get(rider.phone), rider.name],
      );
    }

    // -------------------------------------------------------- categories
    const categoryIds = new Map<string, string>();
    for (const [index, name] of CATEGORIES.entries()) {
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const result = await client.query<{ id: string }>(
        `INSERT INTO categories (name, slug, sort_order) VALUES ($1,$2,$3)
         ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
        [name, slug, index],
      );
      categoryIds.set(name, result.rows[0]!.id);
    }

    // ---------------------------------------------------------- products
    const productIds = new Map<string, string>();
    for (const product of PRODUCTS) {
      const result = await client.query<{ id: string }>(
        `INSERT INTO products (name, brand, unit, pack_size, category_id, image_url) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
        [
          product.name,
          product.brand ?? null,
          product.unit,
          product.pack ?? null,
          categoryIds.get(product.category) ?? null,
          IMAGE_BY_PRODUCT[product.name] ?? null,
        ],
      );
      productIds.set(product.name, result.rows[0]!.id);
    }

    // ------------------------------------------------------------- shops
    for (const shop of SHOPS) {
      const slug = shop.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const shopResult = await client.query<{ id: string }>(
        `INSERT INTO shops (owner_user_id, name, slug, description, phone, address_line, area, city, pincode,
                            lat, lng, status, is_active, is_open, rating, rating_count,
                            prep_time_minutes, delivery_fee_paise)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'Chennai','600017',$8,$9,'APPROVED',true,true,$10,$11,$12,$13)
         RETURNING id`,
        [
          userIds.get(shop.ownerPhone),
          shop.name,
          slug,
          `Neighbourhood ${shop.area} store`,
          shop.ownerPhone,
          `${shop.area}, Chennai`,
          shop.area,
          shop.lat,
          shop.lng,
          shop.rating,
          100 + Math.round(shop.rating * 20),
          shop.prep,
          shop.deliveryFee,
        ],
      );
      const shopId = shopResult.rows[0]!.id;

      for (const product of PRODUCTS.filter((entry) => shop.categories.includes(entry.category))) {
        const price = Math.round((product.price * shop.priceFactor) / 50) * 50;
        const mrp = Math.max(price, Math.round(((product.mrp ?? product.price) * shop.priceFactor) / 50) * 50);
        await client.query(
          `INSERT INTO shop_products (shop_id, product_id, price_paise, mrp_paise, min_price_paise, stock_qty, is_available)
           VALUES ($1,$2,$3,$4,$5,$6,true)
           ON CONFLICT (shop_id, product_id) DO UPDATE SET
             price_paise = EXCLUDED.price_paise, mrp_paise = EXCLUDED.mrp_paise,
             min_price_paise = EXCLUDED.min_price_paise, stock_qty = EXCLUDED.stock_qty`,
          [
            shopId,
            productIds.get(product.name),
            price,
            mrp,
            Math.max(1, Math.round(price * 0.85)),
            shop.stock,
          ],
        );
      }
    }

    // ------------------------------------------------------------ config
    const config: Record<string, unknown> = {
      platform_fee_paise: 300,
      commission_bps: 600,
      tax_bps: 500,
      bidding_window_seconds: 120,
      offer_validity_seconds: 120,
      discovery_radius_m: 1000,
      max_open_requests: 3,
      max_quantity_per_item: 20,
      request_cooldown_seconds: 10,
      rider_payout_base_paise: 2000,
      rider_payout_per_km_paise: 500,
    };
    for (const [key, value] of Object.entries(config)) {
      await client.query(
        `INSERT INTO platform_config (key, value) VALUES ($1,$2::jsonb)
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
        [key, JSON.stringify(value)],
      );
    }

    const counts = await client.query<{
      users: string;
      shops: string;
      products: string;
      listings: string;
    }>(
      `SELECT (SELECT count(*) FROM users)::text AS users,
              (SELECT count(*) FROM shops)::text AS shops,
              (SELECT count(*) FROM products)::text AS products,
              (SELECT count(*) FROM shop_products)::text AS listings`,
    );

    console.log("seed complete");
    console.table(counts.rows[0]);
    console.log(`
Demo accounts (OTP login, dev code 123456):
  customer  +919000000001
  merchant  +919000000011  (Sri Balaji Stores)
  merchant  +919000000012  (Pazhamudhir Solai Fruits)
  merchant  +919000000013  (Annapoorna Daily Needs)
  rider     +919000000021  (Karthik)
  rider     +919000000022  (Suresh)
  admin     +919000000000
`);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error("seed failed:", (error as Error).message);
  process.exit(1);
});
