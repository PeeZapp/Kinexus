# Setting up bank feeds (OpenFeed) — step by step

This guide connects Kinexus to OpenFeed so people can link their bank and have
transactions appear in the budget automatically.

**Time needed:** about 20 minutes.
**You'll need:** this project open in VS Code, your Vercel account, and an OpenFeed developer account.

> **What's going on, in one sentence:** Kinexus needs a few secret "passwords" (called keys)
> so OpenFeed knows requests really come from Kinexus. You'll make them with one command,
> paste them into Vercel, then tell OpenFeed where to find the public part.

---

## Step 1 — Make your secret keys (one command)

1. Open the project in **VS Code**.
2. Open the terminal: top menu **Terminal → New Terminal**.
3. Type this and press **Enter**:

   ```powershell
   pnpm openfeed:keys
   ```

4. You should see **"Done! Your keys are in the "openfeed-keys" folder"**.
5. In the VS Code file list on the left, you'll now see a folder called **openfeed-keys** with three files:
   - `OPENFEED_APP_PRIVATE_KEY.txt`
   - `OPENFEED_DPOP_PRIVATE_KEY.txt`
   - `OPENFEED_TOKEN_KEY.txt`

⚠️ These are secret, like passwords. Don't email them or share them. Save a copy in your
password manager. This folder is set up so it won't be uploaded to GitHub.

---

## Step 2 — Put the keys into Vercel

Vercel stores secret settings for your live site. Each setting has a **name** and a **value**.

1. Go to **https://vercel.com** and sign in.
2. Click your **Kinexus** project.
3. Click **Settings** (top menu), then **Environment Variables** (left menu).
4. Add the first setting:
   - **Key (name):** `OPENFEED_APP_PRIVATE_KEY`
   - **Value:** open `openfeed-keys/OPENFEED_APP_PRIVATE_KEY.txt` in VS Code, press **Ctrl+A** then
     **Ctrl+C** to copy everything, and paste it into the Value box.
   - Leave all environments ticked (Production, Preview, Development).
   - Click **Save**.
5. Do the same for the other two files:
   - Name `OPENFEED_DPOP_PRIVATE_KEY` → contents of `OPENFEED_DPOP_PRIVATE_KEY.txt`
   - Name `OPENFEED_TOKEN_KEY` → contents of `OPENFEED_TOKEN_KEY.txt`
6. While you're on this page, look for a setting called **`CRON_SECRET`**. It's probably already
   there (your other scheduled jobs use it). If it isn't, tell Claude and we'll add it — without it
   the automatic bank sync won't run.

> The file name (without `.txt`) is always the setting name. The file contents are the value.

---

## Step 3 — Put the latest code live

The new settings only take effect after a fresh deploy.

1. Make sure the bank feed code has been committed and pushed (ask Claude to do this if unsure).
2. In Vercel, click **Deployments** (top menu).
3. On the newest deployment, click the **⋯** (three dots) on the right → **Redeploy** → **Redeploy**.
4. Wait until it says **Ready** (usually 2–4 minutes).

---

## Step 4 — Check the public key page works

OpenFeed will read a web page that shows the *public* half of your key (safe to share).

1. Open this link in your browser: **https://kinexus-green.vercel.app/budget/bank-feed/jwks.json**
2. ✅ **Working:** you see a short block of text starting with `{"keys":[{"kty":"RSA"…`
3. ❌ **Not working:** you see an error saying the key isn't configured → go back to Step 2,
   check `OPENFEED_APP_PRIVATE_KEY` was saved, then redo Step 3.

---

## Step 5 — Register Kinexus with OpenFeed

