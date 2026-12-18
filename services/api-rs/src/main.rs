use api_rs::{AppState, catalog, config::Config, discovery, health, orders};
use axum::{
    Router,
    http::{HeaderValue, header::CACHE_CONTROL},
    routing::get,
};
use sqlx::postgres::PgPoolOptions;
use tower_http::{cors::CorsLayer, set_header::SetResponseHeaderLayer, trace::TraceLayer};

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    tracing_subscriber::fmt::init();
    let config = Config::from_env()?;
    let pool = PgPoolOptions::new()
        .max_connections(10)
        .connect(&config.database_url)
        .await?;
    let state = AppState {
        pool,
        config: config.clone(),
    };
    let app = Router::new()
        .route("/api/v1/health", get(health::health))
        .route("/api/v1/discovery/shops", get(discovery::nearby))
        .route(
            "/api/v1/discovery/serviceability",
            get(discovery::serviceability),
        )
        .route("/api/v1/catalog/categories", get(catalog::categories))
        .route("/api/v1/catalog/products", get(catalog::products))
        .route(
            "/api/v1/orders/checkout",
            axum::routing::post(orders::checkout),
        )
        .with_state(state)
        .layer(CorsLayer::permissive())
        .layer(SetResponseHeaderLayer::overriding(
            CACHE_CONTROL,
            HeaderValue::from_static("no-store"),
        ))
        .layer(TraceLayer::new_for_http());
    let address = std::net::SocketAddr::from(([127, 0, 0, 1], config.port));
    let listener = tokio::net::TcpListener::bind(address).await?;
    tracing::info!(%address, "api-rs listening (read-only pilot)");
    axum::serve(listener, app)
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await?;
    Ok(())
}
