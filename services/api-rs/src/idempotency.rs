use axum::http::StatusCode;
use serde_json::Value;
use sqlx::PgPool;
use uuid::Uuid;

use crate::{
    error::ApiError,
    money::stable_stringify,
    orders::{CheckoutInput, checkout_fixed},
};

pub async fn run_checkout(
    pool: &PgPool,
    key: Option<&str>,
    user_id: Uuid,
    body: &Value,
    input: CheckoutInput,
) -> Result<(StatusCode, Value), ApiError> {
    let request_hash = stable_stringify(body);
    let mut tx = pool.begin().await.map_err(ApiError::internal)?;
    if let Some(key) = key {
        sqlx::query("SELECT pg_advisory_xact_lock(hashtext($1))")
            .bind(format!("{user_id}:{key}"))
            .execute(&mut *tx)
            .await
            .map_err(ApiError::internal)?;
        let existing = sqlx::query_as::<_, (String, Value, i32)>(
            "SELECT request_hash, response, status_code FROM idempotency_records WHERE key = $1 AND user_id = $2",
        )
        .bind(key)
        .bind(user_id)
        .fetch_optional(&mut *tx)
        .await
        .map_err(ApiError::internal)?;
        if let Some((existing_hash, response, status)) = existing {
            if existing_hash != request_hash {
                return Err(ApiError::conflict(
                    "idempotency_key_reused",
                    "This Idempotency-Key was already used with a different request body",
                    None,
                ));
            }
            let status = StatusCode::from_u16(status as u16).map_err(ApiError::internal)?;
            return Ok((status, response));
        }
    }

    let response = checkout_fixed(&mut tx, user_id, input).await?;
    if let Some(key) = key {
        sqlx::query(
            "INSERT INTO idempotency_records (key, user_id, endpoint, request_hash, response, status_code) VALUES ($1, $2, $3, $4, $5::jsonb, $6)",
        )
        .bind(key)
        .bind(user_id)
        .bind("POST /orders/checkout")
        .bind(request_hash)
        .bind(response.clone())
        .bind(201_i32)
        .execute(&mut *tx)
        .await
        .map_err(ApiError::internal)?;
    }
    tx.commit().await.map_err(ApiError::internal)?;
    Ok((StatusCode::CREATED, response))
}
