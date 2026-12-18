use std::sync::OnceLock;
use std::time::Instant;

use axum::{Json, extract::State};
use chrono::{SecondsFormat, Utc};
use serde::Serialize;

use crate::{AppState, error::ApiError};

static STARTED_AT: OnceLock<Instant> = OnceLock::new();

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HealthResponse {
    pub ok: bool,
    pub service: &'static str,
    pub version: &'static str,
    pub database: &'static str,
    pub latency_ms: u128,
    pub uptime_seconds: u64,
    pub time: String,
}

pub async fn health(State(state): State<AppState>) -> Result<Json<HealthResponse>, ApiError> {
    let started = Instant::now();
    sqlx::query("SELECT 1")
        .execute(&state.pool)
        .await
        .map_err(ApiError::internal)?;
    Ok(Json(HealthResponse {
        ok: true,
        service: "nego-api",
        version: "0.1.0",
        database: "up",
        latency_ms: started.elapsed().as_millis(),
        uptime_seconds: STARTED_AT.get_or_init(Instant::now).elapsed().as_secs(),
        time: Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true),
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn health_json_matches_public_contract() {
        let response = HealthResponse {
            ok: true,
            service: "nego-api",
            version: "0.1.0",
            database: "up",
            latency_ms: 1,
            uptime_seconds: 2,
            time: "2026-12-18T00:00:00.000Z".into(),
        };
        let value = serde_json::to_value(response).unwrap();
        assert_eq!(value["service"], "nego-api");
        assert_eq!(value["database"], "up");
        assert_eq!(value["latencyMs"], 1);
        assert_eq!(value["uptimeSeconds"], 2);
        assert!(value.get("latency_ms").is_none());
    }
}
