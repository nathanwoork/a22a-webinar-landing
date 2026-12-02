// A private calendar feed (iCal) that Google Calendar can subscribe to and refresh automatically.
// Deploy:  supabase functions deploy calendar-feed --no-verify-jwt
// The feed URL (with its secret token) is created in Settings → Calendar & email.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { buildICS, calendarEvents, todayISO } from '../_shared/hr.ts'

Deno.serve(async (req) => {
  const token = new URL(req.url).searchParams.get('token') || ''
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const { data: settings } = await sb.from('settings').select('data').eq('id', 1).maybeSingle()
  const cfg = (settings?.data || {}) as { calendar_token?: string; company_name?: string }
  if (!cfg.calendar_token || token.length < 20 || token !== cfg.calendar_token) return new Response('Not found', { status: 404 })

  const [{ data: staff }, { data: changes }] = await Promise.all([sb.from('staff').select('*'), sb.from('salary_changes').select('*')])
  const ics = buildICS(calendarEvents(staff || [], changes || [], todayISO()), `${cfg.company_name || 'Midor'} HR`)
  return new Response(ics, { headers: { 'Content-Type': 'text/calendar; charset=utf-8', 'Cache-Control': 'no-store' } })
})
