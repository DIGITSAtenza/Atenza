import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const anonKey = process.env.SUPABASE_ANON_KEY;

let passCount = 0, failCount = 0;
function pass(name, ok, extra = '') {
  if (ok) { passCount++; console.log(`PASS ${name}`); }
  else { failCount++; console.log(`FAIL ${name} ${extra}`); }
}

const alice = createClient(url, anonKey);
const tee = createClient(url, anonKey);

const { error: le } = await alice.auth.signInWithPassword({ email: 'admin@digits.edu.ph', password: 'admin123' });
pass('admin login', !le, le?.message);
if (le) {process.exit(1);}

const { data: _userId } = await tee.rpc('current_profile_id');
const bob = { email: 'student@digits.edu.ph', password: 'student123' };
await tee.auth.signUp(bob).catch(() => {});
// 1) can_post_announcements
const { data: canPost } = await alice.rpc('can_post_announcements');
pass('can_post_announcements admin=true', canPost === true, String(canPost));

// 2) create_announcement fan-out (needs an event)
const today = new Date().toISOString().slice(0, 10);
const { data: ev, error: ceErr } = await alice.rpc('create_event', {
  p_event_name: 'P5-TEST', p_description: '', p_event_date: today, p_venue: 'Aud',
  p_has_am: true, p_am_timein_start: '08:00', p_am_timein_cutoff: '09:00',
  p_am_timeout_start: '11:30', p_am_timeout_cutoff: '12:30',
  p_has_pm: false, p_pm_timein_start: '13:00', p_pm_timein_cutoff: '14:00',
  p_pm_timeout_start: '16:30', p_pm_timeout_cutoff: '17:30',
});
pass('create_event P5-TEST', !ceErr && !!ev?.event_id, ceErr?.message);
const eventId = ev?.event_id;

const annTitle = `P5-ANN-${Date.now()}`;
const { data: ann, error: annErr } = await alice.rpc('create_announcement', {
  p_event_id: eventId, p_title: annTitle, p_message: 'hello', p_priority: 'high',
});
pass('create_announcement row', !annErr && ann?.announcement_id?.startsWith('ANN-'), annErr?.message);

const { count: notifCount } = await alice.from('notifications').select('id', { count: 'exact', head: true }).eq('title', annTitle);
pass('announcement notification fan-out (admin sees none)', notifCount === 0, `count=${notifCount}`);

// 3) analytics_data
const { data: an, error: anErr } = await alice.rpc('analytics_data');
pass('analytics_data keys', !anErr && Array.isArray(an?.events) && Array.isArray(an?.sections) && Array.isArray(an?.daily) && Array.isArray(an?.sessions), anErr?.message ?? JSON.stringify(Object.keys(an ?? {})));
pass('analytics is_officer true for admin', an?.is_officer === true, String(an?.is_officer));

// 4) Complete through the lifecycle RPC and check scanner enforcement.
const transition = (from, to, reason = null) => alice.rpc('transition_event', {
  p_org: ev.org_id, p_event_id: eventId, p_expected_status: from, p_status: to, p_reason: reason,
});
const { error: updErr } = await transition('upcoming', 'completed');
pass('event status -> completed', !updErr, updErr?.message);
const { error: scanErr } = await alice.rpc('record_scan', { p_student_id: '2402047', p_event_id: eventId, p_session_type: 'am_in' });
pass('record_scan blocked when completed', !!scanErr && /closed/i.test(scanErr.message), scanErr?.message);
const { error: reopenErr } = await transition('completed', 'upcoming', 'Smoke test reopening');
pass('event reopened', !reopenErr, reopenErr?.message);

// 5) analytics events include the new event
const { data: an2 } = await alice.rpc('analytics_data');
pass('analytics includes P5-TEST', Array.isArray(an2?.events) && an2.events.some((e) => e.event_id === eventId));

// cleanup
if (eventId) {
  await alice.from('announcements').delete().eq('event_id', eventId);
  await alice.from('events').delete().eq('event_id', eventId);
}
await alice.from('notifications').delete().ilike('title', 'P5-ANN-%');

console.log(`\nRESULT ${passCount} pass / ${failCount} fail`);
process.exit(failCount ? 1 : 0);
