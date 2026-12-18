use axum::{
    Json,
    extract::State,
    http::{HeaderMap, StatusCode, header::AUTHORIZATION},
};
use chrono::{DateTime, SecondsFormat, Utc};
use rand::Rng;
use scrypt::{Params, scrypt};
use serde::Deserialize;
use serde_json::{Value, json};
use sqlx::{Postgres, Row, Transaction};
use uuid::Uuid;

use crate::{
    AppState,
    auth::customer_from_header,
    error::ApiError,
    idempotency,
    money::{clamp_tip, coupon_discount, percent_of, schedulable_time},
    shop::ShopRow,
};

const ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckoutInput {
    offer_id: Option<Uuid>,
    shop_id: Option<Uuid>,
    items: Option<Vec<CheckoutItem>>,
    address_id: Option<Uuid>,
    recipient: Option<Recipient>,
    payment_method: Option<String>,
    coupon_code: Option<String>,
    tip_paise: Option<i32>,
    wallet_paise: Option<i32>,
    scheduled_for: Option<String>,
    slot_id: Option<Uuid>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CheckoutItem {
    shop_product_id: Uuid,
    quantity: i32,
}

#[derive(Debug, Deserialize)]
struct Recipient {
    name: String,
    phone: String,
}

#[derive(sqlx::FromRow)]
struct AddressRow {
    id: Uuid,
    label: String,
    line1: String,
    line2: Option<String>,
    area: Option<String>,
    city: String,
    pincode: Option<String>,
    lat: f64,
    lng: f64,
    delivery_instructions: Option<String>,
    recipient_name: Option<String>,
    recipient_phone: Option<String>,
}

struct DeliverySnapshot {
    address_id: Uuid,
    label: String,
    line1: String,
    line2: Option<String>,
    area: Option<String>,
    city: String,
    pincode: Option<String>,
    instructions: Option<String>,
    lat: f64,
    lng: f64,
    recipient_name: String,
    recipient_phone: String,
    distance_m: i32,
}

#[derive(sqlx::FromRow)]
struct ListingRow {
    id: Uuid,
    product_id: Uuid,
    price_paise: i32,
    stock_qty: i32,
    is_available: bool,
    name: String,
    unit: String,
}

struct CheckoutLine {
    shop_product_id: Uuid,
    product_id: Uuid,
    name: String,
    unit: String,
    quantity: i32,
    unit_price_paise: i32,
}

#[derive(sqlx::FromRow)]
struct CouponRow {
    kind: String,
    value: i32,
    min_order_paise: i32,
    max_discount_paise: Option<i32>,
    active: bool,
    expires_at: Option<DateTime<Utc>>,
    usage_limit: Option<i32>,
    used_count: i32,
}

#[derive(sqlx::FromRow)]
struct OrderRow {
    id: Uuid,
    code: String,
    customer_id: Uuid,
    shop_id: Uuid,
    address_id: Option<Uuid>,
    status: String,
    mode: String,
    items_total_paise: i32,
    delivery_fee_paise: i32,
    platform_fee_paise: i32,
    tax_paise: i32,
    discount_paise: i32,
    total_paise: i32,
    commission_paise: i32,
    rider_payout_paise: i32,
    payment_method: String,
    payment_status: String,
    delivery_label: Option<String>,
    delivery_line1: Option<String>,
    delivery_line2: Option<String>,
    delivery_area: Option<String>,
    delivery_city: Option<String>,
    delivery_pincode: Option<String>,
    delivery_instructions: Option<String>,
    delivery_lat: Option<f64>,
    delivery_lng: Option<f64>,
    recipient_name: Option<String>,
    recipient_phone: Option<String>,
    coupon_code: Option<String>,
    scheduled_for: Option<DateTime<Utc>>,
    tip_paise: i32,
    placed_at: DateTime<Utc>,
    confirmed_at: Option<DateTime<Utc>>,
    delivered_at: Option<DateTime<Utc>>,
    cancelled_at: Option<DateTime<Utc>>,
}

pub async fn checkout(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(body): Json<Value>,
) -> Result<(StatusCode, Json<Value>), ApiError> {
    let customer_id = customer_from_header(
        &state.config.jwt_secret,
        headers
            .get(AUTHORIZATION)
            .and_then(|value| value.to_str().ok()),
    )?;
    let input: CheckoutInput = serde_json::from_value(body.clone())
        .map_err(|error| ApiError::bad_request("invalid_checkout", error.to_string()))?;
    if input.offer_id.is_some()
        || input
            .payment_method
            .as_deref()
            .is_some_and(|method| method != "COD")
    {
        return Err(ApiError::bad_request(
            "not_implemented",
            "Only fixed-price COD checkout is included in the Rust pilot",
        ));
    }
    let key = headers
        .get("idempotency-key")
        .and_then(|value| value.to_str().ok());
    let (status, response) =
        idempotency::run_checkout(&state.pool, key, customer_id, &body, input).await?;
    Ok((status, Json(response)))
}

pub async fn checkout_fixed(
    tx: &mut Transaction<'_, Postgres>,
    customer_id: Uuid,
    input: CheckoutInput,
) -> Result<Value, ApiError> {
    let shop_id = input.shop_id.ok_or_else(|| {
        ApiError::bad_request(
            "checkout_input_required",
            "Provide offerId, or shopId with items for fixed-price checkout",
        )
    })?;
    let items = input
        .items
        .filter(|items| !items.is_empty())
        .ok_or_else(|| {
            ApiError::bad_request(
                "checkout_input_required",
                "Provide offerId, or shopId with items for fixed-price checkout",
            )
        })?;
    let platform_fee = setting_number(tx, "platform_fee_paise", 300).await?;
    let tax_bps = setting_number(tx, "tax_bps", 500).await?;
    let shop = sqlx::query_as::<_, ShopRow>("SELECT * FROM shops WHERE id = $1 FOR UPDATE")
        .bind(shop_id)
        .fetch_optional(&mut **tx)
        .await
        .map_err(ApiError::internal)?
        .ok_or_else(|| ApiError::not_found("shop_not_found", "Shop not found"))?;
    if shop.status != "APPROVED" || !shop.is_active || !shop.is_open {
        return Err(ApiError::conflict(
            "shop_unavailable",
            "This shop is not accepting orders",
            None,
        ));
    }
    let delivery =
        resolve_delivery(tx, customer_id, &shop, input.address_id, input.recipient).await?;
    let ids: Vec<Uuid> = items.iter().map(|item| item.shop_product_id).collect();
    let listings = sqlx::query_as::<_, ListingRow>(
        "SELECT sp.id, sp.product_id, sp.price_paise, sp.stock_qty, sp.is_available, p.name, p.unit FROM shop_products sp JOIN products p ON p.id = sp.product_id WHERE sp.id = ANY($1::uuid[]) AND sp.shop_id = $2 FOR UPDATE OF sp",
    )
    .bind(ids)
    .bind(shop.id)
    .fetch_all(&mut **tx)
    .await
    .map_err(ApiError::internal)?;
    let mut lines = Vec::with_capacity(items.len());
    for item in items {
        if item.quantity <= 0 {
            return Err(ApiError::bad_request(
                "invalid_quantity",
                "Item quantity must be a positive integer",
            ));
        }
        let listing = listings
            .iter()
            .find(|listing| listing.id == item.shop_product_id)
            .ok_or_else(|| {
                ApiError::bad_request(
                    "listing_not_in_shop",
                    "An item does not belong to this shop",
                )
            })?;
        if !listing.is_available || listing.stock_qty < item.quantity {
            return Err(ApiError::conflict(
                "insufficient_stock",
                format!("Not enough stock for {}", listing.name),
                Some(json!({
                    "shopProductId": listing.id,
                    "available": listing.stock_qty,
                    "requested": item.quantity,
                })),
            ));
        }
        lines.push(CheckoutLine {
            shop_product_id: listing.id,
            product_id: listing.product_id,
            name: listing.name.clone(),
            unit: listing.unit.clone(),
            quantity: item.quantity,
            unit_price_paise: listing.price_paise,
        });
    }
    create_order(
        tx,
        CreateOrderInput {
            customer_id,
            shop,
            delivery,
            lines,
            platform_fee_paise: platform_fee,
            tax_bps,
            coupon_code: input.coupon_code,
            tip_paise: input.tip_paise,
            wallet_paise: input.wallet_paise,
            scheduled_for: input.scheduled_for,
            slot_id: input.slot_id,
        },
    )
    .await
}

struct CreateOrderInput {
    customer_id: Uuid,
    shop: ShopRow,
    delivery: DeliverySnapshot,
    lines: Vec<CheckoutLine>,
    platform_fee_paise: i32,
    tax_bps: i32,
    coupon_code: Option<String>,
    tip_paise: Option<i32>,
    wallet_paise: Option<i32>,
    scheduled_for: Option<String>,
    slot_id: Option<Uuid>,
}

async fn resolve_delivery(
    tx: &mut Transaction<'_, Postgres>,
    customer_id: Uuid,
    shop: &ShopRow,
    address_id: Option<Uuid>,
    recipient: Option<Recipient>,
) -> Result<DeliverySnapshot, ApiError> {
    let address = if let Some(address_id) = address_id {
        sqlx::query_as::<_, AddressRow>(
            "SELECT * FROM addresses WHERE id = $1 AND customer_id = $2 FOR UPDATE",
        )
        .bind(address_id)
        .bind(customer_id)
        .fetch_optional(&mut **tx)
        .await
        .map_err(ApiError::internal)?
        .ok_or_else(|| {
            ApiError::bad_request(
                "invalid_delivery_address",
                "Choose a valid delivery address from your address book",
            )
        })?
    } else {
        sqlx::query_as::<_, AddressRow>("SELECT * FROM addresses WHERE customer_id = $1 ORDER BY is_default DESC, created_at LIMIT 1 FOR UPDATE")
            .bind(customer_id)
            .fetch_optional(&mut **tx)
            .await
            .map_err(ApiError::internal)?
            .ok_or_else(|| ApiError::bad_request("delivery_address_required", "Add a delivery address before placing your order"))?
    };
    let customer = sqlx::query_as::<_, (String, Option<String>)>(
        "SELECT u.phone, cp.display_name FROM users u LEFT JOIN customer_profiles cp ON cp.user_id = u.id WHERE u.id = $1",
    )
    .bind(customer_id)
    .fetch_optional(&mut **tx)
    .await
    .map_err(ApiError::internal)?
    .ok_or_else(|| ApiError::unauthorized("customer_not_found", "Customer account no longer exists"))?;
    let explicit_name = recipient
        .as_ref()
        .map(|value| value.name.trim().to_string());
    if explicit_name
        .as_ref()
        .is_some_and(|name| name.is_empty() || name.len() > 80)
    {
        return Err(ApiError::bad_request(
            "invalid_recipient_name",
            "Recipient name must be between 1 and 80 characters",
        ));
    }
    let saved_name = address
        .recipient_name
        .as_ref()
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty());
    let recipient_name = explicit_name
        .or(saved_name)
        .or(customer
            .1
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty()))
        .unwrap_or_else(|| "Customer".into());
    let recipient_phone = normalize_recipient_phone(
        recipient
            .map(|value| value.phone)
            .or(address.recipient_phone.clone())
            .unwrap_or(customer.0),
    )?;
    let distance_m: f64 = sqlx::query_scalar(
        "SELECT earth_distance(ll_to_earth($1, $2), ll_to_earth($3, $4)) AS distance_m",
    )
    .bind(shop.lat)
    .bind(shop.lng)
    .bind(address.lat)
    .bind(address.lng)
    .fetch_one(&mut **tx)
    .await
    .map_err(ApiError::internal)?;
    let distance_m = distance_m.round() as i32;
    let service_radius = setting_number(tx, "discovery_radius_m", 1000).await?;
    if distance_m > service_radius {
        return Err(ApiError::conflict(
            "address_not_serviceable",
            "This shop does not deliver to the selected address",
            Some(json!({ "serviceRadiusM": service_radius })),
        ));
    }
    Ok(DeliverySnapshot {
        address_id: address.id,
        label: address.label,
        line1: address.line1,
        line2: address.line2,
        area: address.area,
        city: address.city,
        pincode: address.pincode,
        instructions: address.delivery_instructions,
        lat: address.lat,
        lng: address.lng,
        recipient_name,
        recipient_phone,
        distance_m,
    })
}

