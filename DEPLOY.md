# Deploy Tally for free

Three pieces: a Postgres database (Neon), the API (Render), the web app (Vercel).
Do them in this order. Keep every secret in the host's settings, never in git.

## 1. Database: Neon
1. Create a project at neon.tech.
2. Copy the connection string (it starts with `postgresql://`). That is your `DATABASE_URL`.

## 2. API: Render
1. New > Web Service > connect this repo. Runtime: **Docker** (it finds the `Dockerfile`).
2. Environment variables:
   - `DATABASE_URL` = the Neon string
   - `TALLY_SECRET` = a random string of 32+ characters (`python -c "import secrets; print(secrets.token_hex(32))"`)
3. Health check path: `/health`.
4. Deploy. Note the URL, for example `https://tally-api.onrender.com`.

The free plan sleeps after about 15 idle minutes, so the first request after a break takes up to a minute.
Tables are created and updated on start. Changing `TALLY_SECRET` signs everyone out.

To stop it sleeping, have a monitor such as UptimeRobot request `https://<your-api>/health` every 5 minutes.
The free plan has a monthly hour allowance, so check it if you run more than one free service.

## 3. Web: Vercel
1. Import this repo. Set **Root Directory** to `web`.
2. Environment variable: `TALLY_API_URL` = the Render URL (no trailing slash).
3. Deploy, then open the Vercel URL and create an account.

## 4. Password reset email: Brevo (optional)
Render's free plan blocks SMTP, so Tally sends through Brevo's web API (free, 300 emails a day).
1. Sign up at brevo.com.
2. Under **Senders, domains & dedicated IPs > Senders**, add your email address and confirm the code it sends.
3. Under **SMTP & API > API Keys**, create a key.
4. In Render, add these environment variables:
   - `BREVO_API_KEY` = that key
   - `MAIL_FROM` = the address you confirmed
   - `APP_URL` = your Vercel URL (no trailing slash)
5. On the sign-in screen, use **Forgot password?** with your own account to check it.

Without your own domain, Brevo sends from one of its own addresses in place of a Gmail address,
so the email may land in spam. A domain you own fixes that.
Without these three settings, the app works as before and reset says it is not set up.

## Install on a phone
Open the Vercel URL in Chrome (Android) or Safari (iPhone), then "Add to Home screen".

## Before inviting other people
- Sign-in attempts are limited in memory on one API instance. That is enough for one Render instance.
- Login uses an HttpOnly, SameSite=Lax cookie (Secure on https). It is set on your Vercel domain because the web app forwards `/api` to the API, so keep using that setup rather than calling the API from the browser directly.
- There is no email check at sign-up yet.
