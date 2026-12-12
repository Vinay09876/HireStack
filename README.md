# HireStack

A job search platform that brings together tech job listings from 60+ top companies (Google, Microsoft, Amazon, Meta, Wipro, TCS, Infosys, and many more) into one place. Instead of visiting dozens of company career pages one by one, users search and browse everything here — and when they click "Apply Now", they're sent straight to that company's own official career page to actually apply. HireStack never collects applications itself.

**Live site:** https://hirestack.vinaycode.com (deployed on Vercel from the `main` branch)

## What's built

- **Job search & browsing** — search by keyword (whole-word matching with common skill spellings treated alike, e.g. `react.js` = `ReactJS` = `React`; jobs with the keyword in the title are listed first), filter by location, company, job type, and experience level, sort by recency/relevance, paginated listings.
- **Job detail pages** — full description, responsibilities, requirements, and qualifications where the source data provides them, with a direct "Apply Now" link to the real company page.
- **Company profiles** — company overview pages listing all of that company's open roles.
- **Authentication** — real email/password and Google OAuth sign-in via Supabase Auth (not mock/local storage).
- **Dashboard** — saved/bookmarked jobs and editable job preferences per user.
- **Job Alerts** — users set a target role, skills, and experience level and see the open jobs that match right away on the Job Alerts page; a daily script emails each user the newly posted matches via Resend (sent from `vinaycode.com`). The page and the email use the same matching rules (`shared/job-match.mjs`): the role in the job title plus at least one skill, or at least three skills with one in the title, at a compatible experience level. Every job link in the email goes to HireStack's own job detail page first, never straight to the external company page.
- **Automated scraping** — a Node.js scraper (`scripts/scraper/`) pulls real, live job postings directly from each company's own careers API/ATS platform on a schedule (via GitHub Actions), filters to India-based tech roles, and upserts them into Supabase. Where the platform supports it (SmartRecruiters, Workday, Oracle HCM), only India jobs are requested, so large global employers aren't cut off by page caps. Supports Greenhouse, Lever, SmartRecruiters, Workday, Oracle HCM, Eightfold, TurboHire, Zoho Recruit, Phenom/Job2Web, Darwinbox, and several company-specific custom APIs.
- **Real per-job descriptions** — for platforms whose list APIs don't expose a description (Workday, Oracle HCM, Eightfold, Phenom/Job2Web), the scraper does a second, targeted per-job request and parses the real HTML into Key Responsibilities / Requirements / Qualifications sections rather than showing a generic placeholder.

## Tech Stack

- **Frontend:** React 19, React Router v7, Tailwind CSS v4, Vite, TypeScript
- **Backend / Database:** Supabase (Postgres, Auth, Row Level Security)
- **Email:** Resend (job alerts digest, sending domain `vinaycode.com`)
- **Scraping:** Node.js scripts run on a schedule via GitHub Actions (`.github/workflows/scrape-jobs.yml`, `.github/workflows/send-job-alerts.yml`)
- **Hosting:** Vercel (frontend), Supabase (database/auth)

## Project structure

```
src/
  pages/        route-level pages (Home, Jobs, JobDetail, Companies, CompanyDetail, Auth, Dashboard, JobAlerts)
  components/   shared UI (Header, Footer, JobCard, FilterSidebar, ApplyButton, etc.)
  context/      JobContext (jobs/companies/auth/saved jobs/profile/job alerts) and ThemeContext
  lib/          Supabase client setup
  types.ts      shared TypeScript types

scripts/scraper/
  index.mjs         main scrape run: fetches every configured company, normalizes, upserts to Supabase
  platforms.mjs     one fetcher per ATS/platform (Greenhouse, Lever, Workday, Oracle HCM, etc.)
  normalize.mjs     India-location and tech-role filtering, job type/experience-level inference, row shaping
  companies.json    the list of companies to scrape and their platform-specific config
  send-alerts.mjs   daily job-alert matching + email digest script

supabase/
  schema.sql    full database schema (companies, jobs, profiles, saved_jobs, job_alerts, job_alert_sent) + RLS policies
```

## Run locally

**Prerequisites:** Node.js, a Supabase project (for the database/auth to work)

1. Install dependencies:
   ```
   npm install
   ```
2. Copy `.env.example` to `.env` and fill in your Supabase project URL and anon key.
3. Run the schema in your Supabase project's SQL Editor (`supabase/schema.sql`).
4. Start the dev server:
   ```
   npm run dev
   ```
5. Open [http://localhost:3000](http://localhost:3000)

## Scripts

- `npm run dev` — start the frontend dev server
- `npm run build` — production build
- `npm run preview` — preview the production build locally
- `npm run lint` — TypeScript type-check

### Scraper (in `scripts/scraper/`)

- `node index.mjs` — run a full scrape of every company in `companies.json` and upsert results to Supabase
- `node dry-run.mjs [--out report.json]` — read-only preview of a full scrape: fetches every company and reports, per company, the jobs that would be upserted/reactivated/deactivated and any issues that would fail a real run. It never writes to Supabase (non-GET requests are blocked); set `SUPABASE_ANON_KEY` to also have RLS reject writes at the database. Exits non-zero if a real run would fail.
- `node send-alerts.mjs` — run the job-alert matching + email digest job once (needs `RESEND_API_KEY` set)

The scraper runs automatically on a schedule via GitHub Actions once the required repository secrets (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`) are configured. The job-alerts workflow runs daily at 05:00 UTC and needs `RESEND_API_KEY` (until it's set, runs skip with a warning); `SITE_URL` and `ALERT_FROM_EMAIL` are optional (defaults: `https://hirestack.vinaycode.com`, `HireStack Alerts <alerts@vinaycode.com>`).

**When the scrape fails vs. moves on.** Careers sites regularly throttle or block GitHub's shared runner IPs (Workday, Netflix, Urban Company and Flipkart all have), so a company that can't be fetched is *skipped*, not fatal: it gets one retry at the end of the run after a cooldown, and if it still fails its existing jobs are left untouched and the run carries on. Skipped companies appear as warnings on the Actions run page and in its step summary. The run only fails (exit 1) on a database or config error, a crash, or when more than half of the companies fail to fetch at once (a systemic problem). Companies marked `"itServices": true` count generic titles ("Senior Analyst") as tech roles. Companies marked `"knownFailing": true` in `companies.json` are not retried and are shown as notices instead of warnings. To stay under vendor-wide rate limits, Workday requests are spaced out across all Workday companies, and optional per-job description fetches are dropped for a company (keeping its job list) once they get rate-limited or run long. Apply the SQL files in `supabase/migrations/` in numeric order before deploying changes that depend on them.

## Known limitations

- A handful of companies (Samsung, Delhivery) fail to scrape due to platform-side access restrictions on their end, not a bug in this project.
- Most companies' job descriptions are real, scraped content; a small number of postings may still show a generic placeholder if the source company's own listing genuinely has no description text.

## Author

**Vinay Ippakayala**
[Portfolio](https://portfolio.vinaycode.com) · [GitHub](https://github.com/Vinay09876) · [LinkedIn](https://www.linkedin.com/in/vinayippakayala)