fn normalize_recipient_phone(input: String) -> Result<String, ApiError> {
    let digits: String = input.chars().filter(char::is_ascii_digit).collect();
    let local = if digits.len() == 12 && digits.starts_with("91") {
        &digits[2..]
    } else {
        &digits
    };
    if local.len() != 10 || !local.starts_with(['6', '7', '8', '9']) {
        return Err(ApiError::bad_request(
            "invalid_recipient_phone",
            "Enter a valid 10-digit Indian mobile number",
        ));
    }
    Ok(format!("+91{local}"))
}

async fn setting_number(
    tx: &mut Transaction<'_, Postgres>,
    key: &str,
    fallback: i32,
) -> Result<i32, ApiError> {
    let value =
        sqlx::query_scalar::<_, Option<Value>>("SELECT value FROM platform_config WHERE key = $1")
            .bind(key)
            .fetch_optional(&mut **tx)
            .await
            .map_err(ApiError::internal)?;
    Ok(value
        .flatten()
        .and_then(|value| value.as_i64())
        .map_or(fallback, |value| value as i32))
}

async fn price_coupon(
    tx: &mut Transaction<'_, Postgres>,
    code: Option<String>,
    items_total: i32,
) -> Result<(i32, Option<String>), ApiError> {
    let Some(code) = code else {
        return Ok((0, None));
    };
    let normalized = code.trim().to_uppercase();
    let coupon = sqlx::query_as::<_, CouponRow>("SELECT * FROM coupons WHERE code = $1 FOR UPDATE")
        .bind(&normalized)
        .fetch_optional(&mut **tx)
        .await
        .map_err(ApiError::internal)?
        .ok_or_else(|| ApiError::not_found("coupon_not_found", "This coupon does not exist"))?;
    if !coupon.active {
        return Err(ApiError::conflict(
            "coupon_inactive",
            "This coupon is not active",
            None,
        ));
    }
    if coupon
        .expires_at
        .is_some_and(|expires| expires <= Utc::now())
    {
        return Err(ApiError::conflict(
            "coupon_expired",
            "This coupon has expired",
            None,
        ));
    }
    if coupon
        .usage_limit
        .is_some_and(|limit| coupon.used_count >= limit)
    {
        return Err(ApiError::conflict(
            "coupon_exhausted",
            "This coupon has been fully used",
            None,
        ));
    }
    let discount = coupon_discount(
        &coupon.kind,
        coupon.value,
        coupon.min_order_paise,
        coupon.max_discount_paise,
        items_total,
    )?;
    sqlx::query("UPDATE coupons SET used_count = used_count + 1 WHERE code = $1")
        .bind(&normalized)
        .execute(&mut **tx)
        .await
        .map_err(ApiError::internal)?;
    Ok((discount, Some(normalized)))
}

