pub mod auth;
pub mod catalog;
pub mod config;
pub mod discovery;
pub mod error;
pub mod health;
pub mod idempotency;
pub mod money;
pub mod orders;
pub mod shop;

use sqlx::PgPool;

#[derive(Clone)]
pub struct AppState {
    pub pool: PgPool,
    pub config: config::Config,
}
