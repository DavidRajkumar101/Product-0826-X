use std::collections::HashMap;

use axum::{
    Json,
    extract::{Query, State},
};
use serde::{Deserialize, Serialize};
use sqlx::{Postgres, QueryBuilder};
use uuid::Uuid;

use crate::{AppState, config::to_int, error::ApiError};

#[derive(Clone, Debug, sqlx::FromRow)]
struct CategoryRow {
    id: Uuid,
    parent_id: Option<Uuid>,
    name: String,
    slug: String,
    sort_order: i32,
}

#[derive(Serialize)]
pub struct CategoryView {
    id: Uuid,
    parent_id: Option<Uuid>,
    name: String,
    slug: String,
    sort_order: i32,
    children: Vec<CategoryView>,
}

fn build_categories(
    parent_id: Option<Uuid>,
    rows: &HashMap<Option<Uuid>, Vec<CategoryRow>>,
) -> Vec<CategoryView> {
    rows.get(&parent_id).map_or_else(Vec::new, |children| {
        children
            .iter()
            .map(|row| CategoryView {
                id: row.id,
                parent_id: row.parent_id,
                name: row.name.clone(),
                slug: row.slug.clone(),
                sort_order: row.sort_order,
                children: build_categories(Some(row.id), rows),
            })
            .collect()
    })
}

pub async fn categories(
    State(state): State<AppState>,
) -> Result<Json<Vec<CategoryView>>, ApiError> {
    let rows = sqlx::query_as::<_, CategoryRow>(
        "SELECT id, parent_id, name, slug, sort_order FROM categories WHERE is_active ORDER BY sort_order, name",
    )
    .fetch_all(&state.pool)
    .await
    .map_err(ApiError::internal)?;
    let mut by_parent: HashMap<Option<Uuid>, Vec<CategoryRow>> = HashMap::new();
    for row in rows {
        by_parent.entry(row.parent_id).or_default().push(row);
    }
    Ok(Json(build_categories(None, &by_parent)))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProductsQuery {
    q: Option<String>,
    category_id: Option<String>,
    min_price_paise: Option<String>,
    max_price_paise: Option<String>,
    limit: Option<String>,
    offset: Option<String>,
}

#[derive(sqlx::FromRow)]
struct ProductRow {
    id: Uuid,
    name: String,
    brand: Option<String>,
    unit: String,
    pack_size: Option<String>,
    image_url: Option<String>,
    category_id: Option<Uuid>,
    best_price_paise: Option<i32>,
    shop_count: i64,
}

#[derive(Serialize)]
struct ProductView {
    id: Uuid,
    name: String,
    brand: Option<String>,
    unit: String,
    pack_size: Option<String>,
    image_url: Option<String>,
    category_id: Option<Uuid>,
    best_price_paise: Option<i32>,
    shop_count: String,
}

impl From<ProductRow> for ProductView {
    fn from(row: ProductRow) -> Self {
        Self {
            id: row.id,
            name: row.name,
            brand: row.brand,
            unit: row.unit,
            pack_size: row.pack_size,
            image_url: row.image_url,
            category_id: row.category_id,
            best_price_paise: row.best_price_paise,
            shop_count: row.shop_count.to_string(),
        }
    }
}

#[derive(Serialize)]
pub struct ProductsResponse {
    items: Vec<ProductView>,
    limit: i32,
    offset: i32,
}

pub async fn products(
    State(state): State<AppState>,
    Query(query): Query<ProductsQuery>,
) -> Result<Json<ProductsResponse>, ApiError> {
    let limit = to_int(query.limit.as_deref(), 20, 50);
    let offset = to_int(query.offset.as_deref(), 0, 100_000);
    let min_price = query
        .min_price_paise
        .as_deref()
        .map(|value| to_int(Some(value), 0, 10_000_000));
    let max_price = query
        .max_price_paise
        .as_deref()
        .map(|value| to_int(Some(value), 0, 10_000_000));
    let best_price = r#"(SELECT min(sp.price_paise) FROM shop_products sp
                JOIN shops s ON s.id = sp.shop_id
                WHERE sp.product_id = p.id AND sp.is_available AND sp.stock_qty > 0
                  AND s.status = 'APPROVED' AND s.is_active AND s.is_open)"#;

    let mut builder: QueryBuilder<Postgres> = QueryBuilder::new(
        r#"SELECT p.id, p.name, p.brand, p.unit, p.pack_size, p.image_url, p.category_id,
                  (SELECT min(sp.price_paise) FROM shop_products sp
                    JOIN shops s ON s.id = sp.shop_id
                   WHERE sp.product_id = p.id AND sp.is_available AND sp.stock_qty > 0
                     AND s.status = 'APPROVED' AND s.is_active AND s.is_open) AS best_price_paise,
                  (SELECT count(DISTINCT sp.shop_id) FROM shop_products sp
                    JOIN shops s ON s.id = sp.shop_id
                   WHERE sp.product_id = p.id AND sp.is_available AND sp.stock_qty > 0
                     AND s.status = 'APPROVED' AND s.is_active AND s.is_open) AS shop_count
             FROM products p WHERE p.is_active"#,
    );
    if let Some(q) = query.q.filter(|value| !value.is_empty()) {
        let pattern = format!("%{}%", q.trim());
        builder.push(" AND (p.name ILIKE ");
        builder.push_bind(pattern.clone());
        builder.push(" OR coalesce(p.brand,'') ILIKE ");
        builder.push_bind(pattern);
        builder.push(")");
    }
    if let Some(category_id) = query.category_id.filter(|value| !value.is_empty()) {
        let id = Uuid::parse_str(&category_id).map_err(ApiError::internal)?;
        builder.push(" AND p.category_id = ");
        builder.push_bind(id);
    }
    if let Some(min_price) = min_price {
        builder.push(format!(" AND {best_price} >= "));
        builder.push_bind(min_price);
    }
    if let Some(max_price) = max_price {
        builder.push(format!(" AND (({best_price}) IS NULL OR {best_price} <= "));
        builder.push_bind(max_price);
        builder.push(")");
    }
    builder.push(" ORDER BY p.name LIMIT ");
    builder.push_bind(limit);
    builder.push(" OFFSET ");
    builder.push_bind(offset);

    let rows = builder
        .build_query_as::<ProductRow>()
        .fetch_all(&state.pool)
        .await
        .map_err(ApiError::internal)?;
    Ok(Json(ProductsResponse {
        items: rows.into_iter().map(ProductView::from).collect(),
        limit,
        offset,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn creates_empty_category_tree_without_a_root() {
        let rows = HashMap::new();
        assert!(build_categories(None, &rows).is_empty());
    }

    #[test]
    fn builds_nested_categories() {
        let root = Uuid::nil();
        let child = Uuid::from_u128(1);
        let mut rows: HashMap<Option<Uuid>, Vec<CategoryRow>> = HashMap::new();
        rows.insert(
            None,
            vec![CategoryRow {
                id: root,
                parent_id: None,
                name: "Food".into(),
                slug: "food".into(),
                sort_order: 1,
            }],
        );
        rows.insert(
            Some(root),
            vec![CategoryRow {
                id: child,
                parent_id: Some(root),
                name: "Milk".into(),
                slug: "milk".into(),
                sort_order: 1,
            }],
        );
        let tree = build_categories(None, &rows);
        assert_eq!(tree.len(), 1);
        assert_eq!(tree[0].children[0].name, "Milk");
        assert_eq!(tree[0].children[0].parent_id, Some(root));
    }
}
