# Budget Savy

A personal budgeting app for iPhone. It links your bank, cards and loans through Plaid, and you add it to your Home Screen like an app. There's no monthly fee: it runs on the free plans of Vercel (hosting), Supabase (database) and Plaid (bank connections, up to 10).

Each person runs **their own copy**. Your data stays in your own accounts and nobody else can see it.

> Current version: budget with pace, review and approve, purchases added by hand, notifications and reminders, Face ID lock, bills (due dates, autopay, calendar, parts, yearly-bill funds), goals (savings, loan payoff, leftovers, planned money moves), split purchases with sales tax, receipt photos and optional scanning, merchant rules, pay-me-back, work expenses, paycheck extras, trends and monthly/yearly spending reports, and Help mode.

## Set up your own copy

You need free accounts at **GitHub**, **Vercel**, **Supabase** and **Plaid**. Use the same personal email for all of them, and turn on two-step verification.

### 1. Database (Supabase)

1. Create a project (Free plan, a region near you). Save the database password.
2. Open **SQL Editor → New query**, paste everything from `supabase/schema.sql`, and click **Run**. It should say "Success. No rows returned."
3. Keep this tab open. You'll copy three values from it in step 3:
   - **Project URL:** click **Connect** at the top, or go to **Project Settings → Data API**.
   - **Publishable key** and **Secret key:** **Project Settings → API Keys**. Older projects call them the *anon* key and the *service_role* key; those work too.

### 2. Plaid

In the Plaid Dashboard, go to **Developers → Keys** and find your **client_id** and your **Sandbox** secret.

### 3. Hosting (Vercel)

1. Click **Add New → Project** and import your `budget-savy` repository.
2. Open **Environment Variables**, paste the block below into the first box (Vercel splits it up for you), and fill in your values:

   ```
   NEXT_PUBLIC_SUPABASE_URL=
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
   SUPABASE_SECRET_KEY=
   PLAID_CLIENT_ID=
   PLAID_SECRET=
   PLAID_ENV=sandbox
   ALLOWED_EMAILS=
   ```

   `ALLOWED_EMAILS` is the email you'll sign in with. To add a partner later, separate the emails with a comma.
3. Click **Deploy**. When it finishes, copy your app's link (something like `budget-savy.vercel.app`).

### 4. Finish in Supabase

1. Go to **Authentication → URL Configuration**, set **Site URL** to your app's link (including `https://`), and save.

### 5. Install on your iPhone

1. Open your app's link in **Safari**. The setup check should show all green checkmarks. If anything shows ✗, fix that value in Vercel (**Settings → Environment Variables**), then go to **Deployments → ⋯ → Redeploy**.
2. Tap **Share → Add to Home Screen**.
3. Open it from your Home Screen, tap **Create your login**, and confirm your email.
4. Back in Supabase, go to **Authentication → Sign In / Providers** and turn off **Allow new users to sign up**. Your login keeps working; nobody else can make one.

### 6. Try it with test data

Tap **Link an account**, pick any bank, and sign in with **user_good** / **pass_good**. If Plaid asks for a code, enter **1234**. Transactions should appear within a minute; tap **Sync now** if they don't.

### 7. Switch to your real accounts

1. In the Plaid Dashboard, get access to real data (the free **Trial plan**: real data, up to 10 bank connections). Wait until it's approved.
2. In the Plaid Dashboard → **Developers → API → Allowed redirect URIs**, add your app's link followed by `/oauth`, for example `https://budget-savy.vercel.app/oauth`. Big banks like Chase sign you in on their own site and send you back there.
3. In the app: **Settings → Start fresh with real accounts → Clear test data**. This removes the fake bank data but keeps your budget, bills and goals.
4. In Vercel → **Settings → Environment Variables**: set `PLAID_ENV` to `production`, replace `PLAID_SECRET` with your **Production** secret, and add `PLAID_REDIRECT_URI` with the same `/oauth` address from step 2. Then **Deployments → ⋯ → Redeploy**.
5. Reopen the app and link your real accounts (Accounts → **Link an account**). Each bank login counts once toward the 10, so link each one once and leave it connected.

## Receipt scanning (optional)

Receipt photos always save for free. To have the app read receipts (about 0.1¢ per scan):

1. Create an account at **console.anthropic.com** (separate from any Claude subscription), add a small prepaid credit (the minimum is plenty), and create an API key.
2. In Vercel → **Settings → Environment Variables**, add `ANTHROPIC_API_KEY` with that key, then redeploy.
3. Turn scanning on or off any time in the app under **Settings → Receipts & sales tax**.

## Database updates

Some app updates also need a small database change. Those are in `supabase/updates/`, numbered in order. Run each new one once in **Supabase → SQL Editor → New query → Run**. (A brand-new setup only needs `supabase/schema.sql`, which already includes them.)

## Getting updates

If you forked this repository, open your fork on GitHub and click **Sync fork → Update branch**. Vercel redeploys automatically.

## Privacy and security

- Bank logins happen inside Plaid's window. This app never sees your bank password.
- Plaid's access keys are stored in a table that only the server can read.
- Every table uses Supabase Row Level Security, so each login sees only its own rows.
- No keys or personal data are stored in this repository.