async fn create_order(
    tx: &mut Transaction<'_, Postgres>,
    input: CreateOrderInput,
) -> Result<Value, ApiError> {
    let items_total: i32 = input
        .lines
        .iter()
        .map(|line| line.unit_price_paise * line.quantity)
        .sum();
    if items_total < input.shop.min_order_paise {
        return Err(ApiError::conflict(
            "below_min_order",
            "This order is below the shop's minimum order amount",
            Some(json!({
                "minOrderPaise": input.shop.min_order_paise,
                "itemsTotalPaise": items_total,
            })),
        ));
    }
    let (discount_paise, coupon_code) = price_coupon(tx, input.coupon_code, items_total).await?;
    let total = (items_total
        + input.shop.delivery_fee_paise
        + input.platform_fee_paise
        + percent_of(items_total, input.tax_bps)
        - discount_paise)
        .max(0);
    let tip_paise = clamp_tip(input.tip_paise, 100_000);
    let mut slot_id = None;
    let slots = sqlx::query_as::<_, (Uuid, i32)>(
        "SELECT id, capacity FROM shop_delivery_slots WHERE shop_id = $1 AND active",
    )
    .bind(input.shop.id)
    .fetch_all(&mut **tx)
    .await
    .map_err(ApiError::internal)?;
    if !slots.is_empty() {
        let requested = input.slot_id.ok_or_else(|| {
            ApiError::bad_request(
                "slot_required",
                "This shop delivers in time slots — choose one",
            )
        })?;
        let slot = slots
            .iter()
            .find(|slot| slot.0 == requested)
            .ok_or_else(|| {
                ApiError::bad_request(
                    "invalid_slot",
                    "That slot does not belong to this shop or is inactive",
                )
            })?;
        let used: i64 = sqlx::query_scalar(
            "SELECT count(*)::bigint FROM orders WHERE slot_id = $1 AND created_at::date = current_date AND status NOT IN ('CANCELLED','REFUNDED','CANCELLATION_REQUESTED')",
        )
        .bind(slot.0)
        .fetch_one(&mut **tx)
        .await
        .map_err(ApiError::internal)?;
        if used >= i64::from(slot.1) {
            return Err(ApiError::conflict(
                "slot_full",
                "That delivery slot is full today",
                None,
            ));
        }
        slot_id = Some(requested);
    }
    let scheduled_for = input
        .scheduled_for
        .map(|value| schedulable_time(&value, Utc::now()))
        .transpose()?;
    sqlx::query("INSERT INTO wallets (user_id, balance_paise) VALUES ($1, 0) ON CONFLICT (user_id) DO NOTHING")
        .bind(input.customer_id)
        .execute(&mut **tx)
        .await
        .map_err(ApiError::internal)?;
    let wallet_available: i32 =
        sqlx::query_scalar("SELECT balance_paise FROM wallets WHERE user_id = $1 FOR UPDATE")
            .bind(input.customer_id)
            .fetch_one(&mut **tx)
            .await
            .map_err(ApiError::internal)?;
    let wallet_requested = input.wallet_paise.unwrap_or(0).max(0);
    if wallet_requested > wallet_available {
        return Err(ApiError::conflict(
            "insufficient_wallet_balance",
            "Wallet balance too low",
            Some(json!({ "balancePaise": wallet_available })),
        ));
    }
    let commission = percent_of(
        items_total,
        setting_number(tx, "commission_bps", 600).await?,
    );
    let base_payout = setting_number(tx, "rider_payout_base_paise", 2000).await?;
    let per_km = setting_number(tx, "rider_payout_per_km_paise", 500).await?;
    let rider_payout =
        base_payout + ((input.delivery.distance_m as f64 / 1000.0) * per_km as f64).round() as i32;
    let wallet_applied = wallet_requested.min(total + tip_paise);
    let payable_now = total + tip_paise - wallet_applied;
    let payment_status = if payable_now <= 0 { "PAID" } else { "COD_DUE" };
    let pickup_code = generate_delivery_code();
    let delivery_code = generate_delivery_code();
    let mut order: Option<OrderRow> = None;
    for _ in 0..5 {
        let candidate = sqlx::query_as::<_, OrderRow>(
            r#"INSERT INTO orders (code, customer_id, shop_id, offer_id, address_id, status, mode,
                               items_total_paise, delivery_fee_paise, platform_fee_paise, tax_paise,
                               discount_paise, total_paise, commission_paise, rider_payout_paise, tip_paise,
                               payment_method, payment_status, pickup_otp_hash, delivery_otp_hash,
                               delivery_label, delivery_line1, delivery_line2, delivery_area, delivery_city,
                               delivery_pincode, delivery_instructions, delivery_lat, delivery_lng,
                               recipient_name, recipient_phone, coupon_code, scheduled_for, slot_id,
                               confirmed_at)
           VALUES ($1,$2,$3,NULL,$4,'CONFIRMED','FIXED',$5,$6,$7,$8,$9,$10,$11,$12,$13,'COD',$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,now())
           RETURNING *"#,
        )
        .bind(generate_order_code())
        .bind(input.customer_id)
        .bind(input.shop.id)
        .bind(input.delivery.address_id)
        .bind(items_total)
        .bind(input.shop.delivery_fee_paise)
        .bind(input.platform_fee_paise)
        .bind(percent_of(items_total, input.tax_bps))
        .bind(discount_paise)
        .bind(total)
        .bind(commission)
        .bind(rider_payout)
        .bind(tip_paise)
        .bind(payment_status)
        .bind(hash_secret(&pickup_code))
        .bind(hash_secret(&delivery_code))
        .bind(&input.delivery.label)
        .bind(&input.delivery.line1)
        .bind(&input.delivery.line2)
        .bind(&input.delivery.area)
        .bind(&input.delivery.city)
        .bind(&input.delivery.pincode)
        .bind(&input.delivery.instructions)
        .bind(input.delivery.lat)
        .bind(input.delivery.lng)
        .bind(&input.delivery.recipient_name)
        .bind(&input.delivery.recipient_phone)
        .bind(&coupon_code)
        .bind(scheduled_for)
        .bind(slot_id)
        .fetch_one(&mut **tx)
        .await;
        match candidate {
            Ok(row) => {
                order = Some(row);
                break;
            }
            Err(error) => {
                let Some(database_error) = error.as_database_error() else {
                    return Err(ApiError::internal(error));
                };
                if database_error.code().as_deref() == Some("23505")
                    && database_error.constraint() == Some("orders_code_key")
                {
                    continue;
                }
                return Err(ApiError::internal(error));
            }
        }
    }
    let order = order.ok_or_else(|| ApiError::internal("Could not allocate an order code"))?;
    if wallet_applied > 0 {
        sqlx::query("UPDATE wallets SET balance_paise = balance_paise - $2, updated_at = now() WHERE user_id = $1 AND balance_paise >= $2")
            .bind(input.customer_id)
            .bind(wallet_applied)
            .execute(&mut **tx)
            .await
            .map_err(ApiError::internal)?;
        sqlx::query("INSERT INTO wallet_transactions (user_id, type, amount_paise, reason, order_id) VALUES ($1, 'DEBIT', $2, 'ORDER_PAYMENT', $3)")
            .bind(input.customer_id)
            .bind(wallet_applied)
            .bind(order.id)
            .execute(&mut **tx)
            .await
            .map_err(ApiError::internal)?;
    }
    for line in &input.lines {
        let reserved = sqlx::query("UPDATE shop_products SET stock_qty = stock_qty - $2, updated_at = now() WHERE id = $1 AND stock_qty >= $2 RETURNING stock_qty")
            .bind(line.shop_product_id)
            .bind(line.quantity)
            .execute(&mut **tx)
            .await
            .map_err(ApiError::internal)?;
        if reserved.rows_affected() == 0 {
            return Err(ApiError::conflict(
                "insufficient_stock",
                format!("Stock changed for {}", line.name),
                Some(json!({ "shopProductId": line.shop_product_id })),
            ));
        }
        sqlx::query("INSERT INTO order_items (order_id, product_id, shop_product_id, name_snapshot, unit_snapshot, quantity, unit_price_paise, line_total_paise) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)")
            .bind(order.id)
            .bind(line.product_id)
            .bind(line.shop_product_id)
            .bind(&line.name)
            .bind(&line.unit)
            .bind(line.quantity)
            .bind(line.unit_price_paise)
            .bind(line.unit_price_paise * line.quantity)
            .execute(&mut **tx)
            .await
            .map_err(ApiError::internal)?;
        sqlx::query("INSERT INTO inventory_reservations (order_id, shop_product_id, quantity) VALUES ($1,$2,$3)")
            .bind(order.id)
            .bind(line.shop_product_id)
            .bind(line.quantity)
            .execute(&mut **tx)
            .await
            .map_err(ApiError::internal)?;
        sqlx::query("INSERT INTO inventory_movements (shop_product_id, delta, reason, order_id) VALUES ($1,$2,'ORDER_RESERVED',$3)")
            .bind(line.shop_product_id)
            .bind(-line.quantity)
            .bind(order.id)
            .execute(&mut **tx)
            .await
            .map_err(ApiError::internal)?;
    }
    sqlx::query("INSERT INTO order_events (order_id, from_status, to_status, actor_id, actor_role) VALUES ($1, NULL, 'CONFIRMED', $2, 'CUSTOMER')")
        .bind(order.id)
        .bind(input.customer_id)
        .execute(&mut **tx)
        .await
        .map_err(ApiError::internal)?;
    sqlx::query("INSERT INTO payments (order_id, provider, method, amount_paise, status) VALUES ($1, $2, $3, $4, $5)")
        .bind(order.id)
        .bind(if payment_status == "PAID" { "wallet" } else { "cash" })
        .bind(if payment_status == "PAID" { "WALLET" } else { "COD" })
        .bind(payable_now)
        .bind(payment_status)
        .execute(&mut **tx)
        .await
        .map_err(ApiError::internal)?;
    if scheduled_for.is_none() {
        sqlx::query("INSERT INTO delivery_jobs (order_id, status, payout_paise, tip_paise, distance_m, offered_at) VALUES ($1, 'OFFERED', $2, $3, $4, now())")
            .bind(order.id)
            .bind(rider_payout)
            .bind(tip_paise)
            .bind(input.delivery.distance_m)
            .execute(&mut **tx)
            .await
            .map_err(ApiError::internal)?;
    }
    present_order_detail(tx, order, delivery_code).await
}

