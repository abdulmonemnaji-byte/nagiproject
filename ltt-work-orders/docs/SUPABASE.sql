-- ============================================================================
-- ترقية التخزين إلى قاعدة بيانات حقيقية (Supabase Postgres)
-- ----------------------------------------------------------------------------
-- شغّل هذا السكربت في محرّر SQL داخل مشروع Supabase، ثم ضع في .env.local:
--
--   NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
--   SUPABASE_SERVICE_ROLE_KEY=...        # خادمي فقط، لا يصل إلى المتصفح
--
-- التطبيق يبدّل الوضع تلقائياً بلا تعديل أي سطر شيفرة (lib/store.ts).
--
-- ملاحظة مهمة: الجداول تبدأ فارغة. البيانات الاصطناعية تُولَّد في وضع الذاكرة
-- فقط. لتعبئة القاعدة، شغّل التطبيق في وضع الذاكرة، صدّر CSV من /api/export،
-- ثم استورده من واجهة Supabase — أو اكتب سكربت تعبئة يستدعي POST /api/records.
-- ============================================================================

-- أوامر العمل ---------------------------------------------------------------
create table if not exists work_orders (
  id                text primary key,
  status            text not null default 'new',
  priority          text not null default 'medium',
  source            text,
  type              text,
  station_code      text,
  region            text,
  site              text,
  equipment_type    text,
  description       text,
  team_code         text default '',
  technician_code   text default '',
  delay_reason      text default '',
  notes             text default '',
  supervisor_notes  text default '',
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  dispatched_at     timestamptz,
  acknowledged_at   timestamptz,
  started_at        timestamptz,
  completed_at      timestamptz,
  closed_at         timestamptz,
  reassign_count    integer not null default 0,
  escalated         boolean not null default false,
  attachments       jsonb not null default '[]'::jsonb,
  ai                jsonb
);

-- الفهارس تتبع أنماط الاستعلام الفعلية في lib/query.ts و lib/ops.ts
create index if not exists work_orders_created_idx  on work_orders (created_at desc);
create index if not exists work_orders_status_idx   on work_orders (status);
create index if not exists work_orders_team_idx     on work_orders (team_code);
create index if not exists work_orders_station_idx  on work_orders (station_code);
create index if not exists work_orders_region_idx   on work_orders (region);
create index if not exists work_orders_priority_idx on work_orders (priority);

-- سجل تغيّر الحالة (المسار الزمني) ------------------------------------------
create table if not exists status_history (
  id             text primary key,
  work_order_id  text not null references work_orders (id) on delete cascade,
  from_status    text,
  to_status      text not null,
  at             timestamptz not null default now(),
  actor_role     text not null,
  note           text default ''
);

create index if not exists status_history_order_idx on status_history (work_order_id, at);

-- سجل الإسنادات -------------------------------------------------------------
create table if not exists assignments (
  id                  text primary key,
  work_order_id       text not null references work_orders (id) on delete cascade,
  team_code           text not null,
  technician_code     text,
  at                  timestamptz not null default now(),
  actor_role          text not null,
  reason              text default '',
  is_reassignment     boolean not null default false,
  from_ai_suggestion  boolean not null default false
);

create index if not exists assignments_order_idx on assignments (work_order_id, at);

-- الإشعارات -----------------------------------------------------------------
create table if not exists notifications (
  id             text primary key,
  at             timestamptz not null default now(),
  event          text not null,
  title          text not null,
  body           text default '',
  tone           text default 'info',
  work_order_id  text references work_orders (id) on delete set null,
  audience       jsonb not null default '[]'::jsonb,
  read           boolean not null default false
);

create index if not exists notifications_at_idx on notifications (at desc);

-- سجل التدقيق: يُكتب ولا يُعدَّل ولا يُحذف ------------------------------------
create table if not exists audit_logs (
  id          text primary key,
  at          timestamptz not null default now(),
  actor_role  text not null,
  action      text not null,
  entity      text not null,
  entity_id   text not null,
  summary     text default ''
);

create index if not exists audit_logs_at_idx     on audit_logs (at desc);
create index if not exists audit_logs_entity_idx on audit_logs (entity, entity_id);

-- ============================================================================
-- أمان مستوى الصف (RLS)
-- ----------------------------------------------------------------------------
-- نفعّل RLS على كل جدول ولا نضيف أي سياسة عامة. النتيجة: لا أحد يقرأ أو يكتب
-- بالمفتاح العام (anon) — والتطبيق يعمل بالمفتاح الخادمي الذي يتجاوز RLS، وهو
-- المكان الذي تُفرض فيه الصلاحيات والنطاق (lib/rbac.ts).
--
-- لا تحلّ مشكلة «القائمة تظهر فارغة» بتعطيل RLS. الحل هو سياسة صحيحة، أو
-- استخدام المفتاح الخادمي في الخادم كما هو مُعدّ.
-- ============================================================================

alter table work_orders    enable row level security;
alter table status_history enable row level security;
alter table assignments    enable row level security;
alter table notifications  enable row level security;
alter table audit_logs     enable row level security;

-- منع التعديل والحذف على سجل التدقيق حتى بالمفتاح الخادمي، عبر صلاحيات صريحة:
revoke update, delete on audit_logs from anon, authenticated, service_role;