1. Go to **https://app.openfeed.au** and sign in to your developer account.
2. Go to **Registered apps → New app** (or open https://app.openfeed.au/registered-apps/new).
3. Fill in the form:

   | Field | What to enter |
   | --- | --- |
   | Name | `Kinexus` |
   | Description | `Household budgeting — import bank transactions to sort into budget categories.` |
   | Website | `https://kinexus-green.vercel.app` |
   | Privacy policy URL | `https://kinexus-green.vercel.app/privacy` |
   | Scopes / data requested | Tick **Banking — read** only (`openfeed-au:data:banking:read`) |
   | Authentication method | `private_key_jwt` (it may already be chosen for you) |
   | Public key | Choose the **JWKS URL** option and paste: `https://kinexus-green.vercel.app/budget/bank-feed/jwks.json` |
   | Post-logout redirect URI | `https://kinexus-green.vercel.app/` ← **include the slash at the end** |

   If the form asks for a "redirect URI" for sign-in, you can skip it — Kinexus sends that itself.

4. Click **Submit / Create**.
5. OpenFeed now shows two IDs. **Copy both somewhere safe** (e.g. a note):
   - **OAuth2 client ID** — starts with `app-`
   - **App ID** — a long code like `550e8400-e29b-41d4-a716-446655440000` (no `app-` in front)

---

## Step 6 — Give Vercel the two IDs from OpenFeed

1. Back in Vercel → **Settings → Environment Variables**.
2. Add:
   - Name `OPENFEED_CLIENT_ID` → the ID that **starts with `app-`**
   - Name `OPENFEED_APP_ID` → the ID **without** `app-`
3. Click **Save** for each.
4. Redeploy again (same as Step 3).

---

## Step 7 — Try it

1. Open Kinexus and go to **Finances → Budget**.
2. Tap **Bank feed** → **Connect my bank**.
3. Kinexus asks **"Bring in transactions from"**. Pick the first day you want bank transactions
   from (it starts on the 1st of last month). Tap **Continue to OpenFeed**.
   You only set this once.
4. You'll be taken to OpenFeed. Sign in, connect your bank if you haven't before, and tick the
   accounts you want to share with Kinexus.
5. You'll come back to Kinexus and see **"Bank connected"**.
6. Within a few minutes, a banner appears: **"N bank transactions to sort"**. Tap it, pick a
   category for each one, and tap **Add**.

From then on, Kinexus checks for new transactions about every 4 hours on its own.

**Need transactions from a different period?**

1. Tap **Bank feed** → **Pull transactions**.
2. Pick a **From** date and a **To** date (up to 2 years at a time).
3. Tap **Pull transactions**. Anything you already have is skipped, so it's safe to repeat.

---

## If something goes wrong

| What you see | What to do |
| --- | --- |
| "Bank feeds aren't set up on this server yet" | One of the 5 `OPENFEED_…` settings is missing in Vercel. Check Steps 2 and 6, then redeploy. |
| "That bank connection link expired" | Just tap **Connect my bank** again. |
| "Bank sharing wasn't completed" | You closed OpenFeed or didn't tick any accounts. Try again. |
| Bank feed shows **Paused** | Your OpenFeed account is out of credits. Top up in OpenFeed (10c per connected person per month). |
| Bank feed shows **Reconnect needed** | Tap **Reconnect** and sign in to OpenFeed again. |
| Anything else | Copy the message you see and send it to Claude. |

**Costs:** OpenFeed charges 1 credit (10 cents) per person sharing their bank, per month.
You get 10 free credits to start.

---

## Technical notes (for developers — you can ignore this section)

- Settings: `OPENFEED_CLIENT_ID`, `OPENFEED_APP_ID`, `OPENFEED_APP_PRIVATE_KEY`,
  `OPENFEED_DPOP_PRIVATE_KEY`, `OPENFEED_TOKEN_KEY`; optional `OPENFEED_REDIRECT_ORIGIN`
  (defaults to `EXPO_PUBLIC_WEB_URL`), `OPENFEED_ISSUER`, `OPENFEED_API_BASE`.
  PEMs may be single-line with literal `\n` (that's what `pnpm openfeed:keys` produces).
- JWKS at `/budget/bank-feed/jwks.json` exposes only the app key's public half (`kid` = RFC 7638
  thumbprint). The DPoP key is never published. Rotate by changing the env var and redeploying.
- Flow: `POST /budget/bank-feed/connect` → PAR (PKCE S256, private_key_jwt) → OpenFeed login →
  `GET /budget/bank-feed/callback` → DPoP token exchange → if no grant yet, consent deep-link →
  `/budget/bank-feed/consent-return/:state` → refresh → grant check → first sync.
- Sync: refresh token is AES-256-GCM encrypted in `finance_bank_feed_secrets` (service role only).
  Pulls accounts, then transactions since last sync minus 10 days, never before the feed's
  `sync_start_date` (chosen at connect, default 1st of last month; only changeable on a new
  connection or reconnect). Pending transactions skipped. Dedupe on `(feed_id, external_id)`.
- Range pull: `POST /budget/bank-feed/pull {householdId, from, to}` (max 732 days, ≤7 years back,
  needs budget-entry rights) syncs every active household feed for that window; doesn't move
  `last_synced_at`.
- Cron: `/api/budget/bank-feed/cron` as six once-daily entries (Vercel Hobby), syncing feeds
  older than 2.5h. Requires `CRON_SECRET`.
- Errors: `403 disclosure_grant_required` → `revoked`, tokens + unsorted rows purged (CDR);
  401/expired refresh → `needs_reauth`; 402 → `suspended`.
- Disconnect deletes feed, tokens, accounts and unsorted rows; reconciled budget txns stay.
  Kinexus doesn't request `grant:self:revoke`, so users also stop sharing in OpenFeed.
- Migrations: `20261203100000_finance_bank_feeds.sql`, `20261204090000_finance_bank_feed_start_date.sql`
  (both applied to the Kinexus project).
