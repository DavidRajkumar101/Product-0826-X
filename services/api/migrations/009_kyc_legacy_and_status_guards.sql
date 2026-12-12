-- Restrict legacy approval to the explicitly seeded demo accounts. The laptop
-- database applied 008 before these guards were added, so this is a separate
-- forward migration rather than an edit-only correction.

UPDATE rider_profiles SET kyc_status = 'DRAFT', is_online = false
WHERE kyc_status = 'APPROVED'
  AND user_id NOT IN (SELECT id FROM users WHERE phone IN ('+919000000021','+919000000022'));

UPDATE shops SET status = 'DRAFT', is_open = false
WHERE status = 'APPROVED'
  AND NOT EXISTS (
    SELECT 1 FROM users u
    WHERE u.id = shops.owner_user_id
      AND u.phone IN ('+919000000011','+919000000012','+919000000013','+919000000014')
  );
