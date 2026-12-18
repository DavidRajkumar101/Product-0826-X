use axum::{
    Json,
    extract::{Query, State},
};
use serde::{Deserialize, Serialize};

use crate::{
    AppState,
    config::{clamp_limit, coordinate, radius_json, radius_number},
    error::ApiError,
    shop::{ShopRow, ShopView, present_shop},
};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveryQuery {
    lat: Option<String>,
    lng: Option<String>,
    radius_m: Option<String>,
    limit: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveryResponse {
    center: Center,
    radius_m: serde_json::Value,
    distance_kind: &'static str,
    items: Vec<ShopView>,
}

#[derive(Serialize)]
struct Center {
    lat: f64,
    lng: f64,
}

pub async fn nearby(
    State(state): State<AppState>,
    Query(query): Query<DiscoveryQuery>,
) -> Result<Json<DiscoveryResponse>, ApiError> {
    let lat = coordinate(query.lat.as_deref(), "lat", -90.0, 90.0)?;
    let lng = coordinate(query.lng.as_deref(), "lng", -180.0, 180.0)?;
    let radius_m = radius_number(
        query.radius_m.as_deref(),
        state.config.shop_discovery_radius_m,
    );
    let limit = clamp_limit(
        query
            .limit
            .as_deref()
            .map(str::parse)
            .transpose()
            .map_err(|_| ApiError::bad_request("invalid_limit", "limit must be a number"))?,
        20,
        50,
    );
    let shops = sqlx::query_as::<_, ShopRow>(
        r#"SELECT s.*,
                  earth_distance(ll_to_earth($1, $2), ll_to_earth(s.lat, s.lng)) AS distance_m,
                  (SELECT count(*)::int FROM shop_products sp
                    WHERE sp.shop_id = s.id AND sp.is_available AND sp.stock_qty > 0) AS listing_count
             FROM shops s
            WHERE s.status = 'APPROVED'
              AND s.is_active
              AND ll_to_earth(s.lat, s.lng) <@ earth_box(ll_to_earth($1, $2), $3::float8)
              AND earth_distance(ll_to_earth($1, $2), ll_to_earth(s.lat, s.lng)) <= $3::float8
            ORDER BY (CASE WHEN s.is_open THEN 0 ELSE 1 END), distance_m
            LIMIT $4"#,
    )
    .bind(lat)
    .bind(lng)
    .bind(radius_m)
    .bind(limit)
    .fetch_all(&state.pool)
    .await
    .map_err(ApiError::internal)?;
    Ok(Json(DiscoveryResponse {
        center: Center { lat, lng },
        radius_m: radius_json(radius_m),
        distance_kind: "straight_line",
        items: shops.into_iter().map(present_shop).collect(),
    }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServiceabilityQuery {
    lat: Option<String>,
    lng: Option<String>,
    radius_m: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ServiceabilityResponse {
    serviceable: bool,
    shop_count: i64,
    open_shop_count: i64,
    radius_m: serde_json::Value,
}

#[derive(sqlx::FromRow)]
struct ServiceabilityRow {
    shop_count: i64,
    open_count: i64,
}

pub async fn serviceability(
    State(state): State<AppState>,
    Query(query): Query<ServiceabilityQuery>,
) -> Result<Json<ServiceabilityResponse>, ApiError> {
    let lat = coordinate(query.lat.as_deref(), "lat", -90.0, 90.0)?;
    let lng = coordinate(query.lng.as_deref(), "lng", -180.0, 180.0)?;
    let radius_m = radius_number(
        query.radius_m.as_deref(),
        state.config.shop_discovery_radius_m,
    );
    let row = sqlx::query_as::<_, ServiceabilityRow>(
        r#"SELECT count(*)::bigint AS shop_count,
                  count(*) FILTER (WHERE s.is_open)::bigint AS open_count
             FROM shops s
            WHERE s.status = 'APPROVED' AND s.is_active
              AND ll_to_earth(s.lat, s.lng) <@ earth_box(ll_to_earth($1, $2), $3::float8)
              AND earth_distance(ll_to_earth($1, $2), ll_to_earth(s.lat, s.lng)) <= $3::float8"#,
    )
    .bind(lat)
    .bind(lng)
    .bind(radius_m)
    .fetch_one(&state.pool)
    .await
    .map_err(ApiError::internal)?;
    Ok(Json(ServiceabilityResponse {
        serviceable: row.shop_count > 0,
        shop_count: row.shop_count,
        open_shop_count: row.open_count,
        radius_m: radius_json(radius_m),
    }))
}
