-- Migration: 007_performance_indexes.sql
-- Adds indexes for fast team memberships, dashboard pins filtering, comments, and audit log lookups

CREATE INDEX IF NOT EXISTS idx_project_members_user_id ON project_members(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_pin_id ON audit_logs(pin_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pins_status ON pins(status);
CREATE INDEX IF NOT EXISTS idx_pins_assigned_user ON pins(assigned_to_user_id);
CREATE INDEX IF NOT EXISTS idx_comments_author_id ON comments(author_id);
