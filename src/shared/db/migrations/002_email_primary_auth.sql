-- Migration 002: Transition primary authentication identifier from mobile number to email address.
-- Makes phone optional/nullable and enforces required, case-insensitive unique email on users.

ALTER TABLE users
  ALTER COLUMN phone DROP NOT NULL;

UPDATE users
SET email = LOWER(
  COALESCE(NULLIF(TRIM(phone), ''), 'user-' || id::text) || '@mystylecloset.in'
)
WHERE email IS NULL OR TRIM(email) = '';

UPDATE users
SET email = LOWER(TRIM(email));

ALTER TABLE users
  ALTER COLUMN email SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_email_lower
  ON users (LOWER(TRIM(email)));
