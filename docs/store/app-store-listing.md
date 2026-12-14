# App Store and Google Play: listing pack

Everything you paste into App Store Connect and the Google Play Console. Draft from the code as of 14 Dec 2026, so check each answer against the live app before you submit.

---

## 1. URLs

| Field | Value |
|---|---|
| Marketing / website URL | https://kinexus-green.vercel.app |
| Support URL | https://kinexus-green.vercel.app/support |
| Privacy Policy URL | https://kinexus-green.vercel.app/privacy |
| Terms (custom EULA, Apple) | https://kinexus-green.vercel.app/terms |
| Account deletion URL (Google) | https://kinexus-green.vercel.app/data-deletion |
| Contact email | pzappft@gmail.com |

When you move to a custom domain, change `SITE_URL` in `apps/kinexus/src/features/site/site.ts` and update every URL above in both consoles.

---

## 2. Listing copy (drafts)

**App name:** Kinexus: Household Planner  *(30 characters max on Apple)*

**Apple subtitle** (30 characters): Meals, lists, money, family

**Google short description** (80 characters):
Plan meals, share lists, track budget and nutrition together as a household.

**Full description:**

> Kinexus puts the whole household in one calm place.
>
> • Today: your day at a glance: tasks, tonight’s dinner, and a private journal
> • Meals: plan the week, save recipes, and build the shopping list automatically
> • Calendar: one shared family calendar, with optional Google Calendar sync
> • Lists: checklists, wishlists, watchlist, reading list, and saved finds
> • Money: household budget, net worth, and optional Australian bank feeds
> • Nutrition: food log, barcode scanning, goals, sleep, and mood. Private by default
> • Train: workouts, training plans, and timers
>
> Invite your partner, adults, teens, and kids. Roles decide who sees what. Turn on only the modules you use.
>
> Optional AI: connect Claude, ChatGPT, or another assistant to plan meals or fill your shopping list. You see a preview before anything changes.
>
> No ads. We never sell your data. Delete your account any time from Settings.

**Apple keywords** (100 characters, comma-separated, no spaces):
`family,meal planner,shopping list,budget,calendar,household,chores,recipes,food log,workout,organizer`

**Category:** Lifestyle (primary), Productivity (secondary)

---

## 3. Apple: App Privacy ("nutrition label")

App Store Connect → your app → **App Privacy** → **Get Started**.

1. **Do you or your third-party partners collect data?** Yes.
2. **Tracking:** No. Kinexus has no ads, no ad SDKs, and no cross-app tracking.
3. For each data type below, answer: **Linked to user: Yes. Used for tracking: No.**

| Data type (Apple's name) | Collected? | Purpose |
|---|---|---|
| Contact Info → Email Address | Yes | App Functionality |
| Contact Info → Name | Yes | App Functionality |
| Health & Fitness → Health | Yes (weight, height, sleep, mood) | App Functionality |
| Health & Fitness → Fitness | Yes (steps, workouts) | App Functionality |
| Financial Info → Other Financial Info | Yes (budget, bank feed transactions) | App Functionality |
| User Content → Photos or Videos | Yes (recipe and meal photos) | App Functionality |
| User Content → Other User Content | Yes (recipes, lists, journal, calendar) | App Functionality |
| Identifiers → User ID | Yes | App Functionality |
| Diagnostics → Crash Data | No (no crash SDK installed) | — |
| Usage Data, Location, Contacts, Browsing History, Purchases | No | — |

---

## 4. Google Play: Data safety

Play Console → **Policy and programs** → **App content** → **Data safety** → **Start**.

1. **Does your app collect or share user data?** Yes.
2. **Is all data encrypted in transit?** Yes.
3. **Can users request data deletion?** Yes. Give the deletion URL from section 1.
4. Data types: tick the same ones as the Apple table. For each one choose **Collected: Yes, Shared: No**, then **Processed ephemerally: No**, **Required: No (optional)**, except Email and User ID, which are **Required**. Purpose: **App functionality**.
   - Google lists "Health info" and "Fitness info" separately. Tick both.
   - "Financial info → Other financial info": tick.
   - "Photos and videos → Photos": tick.

**Sharing note:** service providers acting for you (Supabase, Vercel, AI providers) count as **not shared** in Google's definitions.

---

## 5. Google Play: Health apps declaration

Play Console → **App content** → **Health apps**.

1. Tick **Nutrition and weight management**, **Sleep management**, and **Stress management, relaxation, mental acuity** (for mood).
2. Answer **No** to: medical device, clinical, Health Connect, human-subject research.

---

## 6. Content and age rating

**Apple age rating questionnaire:** answer **None** to everything. Choose **No** for unrestricted web access. If the app opens arbitrary web pages inside itself, answer Yes instead. Expected rating: **4+**, or 12+ if web access is ticked.

**Google IARC questionnaire:** category **Utility, productivity, communication, or other**. Answer **No** to violence, sexuality, language, controlled substances, and gambling. "Users can interact or exchange content": **Yes**, because household members share content.

**Google target audience:** 18+ only. Teens and kids join through an adult's household, so do not mark the app as aimed at children. A "Designed for Families" listing brings much stricter rules.

---

## 7. Account and sign-in for review

Both stores require a working demo login:

1. Create a test account with a sample household, meals, lists, and a few nutrition logs.
2. Put the email and password in **App Review Information** (Apple) and **App access** (Google). Don't commit them to this repo.
3. Note in review notes: "Bank feeds are Australia-only and optional; Google Calendar and AI connections are optional."

---

## 8. Open questions before submitting

- [ ] **Sign in with Apple:** Apple requires it on iOS if the app offers Google sign-in (guideline 4.8).
- [ ] **Publisher name:** decide whether you publish as an individual or a business. Individual developer accounts show your legal name on the store.
- [ ] **"Free while in early access":** shown on the website and Support FAQ. Change it once pricing is decided.
- [ ] **AI training:** check that each AI provider's API terms on your plan don't use your data for training, before claiming that anywhere.
- [ ] **Screenshots:** Apple needs 6.9" and 13" iPad (if iPad is supported). Google needs at least 2 phone screenshots and a 1024×500 feature graphic.
