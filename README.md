# Midor HR Dashboard

One place to track every staff member, from offer letter to CP22A.

**What it does**

- **New staff checklist**: offer letter, contract stamping, handbook, TP3, and CP22 (due 30 days after joining).
- **Employment form link**: create the profile, then send a private link by WhatsApp or email. The new hire fills in personal, bank, EPF/SOCSO/tax and emergency details, and uploads IC, resume, certificates and TP3. Everything lands in their profile and the checklist ticks itself.
- **Reminders**: probation due, birthdays, work anniversaries, CP22/CP22A, open onboarding tasks, forms not returned, EA forms (January–February), and **rate changes**. A staff member can sign an increment letter this month while the new rate starts next month; the dashboard shows how many staff change rate in each payroll month, with a "payroll updated" tick.
- **Letters**: offer, confirmation, probation extension, show cause, warning, increment, promotion, resignation acceptance, and certificate of service. They're filled in from the staff profile, can be edited before printing, print or save as PDF on your letterhead, and are kept on the profile.
- **Leave & MC**: record each application (annual, MC, emergency, unpaid, hospitalisation, maternity, paternity). You get an automatic monthly summary, a CSV export, and each person's yearly balance against the Employment Act minimums.
- **Documents**: IC, resume, certificates, TP3, contract, and **EA forms by year**.
- **Search any staff member** (press `/`) to see their full timeline: joined → confirmed → increments/promotions → letters → left.
- **Form E report**: employees at 1 Jan, joined and left during the year, and employees at 31 Dec, with name lists, monthly headcount and a CSV export.
- **Job descriptions**: one per role, matched to staff by title or linked on the profile. Each is marked as taken from a company file or as a draft to review.
- **Leave balances**: annual leave and MC left for each person, by calendar year, with unused days carried over by the rule set in Settings. Totals from before the dashboard can be typed in once.
- **Joining & leaving**: a guided list of steps for each person, from offer letter to probation review and from last day to final pay.
- **To-do**: your own tasks plus everything still open elsewhere (questions, onboarding steps, deadlines, payroll updates, draft job descriptions). Each links to its source, and a tick in either place shows in both.
- **Compliance**: checks staff records against Malaysian labour, tax and safety rules, lists legal deadlines, and keeps a checklist of company duties.
- **Good to know**: the rules in plain words, calculators for overtime, notice, leave and lay-off benefits, coming changes, and sources.
- **Team structure**: staff by department and by reporting line.
- **Start a task**: one button on every page for the common jobs (joining, leaving, leave, pay, probation, conduct, letters).
- **Staff documents**: which papers are on file for each person, with a CSV export.
- **Public holidays and work weeks**: leave days skip public holidays and rest days, with a six-day week for the departments you choose in Settings.
- **Calendar & email**: add reminders to Google Calendar (one-off or a self-updating feed), and get a weekly reminder email.

The app opens in **demo mode** with sample staff, so you can try everything straight away. Demo data stays in your browser only.

---

## Setup (about 15 minutes, one time)

### 1. Create the database (free)

