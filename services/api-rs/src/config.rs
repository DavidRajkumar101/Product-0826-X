use crate::error::ApiError;

#[derive(Clone, Debug)]
pub struct Config {
    pub database_url: String,
    pub port: u16,
    pub shop_discovery_radius_m: i32,
    pub jwt_secret: String,
}

impl Config {
    pub fn from_env() -> Result<Self, Box<dyn std::error::Error>> {
        let database_url = std::env::var("DATABASE_URL")?;
        let port = std::env::var("PORT")
            .ok()
            .map_or(Ok(3001), |value| value.parse())?;
        let shop_discovery_radius_m = std::env::var("SHOP_DISCOVERY_RADIUS_M")
            .ok()
            .map_or(Ok(1000), |value| value.parse())?;
        let jwt_secret =
            std::env::var("JWT_SECRET").unwrap_or_else(|_| "dev-only-change-me".into());
        Ok(Self {
            database_url,
            port,
            shop_discovery_radius_m,
            jwt_secret,
        })
    }
}

pub fn clamp_radius(value: Option<i32>, fallback: i32) -> i32 {
    value.unwrap_or(fallback).clamp(100, 10_000)
}

pub fn clamp_limit(value: Option<i32>, fallback: i32, maximum: i32) -> i32 {
    value.unwrap_or(fallback).clamp(1, maximum)
}

/** Matches Number(radiusM) followed by clamping and JSON serialization in NestJS. */
pub fn radius_number(value: Option<&str>, fallback: i32) -> f64 {
    let parsed = match value {
        None | Some("") => f64::from(fallback),
        Some(value) if value.trim().is_empty() => 0.0,
        Some(value) => value.parse::<f64>().unwrap_or(f64::NAN),
    };
    if parsed.is_nan() {
        f64::NAN
    } else {
        parsed.clamp(100.0, 10_000.0)
    }
}

pub fn radius_json(value: f64) -> serde_json::Value {
    if !value.is_finite() {
        serde_json::Value::Null
    } else if value.fract() == 0.0 {
        serde_json::Value::from(value as i32)
    } else {
        serde_json::Value::from(value)
    }
}

pub fn coordinate(value: Option<&str>, name: &str, min: f64, max: f64) -> Result<f64, ApiError> {
    let Some(value) = value else {
        return Err(ApiError::bad_request(
            "invalid_coordinate",
            format!("{name} is required and must be between {min} and {max}"),
        ));
    };
    let parsed = js_number(value).ok_or_else(|| {
        ApiError::bad_request(
            "invalid_coordinate",
            format!("{name} is required and must be between {min} and {max}"),
        )
    })?;
    if parsed < min || parsed > max {
        return Err(ApiError::bad_request(
            "invalid_coordinate",
            format!("{name} is required and must be between {min} and {max}"),
        ));
    }
    Ok(parsed)
}

pub fn optional_radius(value: Option<&str>) -> Result<Option<i32>, ApiError> {
    let Some(value) = value else { return Ok(None) };
    if value.is_empty() {
        return Ok(None);
    }
    let parsed = js_number(value)
        .ok_or_else(|| ApiError::bad_request("invalid_radius", "radiusM must be a number"))?;
    if parsed < i32::MIN as f64 || parsed > i32::MAX as f64 {
        return Err(ApiError::bad_request(
            "invalid_radius",
            "radiusM must be a number",
        ));
    }
    Ok(Some(parsed.trunc() as i32))
}

pub fn to_int(value: Option<&str>, fallback: i32, maximum: i32) -> i32 {
    let Some(value) = value else { return fallback };
    let Some(parsed) = js_number(value) else {
        return fallback;
    };
    if parsed < 0.0 {
        return fallback;
    }
    (parsed.floor() as i64).min(i64::from(maximum)) as i32
}

/** Number() semantics needed by the current controller: blank/whitespace is zero. */
fn js_number(value: &str) -> Option<f64> {
    if value.trim().is_empty() {
        return Some(0.0);
    }
    value
        .parse::<f64>()
        .ok()
        .filter(|number| number.is_finite())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clamps_radius_and_limits() {
        assert_eq!(clamp_radius(Some(0), 1000), 100);
        assert_eq!(clamp_radius(Some(50_000), 1000), 10_000);
        assert_eq!(clamp_radius(None, 1000), 1000);
        assert_eq!(clamp_limit(Some(0), 20, 50), 1);
        assert_eq!(clamp_limit(Some(500), 20, 50), 50);
    }

    #[test]
    fn validates_coordinates_with_javascript_number_rules() {
        assert_eq!(coordinate(Some(""), "lat", -90.0, 90.0).unwrap(), 0.0);
        assert_eq!(coordinate(Some("  "), "lat", -90.0, 90.0).unwrap(), 0.0);
        assert!(coordinate(None, "lat", -90.0, 90.0).is_err());
        assert!(coordinate(Some("NaN"), "lat", -90.0, 90.0).is_err());
        assert!(coordinate(Some("91"), "lat", -90.0, 90.0).is_err());
    }

    #[test]
    fn validates_optional_radius_and_product_integers() {
        assert_eq!(optional_radius(None).unwrap(), None);
        assert_eq!(optional_radius(Some("")).unwrap(), None);
        assert_eq!(optional_radius(Some("1500")).unwrap(), Some(1500));
        assert!(optional_radius(Some("nope")).is_err());
        assert_eq!(to_int(Some("-1"), 20, 50), 20);
        assert_eq!(to_int(Some("2.9"), 20, 50), 2);
        assert_eq!(to_int(Some("500"), 20, 50), 50);
        assert_eq!(radius_number(Some("1500.5"), 1000), 1500.5);
        assert_eq!(radius_json(1500.5), serde_json::json!(1500.5));
        assert_eq!(radius_json(f64::NAN), serde_json::Value::Null);
    }
}
