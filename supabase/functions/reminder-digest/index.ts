// Sends an email listing HR reminders for the next 30 days.
// Deploy:   supabase functions deploy reminder-digest
// Secrets:  supabase secrets set RESEND_API_KEY=... DIGEST_FROM="Midor HR <hr@yourdomain.com>"
// Schedule: see README ("Email reminders") — runs weekly via pg_cron.
// Recipients come from Settings → Calendar & email in the dashboard.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { computeReminders, fmtDate, REMINDER_LABEL, todayISO } from '../_shared/hr.ts'

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

Deno.serve(async (req) => {
  const url = Deno.env.get('SUPABASE_URL')!
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const resendKey = Deno.env.get('RESEND_API_KEY')
  const from = Deno.env.get('DIGEST_FROM') || 'Midor HR <onboarding@resend.dev>'

  // Only the scheduler (service role) or a signed-in admin may trigger this.
  const auth = req.headers.get('Authorization') || ''
  const sb = createClient(url, serviceKey)
  if (auth !== `Bearer ${serviceKey}`) {
    const user = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } })
    const { data } = await user.rpc('is_admin')
    if (data !== true) return new Response('Forbidden', { status: 403 })
  }
  if (!resendKey) return new Response('RESEND_API_KEY not set', { status: 500 })

  const [{ data: staff }, { data: changes }, { data: docs }, { data: settings }] = await Promise.all([
    sb.from('staff').select('*'),
    sb.from('salary_changes').select('*'),
    sb.from('staff_docs').select('*'),
    sb.from('settings').select('data').eq('id', 1).maybeSingle(),
  ])
  const cfg = (settings?.data || {}) as { digest_email?: string; company_name?: string }
  const to = (cfg.digest_email || '').split(',').map((s) => s.trim()).filter(Boolean)
  if (!to.length) return new Response('No recipient set in Settings → Calendar & email', { status: 200 })

  const today = todayISO()
  const reminders = computeReminders(staff || [], changes || [], docs || [], today, 30)
  const company = cfg.company_name || 'Midor'

  const rows = reminders.map((r) => `
    <tr>
      <td style="padding:8px 10px;border-bottom:1px solid #eee;white-space:nowrap;color:#555">${fmtDate(r.date)}</td>
      <td style="padding:8px 10px;border-bottom:1px solid #eee"><span style="font-size:11px;background:#eff4ff;color:#2563eb;padding:2px 6px;border-radius:4px">${REMINDER_LABEL[r.kind]}</span></td>
      <td style="padding:8px 10px;border-bottom:1px solid #eee">${r.urgent ? '⚠️ ' : ''}<strong>${esc(r.title)}</strong>${r.detail ? `<br><span style="color:#777;font-size:12px">${esc(r.detail)}</span>` : ''}</td>
    </tr>`).join('')

  const html = `<div style="font-family:Arial,sans-serif;max-width:640px;margin:auto">
    <h2 style="color:#1e3a8a">${esc(company)} HR reminders</h2>
    <p style="color:#555">Due in the next 30 days (as of ${fmtDate(today)}):</p>
    ${reminders.length ? `<table style="border-collapse:collapse;width:100%;font-size:14px">${rows}</table>` : '<p>Nothing due. 🎉</p>'}
    <p style="color:#999;font-size:12px;margin-top:24px">Sent automatically by Midor HR Dashboard.</p>
  </div>`

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to, subject: `HR reminders: ${reminders.length} item${reminders.length === 1 ? '' : 's'} due (${fmtDate(today)})`, html }),
  })
  return new Response(await res.text(), { status: res.status })
})
