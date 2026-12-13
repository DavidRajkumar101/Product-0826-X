-- Wave 2 (trust & post-purchase): POD photos, order issues/refunds, Help & Support.

ALTER TABLE delivery_jobs
  ADD COLUMN IF NOT EXISTS pod_photo bytea,
  ADD COLUMN IF NOT EXISTS pod_photo_mime text,
  ADD COLUMN IF NOT EXISTS pod_photo_at timestamptz;

ALTER TABLE payments
  ADD COLUMN IF NOT EXISTS refunded_paise integer NOT NULL DEFAULT 0 CHECK (refunded_paise >= 0);

-- One issue per order; refunds are capped at the paid amount server-side.
CREATE TABLE IF NOT EXISTS issues (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id        uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  reporter_id     uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  reporter_role   text NOT NULL CHECK (reporter_role IN ('CUSTOMER','RIDER','MERCHANT')),
  type            text NOT NULL CHECK (type IN ('DAMAGED','MISSING','LATE','WRONG_ITEM','OTHER')),
  description     text NOT NULL,
  status          text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','ACKNOWLEDGED','RESOLVED','REJECTED')),
  refund_paise    integer NOT NULL DEFAULT 0 CHECK (refund_paise >= 0),
  resolved_by     uuid REFERENCES users(id) ON DELETE SET NULL,
  resolution_note text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (order_id)
);
CREATE INDEX IF NOT EXISTS issues_status_idx ON issues (status, created_at DESC);

-- Help & Support: role-agnostic tickets with one shared admin inbox.
-- Support conversations are deliberately separate from order chat.
CREATE TABLE IF NOT EXISTS support_tickets (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role            text NOT NULL,
  subject         text NOT NULL,
  status          text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN','IN_PROGRESS','RESOLVED','CLOSED')),
  last_message_at timestamptz NOT NULL DEFAULT now(),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS support_tickets_user_idx ON support_tickets (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS support_tickets_inbox_idx ON support_tickets (status, last_message_at DESC);

CREATE TABLE IF NOT EXISTS support_messages (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id   uuid NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  sender_id   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sender_role text NOT NULL,
  body        text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS support_messages_ticket_idx ON support_messages (ticket_id, created_at);