1. Sign up at [supabase.com](https://supabase.com) → **New project**. Choose region **Southeast Asia (Singapore)** and a strong database password.
2. Open **SQL Editor → New query**, paste everything from [`supabase/schema.sql`](supabase/schema.sql), and click **Run**.
3. Add yourself as the first admin. In a new query, run this with your own email:
   ```sql
   insert into public.admins (email) values ('you@example.com') on conflict do nothing;
   ```
4. **Authentication → URL Configuration**: set **Site URL** to the address where the dashboard is hosted (step 2), e.g. `https://<your-github-name>.github.io/midor-hr-dashboard/`.
5. **Project Settings → API**: copy the **Project URL** and the **anon public** key.

### 2. Put the dashboard online

**Option A: GitHub Pages (already set up in this repo)**

1. Repo **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. Optional: under **Settings → Secrets and variables → Actions**, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` so every device connects automatically.
3. Merge to `main`. The workflow in `.github/workflows/deploy.yml` builds and publishes the site.

**Option B: Vercel.** Import the repo, keep the defaults (Vite), and add the same two environment variables.

**Option C: Netlify (used for the real dashboard).** `netlify.toml` holds the build settings and security headers. Add the same two environment variables in Netlify. This build never falls back to sample staff.

If you skip the environment variables, open the dashboard and go to **Settings → Connection & backup**, then paste the URL and anon key. They're saved in that browser.

### 3. Sign in

In Supabase, open **Authentication → Sign In / Providers** and turn off **Allow new users to sign up**. Then open **Authentication → Users → Add user**, enter the email you added as admin and a password, and tick **Auto confirm user**. Sign in to the dashboard with those.

To add HR/admin colleagues: first **Settings → Team → Add admin** in the dashboard, then **Add user** in Supabase with the same email and a first password. They can change it under **Settings → Team**. The database refuses accounts for emails that are not on the list.

> The anon key is designed to be public. Staff data is protected by login plus the admin list, enforced inside the database by row-level security. Uploaded files are in a private bucket and open through short-lived links only.

---

## Email reminders (optional)

The dashboard already shows every reminder. To also get a weekly email:

1. Create a free account at [resend.com](https://resend.com) and get an API key. To send from your own domain, verify it in Resend; otherwise emails come from `onboarding@resend.dev` and can only go to your Resend login email.
2. Install the [Supabase CLI](https://supabase.com/docs/guides/cli), then from this folder run:
   ```bash
   supabase login
   supabase link --project-ref <your-project-ref>
   supabase secrets set RESEND_API_KEY=<key> DIGEST_FROM="Midor HR <hr@yourdomain.com>"
   supabase functions deploy reminder-digest
   ```
3. In the dashboard, open **Settings → Calendar & email**, enter who receives the email, and click **Send test email now**.
4. Schedule it every Monday at 8am Malaysia time (00:00 UTC). In Supabase, open **Database → Extensions** and enable `pg_cron` and `pg_net`, then run this in the SQL Editor:
   ```sql
   select cron.schedule('hr-weekly-digest', '0 0 * * 1', $$
     select net.http_post(
       url := 'https://<your-project-ref>.supabase.co/functions/v1/reminder-digest',
       headers := jsonb_build_object('Authorization', 'Bearer <your-service-role-key>', 'Content-Type', 'application/json'),
       body := '{}'::jsonb
     );
   $$);
   ```
   The service role key is under **Project Settings → API**. Keep it secret and never put it in the app or in GitHub.

## Google Calendar

- **Quick**: click the calendar icon next to any reminder on the dashboard, or go to **Settings → Calendar & email → Download calendar file** and import it in Google Calendar (**Settings → Import & export**).
- **Self-updating feed**: deploy the feed with `supabase functions deploy calendar-feed --no-verify-jwt`. Then go to **Settings → Calendar & email → Create feed link**, and in Google Calendar choose **Other calendars → + → From URL**. Anyone with that link can see the calendar entries (names and dates only), so use **Replace feed link** if it leaks.

---

## Customising

| What | Where |
|---|---|
| Company name, address, signatory | In the app: **Settings → Company** |
| Letter wording | In the app: **Settings → Letter templates**. `{{placeholders}}` are filled automatically; any new `{{name}}` becomes an input box |
| Employment form questions | `src/lib/formFields.ts` |
| Onboarding / offboarding checklist items | `ONBOARDING_TASKS`, `OFFBOARDING_TASKS` in `supabase/functions/_shared/hr.ts` |
| Reminder rules (probation, CP22 30-day rule, EA deadline…) | `computeReminders` in `supabase/functions/_shared/hr.ts` |
| Colours | CSS variables at the top of `src/styles.css` |

## Keeping the legal rules current

Rates, limits and deadlines are in `src/lib/compliance.ts`, and the guide text is in `src/pages/Guide.tsx`. When a rule changes, update both and set `RULES_CHECKED` to the date you checked. This is guidance, not legal advice.

## Upgrading an existing database

Run the whole of `supabase/schema.sql` again. It only adds what is missing, including the job description, review, compliance and to-do tables.

## Private claude.ai version

`VITE_STORAGE=claude npm run build` makes a build that keeps its records in the private storage of a claude.ai artifact instead of Supabase. File uploads, employment form links and email reminders need the Supabase version.

**Never commit staff records to this repository.** It is public, and its history is permanent. Records belong only in the database.

## Development

```bash
npm install
npm run dev      # http://localhost:5173 (demo mode unless .env.local is set)
npm run build
```

Built with React + Vite + TypeScript and Supabase (Postgres, Auth, Storage, Edge Functions). Routing uses `#/` URLs, so it works on any static host without extra config.

> Statutory notes (CP22 within 30 days, CP22A at least 30 days before the last day where required, EA by end of February, Form E by 31 March, Employment Act leave minimums) are built-in reminders, not legal advice. Check LHDN and JTK guidance for your situation.
