-- Migration: 006_pin_photos_thumbnail_url.sql
-- Adds nullable thumbnail_url column to pin_photos for two-tier photo grid loading

ALTER TABLE pin_photos ADD COLUMN IF NOT EXISTS thumbnail_url TEXT;
