use rust_decimal::Decimal;
use rust_decimal::prelude::ToPrimitive;
use serde::Serialize;
use uuid::Uuid;

#[derive(Debug, sqlx::FromRow)]
pub struct ShopRow {
    pub id: Uuid,
    pub name: String,
    pub slug: String,
    pub description: Option<String>,
    pub phone: Option<String>,
    pub address_line: String,
    pub area: Option<String>,
    pub city: String,
    pub pincode: Option<String>,
    pub lat: f64,
    pub lng: f64,
    pub status: String,
    pub photo_mime: Option<String>,
    pub is_active: bool,
    pub is_open: bool,
    pub opens_at: chrono::NaiveTime,
    pub closes_at: chrono::NaiveTime,
    pub rating: Decimal,
    pub rating_count: i32,
    pub prep_time_minutes: i32,
    pub delivery_fee_paise: i32,
    pub min_order_paise: i32,
    #[sqlx(default)]
    pub distance_m: Option<f64>,
    #[sqlx(default)]
    pub listing_count: Option<i32>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AddressView {
    line: String,
    area: Option<String>,
    city: String,
    pincode: Option<String>,
    lat: f64,
    lng: f64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HoursView {
    opens_at: String,
    closes_at: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShopView {
    id: Uuid,
    name: String,
    slug: String,
    description: Option<String>,
    phone: Option<String>,
    address: AddressView,
    status: String,
    is_active: bool,
    is_open: bool,
    photo_url: Option<String>,
    is_accepting_orders: bool,
    hours: HoursView,
    rating: f64,
    rating_count: i32,
    prep_time_minutes: i32,
    delivery_fee_paise: i32,
    min_order_paise: i32,
    #[serde(skip_serializing_if = "Option::is_none")]
    distance_m: Option<i64>,
    listing_count: i32,
}

pub fn present_shop(shop: ShopRow) -> ShopView {
    let approved_active = shop.status == "APPROVED" && shop.is_active;
    let photo_url = if shop.photo_mime.is_some() && approved_active {
        Some(format!("/shops/{}/photo", shop.id))
    } else {
        None
    };
    ShopView {
        id: shop.id,
        name: shop.name,
        slug: shop.slug,
        description: shop.description,
        phone: shop.phone,
        address: AddressView {
            line: shop.address_line,
            area: shop.area,
            city: shop.city,
            pincode: shop.pincode,
            lat: shop.lat,
            lng: shop.lng,
        },
        status: shop.status,
        is_active: shop.is_active,
        is_open: shop.is_open,
        photo_url,
        is_accepting_orders: approved_active && shop.is_open,
        hours: HoursView {
            opens_at: shop.opens_at.format("%H:%M:%S").to_string(),
            closes_at: shop.closes_at.format("%H:%M:%S").to_string(),
        },
        rating: shop.rating.to_f64().unwrap_or(0.0),
        rating_count: shop.rating_count,
        prep_time_minutes: shop.prep_time_minutes,
        delivery_fee_paise: shop.delivery_fee_paise,
        min_order_paise: shop.min_order_paise,
        distance_m: shop.distance_m.map(|distance| distance.round() as i64),
        listing_count: shop.listing_count.unwrap_or(0),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::NaiveTime;
    use rust_decimal::Decimal;

    fn row() -> ShopRow {
        ShopRow {
            id: Uuid::nil(),
            name: "Test shop".into(),
            slug: "test-shop".into(),
            description: None,
            phone: None,
            address_line: "T. Nagar".into(),
            area: Some("T. Nagar".into()),
            city: "Chennai".into(),
            pincode: Some("600017".into()),
            lat: 13.0,
            lng: 80.0,
            status: "APPROVED".into(),
            photo_mime: Some("image/jpeg".into()),
            is_active: true,
            is_open: true,
            opens_at: NaiveTime::from_hms_opt(8, 0, 0).unwrap(),
            closes_at: NaiveTime::from_hms_opt(22, 0, 0).unwrap(),
            rating: Decimal::new(45, 1),
            rating_count: 6,
            prep_time_minutes: 12,
            delivery_fee_paise: 2000,
            min_order_paise: 0,
            distance_m: Some(148.4),
            listing_count: Some(21),
        }
    }

    #[test]
    fn presents_shop_with_distance_photo_and_counts() {
        let value = serde_json::to_value(present_shop(row())).unwrap();
        assert_eq!(value["photoUrl"], format!("/shops/{}/photo", Uuid::nil()));
        assert_eq!(value["distanceM"], 148);
        assert_eq!(value["listingCount"], 21);
        assert_eq!(value["rating"], 4.5);
        assert_eq!(value["isAcceptingOrders"], true);
        assert_eq!(value["hours"]["opensAt"], "08:00:00");
    }
}
