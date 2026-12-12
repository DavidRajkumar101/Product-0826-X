-- Mutual post-order feedback with mandatory admin moderation.
-- Aggregate ratings are maintained by FeedbackService from APPROVED rows only.

CREATE TABLE order_feedback (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id         uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  reviewer_user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reviewer_role    text NOT NULL CHECK (reviewer_role IN ('CUSTOMER','MERCHANT','RIDER')),
  target_role      text NOT NULL CHECK (target_role IN ('SHOP','CUSTOMER','RIDER')),
  target_user_id   uuid REFERENCES users(id) ON DELETE CASCADE,
  target_shop_id   uuid REFERENCES shops(id) ON DELETE CASCADE,
  rating           integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment          text CHECK (
    comment IS NULL OR (char_length(comment) <= 500 AND btrim(comment) = comment)
  ),
  status           text NOT NULL DEFAULT 'PENDING'
                   CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  moderated_by     uuid REFERENCES users(id) ON DELETE SET NULL,
  moderated_at     timestamptz,
  moderation_note  text CHECK (
    moderation_note IS NULL OR
    (char_length(moderation_note) <= 500 AND btrim(moderation_note) = moderation_note)
  ),
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT order_feedback_one_per_target
    UNIQUE (order_id, reviewer_user_id, target_role),
  CONSTRAINT order_feedback_direction_check CHECK (
    (reviewer_role = 'CUSTOMER' AND target_role IN ('SHOP','RIDER')) OR
    (reviewer_role = 'MERCHANT' AND target_role IN ('CUSTOMER','RIDER')) OR
    (reviewer_role = 'RIDER' AND target_role IN ('CUSTOMER','SHOP'))
  ),
  CONSTRAINT order_feedback_target_check CHECK (
    (target_role = 'SHOP' AND target_shop_id IS NOT NULL AND target_user_id IS NULL) OR
    (target_role IN ('CUSTOMER','RIDER') AND target_user_id IS NOT NULL AND target_shop_id IS NULL)
  ),
  CONSTRAINT order_feedback_no_self_review CHECK (
    target_user_id IS NULL OR reviewer_user_id <> target_user_id
  )
);

CREATE INDEX order_feedback_order_idx
  ON order_feedback (order_id, status, created_at);
CREATE INDEX order_feedback_target_shop_idx
  ON order_feedback (target_shop_id) WHERE target_shop_id IS NOT NULL;
CREATE INDEX order_feedback_target_user_idx
  ON order_feedback (target_user_id) WHERE target_user_id IS NOT NULL;
CREATE INDEX order_feedback_status_created_idx
  ON order_feedback (status, created_at);

CREATE TRIGGER order_feedback_set_updated_at
  BEFORE UPDATE ON order_feedback
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
