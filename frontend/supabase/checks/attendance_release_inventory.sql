-- Read-only object checks for manually applied migrations. No application records.
with functions as (
  select pg_get_functiondef(to_regprocedure('public.create_event(text,text,text,text,boolean,text,text,text,text,boolean,text,text,text,text,text)')) as creation,
    pg_get_functiondef(to_regprocedure('public.record_scan(text,text,text,text,uuid,integer,integer,text,text)')) as scan,
    pg_get_functiondef(to_regprocedure('public.finance_journal(uuid,integer,uuid,text,jsonb)')) as journal,
    pg_get_functiondef(to_regprocedure('public.update_attendance_summary(text,text)')) as summary,
    pg_get_functiondef(to_regprocedure('public.station_control(integer,text,text,jsonb)')) as station
)
select check_name, coalesce(present,false) as present
from functions cross join lateral (values
  ('026 periods',to_regclass('atenza_finance.periods') is not null),
  ('027 assessments',to_regclass('atenza_finance.assessments') is not null),
  ('028 journal',journal is not null and to_regclass('atenza_finance.journal') is not null),
  ('029 verification',position('Identity confirmation required' in scan)>0),
  ('030 reviews',to_regprocedure('public.attendance_cases(integer,text,text,jsonb)') is not null),
  ('031 release guard',exists(select from pg_trigger where tgrelid=to_regclass('atenza_finance.journal') and tgname='review_before_release' and tgenabled in ('O','A'))),
  ('032 stations',station is not null and to_regclass('atenza_reviews.stations') is not null),
  ('033 station enforcement',position('AT423' in scan)>0 and position('operator_lock_active' in station)>0 and exists(select from pg_trigger where tgrelid=to_regclass('atenza_reviews.stations') and tgname='prevent_locked_close' and tgenabled in ('O','A'))),
  ('033 correction persistence',position('atenza_reviews.cases' in summary)>0),
  ('033 ledger holds',position('attendanceHolds' in journal)>0),
  ('034 non-digits clearance',position('o.slug<>''digits''' in journal)>0),
  ('035 event schedule validation',position('Session times must increase strictly' in creation)>0)
) checks(check_name,present) order by check_name;
