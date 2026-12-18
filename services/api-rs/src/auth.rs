use jsonwebtoken::{Algorithm, DecodingKey, Validation, decode};
use serde::Deserialize;
use uuid::Uuid;

use crate::error::ApiError;

#[derive(Debug, Deserialize)]
struct Claims {
    sub: Uuid,
    #[allow(dead_code)]
    phone: String,
    role: String,
    typ: String,
}

pub fn customer_from_header(secret: &str, authorization: Option<&str>) -> Result<Uuid, ApiError> {
    let token = authorization
        .and_then(|value| value.strip_prefix("Bearer "))
        .ok_or_else(|| ApiError::unauthorized("unauthorized", "Authentication required"))?;
    let mut validation = Validation::new(Algorithm::HS256);
    validation.iss = Some(std::collections::HashSet::from(["nego".to_string()]));
    validation.required_spec_claims.insert("sub".into());
    validation.required_spec_claims.insert("phone".into());
    validation.required_spec_claims.insert("role".into());
    validation.required_spec_claims.insert("typ".into());
    let claims = decode::<Claims>(
        token,
        &DecodingKey::from_secret(secret.as_bytes()),
        &validation,
    )
    .map_err(|_| ApiError::unauthorized("unauthorized", "Invalid or expired token"))?
    .claims;
    if claims.typ != "access" || claims.role != "CUSTOMER" {
        return Err(ApiError::forbidden(
            "customer_required",
            "Customer access required",
        ));
    }
    Ok(claims.sub)
}

#[cfg(test)]
mod tests {
    use super::*;
    use jsonwebtoken::{EncodingKey, Header, encode};
    use serde::Serialize;

    #[derive(Serialize)]
    struct TestClaims<'a> {
        sub: Uuid,
        phone: &'a str,
        role: &'a str,
        typ: &'a str,
        exp: usize,
        iss: &'a str,
    }

    fn token(secret: &str, role: &'static str, typ: &'static str, exp: usize) -> String {
        encode(
            &Header::default(),
            &TestClaims {
                sub: Uuid::nil(),
                phone: "+919000000001",
                role,
                typ,
                exp,
                iss: "nego",
            },
            &EncodingKey::from_secret(secret.as_bytes()),
        )
        .unwrap()
    }

    #[test]
    fn accepts_customer_access_tokens() {
        let exp = usize::MAX / 2;
        let token = token("secret", "CUSTOMER", "access", exp);
        assert_eq!(
            customer_from_header("secret", Some(&format!("Bearer {token}"))).unwrap(),
            Uuid::nil()
        );
    }

    #[test]
    fn rejects_wrong_signature_role_type_and_expiry() {
        let exp = usize::MAX / 2;
        assert!(
            customer_from_header(
                "wrong",
                Some(&format!(
                    "Bearer {}",
                    token("secret", "CUSTOMER", "access", exp)
                ))
            )
            .is_err()
        );
        assert!(
            customer_from_header(
                "secret",
                Some(&format!(
                    "Bearer {}",
                    token("secret", "MERCHANT", "access", exp)
                ))
            )
            .is_err()
        );
        assert!(
            customer_from_header(
                "secret",
                Some(&format!(
                    "Bearer {}",
                    token("secret", "CUSTOMER", "refresh", exp)
                ))
            )
            .is_err()
        );
        assert!(
            customer_from_header(
                "secret",
                Some(&format!(
                    "Bearer {}",
                    token("secret", "CUSTOMER", "access", 1)
                ))
            )
            .is_err()
        );
        assert!(customer_from_header("secret", None).is_err());
        let wrong_issuer = encode(
            &Header::default(),
            &TestClaims {
                sub: Uuid::nil(),
                phone: "+919000000001",
                role: "CUSTOMER",
                typ: "access",
                exp: usize::MAX / 2,
                iss: "other",
            },
            &EncodingKey::from_secret(b"secret"),
        )
        .unwrap();
        assert!(customer_from_header("secret", Some(&format!("Bearer {wrong_issuer}"))).is_err());
    }
}
