// Phase 3 smoke test: create_event + record_scan + update_attendance_summary through PostgREST.
// Usage: node scripts/smoke-phase3.mjs (reads SUPABASE_URL + SUPABASE_ANON_KEY from env)
import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const anonKey = process.env.SUPABASE_ANON_KEY;
if (!url || !anonKey) {throw new Error('Missing env');}

const client = createClient(url, anonKey);
let failed = false;
const pass = (label, ok, extra = '') => {
  if (!ok) { failed = true; }
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${label}${extra ? ' — ' + extra : ''}`);
};
const failHard = (msg) => { console.log('ABORT:', msg); process.exit(1); };

const { error: loginErr } = await client.auth.signInWithPassword({ email: 'admin@digits.edu.ph', password: 'admin123' });
if (loginErr) {failHard('admin login ' + loginErr.message);}

// Both synthetic scans must be in the past, even when the test runs before noon.
const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Manila' }).format(Date.now() - 86_400_000);
let eventId;
const scan = (session, time) => client.rpc('record_scan', {
  p_student_id: 'ADMIN001', p_event_id: eventId, p_session_type: session,
  p_scan_time: `${day}T${time}:00+08:00`,
});

// 1) create_event
{
  const { data, error } = await client.rpc('create_event', {
    p_event_name: 'SMOKE-TEST-' + Date.now(),
    p_description: 'phase3 e2e',
    p_event_date: day,
    p_venue: 'Lab',
    p_has_am: true,
    p_am_timein_start: '08:00', p_am_timein_cutoff: '09:00',
    p_am_timeout_start: '11:30', p_am_timeout_cutoff: '12:30',
    p_has_pm: false,
    p_pm_timein_start: '13:00', p_pm_timein_cutoff: '14:00',
    p_pm_timeout_start: '16:30', p_pm_timeout_cutoff: '17:30',
  });
  pass('create_event', !!data && !error, data?.event_id ?? error?.message);
  if (error || !data?.event_id) {failHard('no event_id');}
  eventId = data.event_id;
}

// 2) The cutoff minute is still Present.
{
  const { data, error } = await scan('am_in', '09:00');
  pass('record_scan am_in', !error && data.status === 'ok' && data.attendance_status === 'Present', JSON.stringify(data ?? error?.message));
}

// 3) duplicate → error
{
  const { error } = await scan('am_in', '09:00');
  pass('dup am_in rejected', !!error, error?.message);
}

// 4) am_out → Present
{
  const { data, error } = await scan('am_out', '11:30');
  pass('record_scan am_out', !error && data.attendance_status === 'Present', JSON.stringify(data ?? error?.message));
}

// 5) pm not enabled → error
{
  const { error } = await scan('pm_in', '13:00');
  pass('pm_in rejected (no pm session)', !!error, error?.message);
}

// 6) summary rolled up: am Present + overall Present + times
{
  const { data, error } = await client.from('attendance_summary').select('*').eq('event_id', eventId).eq('student_id', 'ADMIN001').maybeSingle();
  pass('summary exists', !error && !!data, JSON.stringify(data));
  pass('summary am_status=Present', data?.am_status === 'Present', data?.am_status);
  pass('summary overall_status=Present', data?.overall_status === 'Present', data?.overall_status);
  pass('summary am_time_in/out set', !!data?.am_time_in && !!data?.am_time_out, `${data?.am_time_in} -> ${data?.am_time_out}`);
}

// 7) attendance rows = 2
{
  const { data, error } = await client.from('attendance').select('*').eq('event_id', eventId);
  pass('attendance rows = 2', !error && (data ?? []).length === 2, `count=${(data ?? []).length}`);
}

// 8) read as student? ADMIN001 admin sees all. Non-officer read blocked — checked in verify-rls.
console.log('EVENT_ID=' + eventId);
process.exit(failed ? 1 : 0);
