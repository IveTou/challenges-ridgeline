CREATE TABLE IF NOT EXISTS schema_migrations (
  id text PRIMARY KEY,
  applied_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS rule_versions (
  id uuid PRIMARY KEY,
  version integer NOT NULL UNIQUE,
  specialist_discount_pct numeric NOT NULL,
  manager_discount_pct numeric NOT NULL,
  net_total_limit_usd numeric NOT NULL,
  confidence_min numeric NOT NULL,
  stock_max_age_hours numeric NOT NULL,
  export_max_age_hours numeric NOT NULL,
  author text NOT NULL,
  effective_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS approvals (
  id uuid PRIMARY KEY,
  draft_id text NOT NULL,
  rfq_id text NOT NULL,
  status text NOT NULL,
  required_role text NOT NULL,
  routed_approver_id text NOT NULL,
  backup_used boolean NOT NULL,
  processed_result jsonb NOT NULL,
  decided_by text,
  decided_at timestamptz,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id uuid PRIMARY KEY,
  actor text NOT NULL,
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text,
  occurred_at timestamptz NOT NULL,
  status_before text,
  status_after text,
  error text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE OR REPLACE FUNCTION audit_log_append_only()
RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS audit_log_no_update ON audit_log;
CREATE TRIGGER audit_log_no_update
BEFORE UPDATE OR DELETE ON audit_log
FOR EACH ROW EXECUTE PROCEDURE audit_log_append_only();
