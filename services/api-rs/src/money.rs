use chrono::{DateTime, Utc};
use serde_json::Value;

use crate::error::ApiError;

pub fn percent_of(amount: i32, bps: i32) -> i32 {
    ((i64::from(amount) * i64::from(bps) + 5_000) / 10_000) as i32
}

pub fn clamp_tip(value: Option<i32>, maximum: i32) -> i32 {
    value.unwrap_or(0).clamp(0, maximum)
}

pub fn coupon_discount(
    kind: &str,
    value: i32,
    min_order: i32,
    max_discount: Option<i32>,
    items_total: i32,
) -> Result<i32, ApiError> {
    if items_total < min_order {
        return Err(ApiError::conflict(
            "coupon_min_order",
            format!("This coupon needs a ₹{} minimum basket", min_order / 100),
            None,
        ));
    }
    let mut discount = if kind == "PERCENT" {
        (i64::from(items_total) * i64::from(value) / 10_000) as i32
    } else {
        value
    };
    if let Some(maximum) = max_discount {
        discount = discount.min(maximum);
    }
    Ok(discount.min(items_total))
}

pub fn schedulable_time(iso: &str, now: DateTime<Utc>) -> Result<DateTime<Utc>, ApiError> {
    let parsed = DateTime::parse_from_rfc3339(iso).map_err(|_| {
        ApiError::bad_request(
            "scheduled_window",
            "Scheduled orders must be between 30 minutes and 7 days from now",
        )
    })?;
    if parsed < now + chrono::Duration::minutes(30) || parsed > now + chrono::Duration::days(7) {
        return Err(ApiError::bad_request(
            "scheduled_window",
            "Scheduled orders must be between 30 minutes and 7 days from now",
        ));
    }
    Ok(parsed.with_timezone(&Utc))
}

pub fn stable_stringify(value: &Value) -> String {
    match value {
        Value::Array(values) => format!(
            "[{}]",
            values
                .iter()
                .map(stable_stringify)
                .collect::<Vec<_>>()
                .join(",")
        ),
        Value::Object(values) => {
            let mut entries: Vec<_> = values.iter().collect();
            entries.sort_by_key(|(left, _)| *left);
            format!(
                "{{{}}}",
                entries
                    .into_iter()
                    .map(|(key, value)| format!(
                        "{}:{}",
                        serde_json::to_string(key).unwrap(),
                        stable_stringify(value)
                    ))
                    .collect::<Vec<_>>()
                    .join(",")
            )
        }
        _ => serde_json::to_string(value).unwrap(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn computes_paise_and_tip_without_floats() {
        assert_eq!(percent_of(10_001, 500), 500);
        assert_eq!(percent_of(100, 50), 1);
        assert_eq!(clamp_tip(Some(-50), 100_000), 0);
        assert_eq!(clamp_tip(Some(499), 100_000), 499);
        assert_eq!(clamp_tip(Some(100_001), 100_000), 100_000);
    }

    #[test]
    fn prices_coupons_and_schedule() {
        assert_eq!(
            coupon_discount("PERCENT", 1000, 0, Some(1500), 20_000).unwrap(),
            1500
        );
        assert_eq!(coupon_discount("FLAT", 500, 0, None, 20_000).unwrap(), 500);
        assert!(coupon_discount("FLAT", 500, 30_000, None, 20_000).is_err());
        let now = Utc::now();
        assert!(schedulable_time(&(now + chrono::Duration::minutes(45)).to_rfc3339(), now).is_ok());
        assert!(
            schedulable_time(&(now + chrono::Duration::minutes(10)).to_rfc3339(), now).is_err()
        );
        assert!(schedulable_time("not-a-date", now).is_err());
    }

    #[test]
    fn stable_json_matches_nested_key_order() {
        let value = json!({"z":1,"a":{"b":2,"a":null},"list":[{"z":3,"a":4}]});
        assert_eq!(
            stable_stringify(&value),
            r#"{"a":{"a":null,"b":2},"list":[{"a":4,"z":3}],"z":1}"#
        );
    }
}