async fn present_order_detail(
    tx: &mut Transaction<'_, Postgres>,
    order: OrderRow,
    delivery_code: String,
) -> Result<Value, ApiError> {
    let items = sqlx::query("SELECT * FROM order_items WHERE order_id = $1 ORDER BY name_snapshot")
        .bind(order.id)
        .fetch_all(&mut **tx)
        .await
        .map_err(ApiError::internal)?;
    let item_values: Vec<Value> = items
        .into_iter()
        .map(|row| {
            json!({
                "id": row.try_get::<Uuid,_>("id").unwrap(),
                "order_id": row.try_get::<Uuid,_>("order_id").unwrap(),
                "product_id": row.try_get::<Uuid,_>("product_id").unwrap(),
                "shop_product_id": row.try_get::<Uuid,_>("shop_product_id").unwrap(),
                "name_snapshot": row.try_get::<String,_>("name_snapshot").unwrap(),
                "unit_snapshot": row.try_get::<String,_>("unit_snapshot").unwrap(),
                "quantity": row.try_get::<i32,_>("quantity").unwrap(),
                "unit_price_paise": row.try_get::<i32,_>("unit_price_paise").unwrap(),
                "line_total_paise": row.try_get::<i32,_>("line_total_paise").unwrap(),
            })
        })
        .collect();
    let events = sqlx::query("SELECT from_status, to_status, actor_role, created_at FROM order_events WHERE order_id = $1 ORDER BY created_at")
        .bind(order.id)
        .fetch_all(&mut **tx)
        .await
        .map_err(ApiError::internal)?;
    let timeline: Vec<Value> = events
        .into_iter()
        .map(|row| {
            json!({
                "from_status": row.try_get::<Option<String>,_>("from_status").unwrap(),
                "to_status": row.try_get::<String,_>("to_status").unwrap(),
                "actor_role": row.try_get::<String,_>("actor_role").unwrap(),
                "created_at": iso(row.try_get::<DateTime<Utc>,_>("created_at").unwrap()),
            })
        })
        .collect();
    let job = sqlx::query(
        "SELECT id, status, rider_id, payout_paise FROM delivery_jobs WHERE order_id = $1",
    )
    .bind(order.id)
    .fetch_optional(&mut **tx)
    .await
    .map_err(ApiError::internal)?;
    let delivery = job
        .map(|row| {
            json!({
                "id": row.try_get::<Uuid,_>("id").unwrap(),
                "status": row.try_get::<String,_>("status").unwrap(),
                "rider_id": row.try_get::<Option<Uuid>,_>("rider_id").unwrap(),
                "payout_paise": row.try_get::<i32,_>("payout_paise").unwrap(),
            })
        })
        .unwrap_or(Value::Null);
    let shop = sqlx::query("SELECT id, name, area, lat, lng, phone FROM shops WHERE id = $1")
        .bind(order.shop_id)
        .fetch_one(&mut **tx)
        .await
        .map_err(ApiError::internal)?;
    let shop_value = json!({
        "id": shop.try_get::<Uuid,_>("id").unwrap(),
        "name": shop.try_get::<String,_>("name").unwrap(),
        "area": shop.try_get::<Option<String>,_>("area").unwrap(),
        "lat": shop.try_get::<f64,_>("lat").unwrap(),
        "lng": shop.try_get::<f64,_>("lng").unwrap(),
        "phone": shop.try_get::<Option<String>,_>("phone").unwrap(),
    });
    let address = if order.delivery_line1.is_some() {
        json!({
            "id": order.address_id,
            "label": order.delivery_label,
            "line1": order.delivery_line1,
            "line2": order.delivery_line2,
            "area": order.delivery_area,
            "city": order.delivery_city,
            "pincode": order.delivery_pincode,
            "lat": order.delivery_lat,
            "lng": order.delivery_lng,
            "delivery_instructions": order.delivery_instructions,
        })
    } else {
        Value::Null
    };
    let recipient = match (order.recipient_name, order.recipient_phone) {
        (Some(name), Some(phone)) => json!({ "name": name, "phone": phone }),
        _ => Value::Null,
    };
    Ok(json!({
        "id": order.id,
        "code": order.code,
        "status": order.status,
        "mode": order.mode,
        "shopId": order.shop_id,
        "customerId": order.customer_id,
        "totals": {
            "itemsTotalPaise": order.items_total_paise,
            "deliveryFeePaise": order.delivery_fee_paise,
            "platformFeePaise": order.platform_fee_paise,
            "taxPaise": order.tax_paise,
            "discountPaise": order.discount_paise,
            "totalPaise": order.total_paise,
        },
        "couponCode": order.coupon_code,
        "tipPaise": order.tip_paise,
        "scheduledFor": order.scheduled_for.map(iso),
        "commissionPaise": order.commission_paise,
        "riderPayoutPaise": order.rider_payout_paise,
        "payment": { "method": order.payment_method, "status": order.payment_status },
        "paymentStatus": order.payment_status,
        "placedAt": iso(order.placed_at),
        "confirmedAt": order.confirmed_at.map(iso),
        "deliveredAt": order.delivered_at.map(iso),
        "cancelledAt": order.cancelled_at.map(iso),
        "shop": shop_value,
        "address": address,
        "recipient": recipient,
        "items": item_values,
        "timeline": timeline,
        "delivery": delivery,
        "codeAccess": { "pickup": false, "delivery": true },
        "deliveryCode": delivery_code,
    }))
}

fn iso(value: DateTime<Utc>) -> String {
    value.to_rfc3339_opts(SecondsFormat::Millis, true)
}

fn generate_order_code() -> String {
    let mut rng = rand::thread_rng();
    let body: String = (0..6)
        .map(|_| ALPHABET[rng.gen_range(0..ALPHABET.len())] as char)
        .collect();
    format!("PKM-{body}")
}

fn generate_delivery_code() -> String {
    format!("{:06}", rand::thread_rng().gen_range(0..1_000_000))
}

fn hash_secret(secret: &str) -> String {
    let salt: [u8; 16] = rand::random();
    let params = Params::new(14, 8, 1, 64).expect("valid scrypt parameters");
    let mut output = [0_u8; 64];
    scrypt(secret.as_bytes(), &salt, &params, &mut output).expect("scrypt output length");
    format!("scrypt${}${}", hex::encode(salt), hex::encode(output))
}
