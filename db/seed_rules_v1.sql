INSERT INTO rule_versions (
  id,
  version,
  specialist_discount_pct,
  manager_discount_pct,
  net_total_limit_usd,
  confidence_min,
  stock_max_age_hours,
  export_max_age_hours,
  author,
  effective_at,
  created_at
) VALUES (
  '11111111-1111-4111-8111-111111111111',
  1,
  15,
  25,
  25000,
  0.85,
  24,
  36,
  'system',
  '2026-10-12T09:30:00-05:00',
  '2026-10-12T09:30:00-05:00'
)
ON CONFLICT (version) DO NOTHING;
