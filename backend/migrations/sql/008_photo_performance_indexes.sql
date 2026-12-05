-- 008_photo_performance_indexes.sql
-- Composite & chronological indexes accelerating project_photos joins and pin photo feeds.

CREATE INDEX IF NOT EXISTS idx_pin_photos_pin_created ON pin_photos(pin_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pin_photos_created_at ON pin_photos(created_at DESC);
