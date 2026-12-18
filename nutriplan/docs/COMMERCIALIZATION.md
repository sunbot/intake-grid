# Before opening Intake Grid up or charging for it

**Status: not cleared.** Intake Grid is a personal, invite-only app. This page is the checklist to read **before** anything
that makes it public, multi-user at scale, or paid: a public Play Store listing, open sign-up, a subscription, ads,
or sharing the food database. Claude: read this first when the owner mentions launching, pricing, publishing, or
inviting people beyond the current group, and update it as items are resolved.

Written 2026-12-07 from a session with the owner. It is a working checklist, **not legal advice**; items marked
*unverified* were not confirmed against the primary source and must be checked before relying on them.

## 1. Data licences (the biggest blocker)

| Source | Terms | What the app does today | Before charging |
| --- | --- | --- | --- |
| USDA FoodData Central (Foundation, SR Legacy, Survey, Branded) | Public domain (CC0). Credit "USDA FoodData Central" is requested, not required. Branded search: 1,000 requests/hour per IP. | Imported and stored; branded products saved when opened. Credit is shown with branded results. | Fine to sell. Keep the credit. Plan for the USDA request limit at scale (the server rate-limits these routes to 60/min; caching is in memory, single instance). |
| Open Food Facts (barcode fallback) | ODbL. Commercial use is allowed. Requires attribution (suggested: "(c) Open Food Facts contributors" wherever its data appears) and **share-alike**: publicly using an *adapted* database means offering that database under ODbL too. Mixed with other data, the result may have to be open. *Unverified: what exactly counts as "adapted" for this app.* | `OpenFoodFactsProvider` turns a scanned product into a `Food` with source `OpenFoodFacts` and it is **saved in the app's own foods table**. The source is labelled "Open Food Facts" in rows and "Open Food Facts (crowd-sourced)" in nutrition views. **No attribution line or licence notice is shown** that I could find. | Decide and record one of: (a) comply (attribution, and publish the adapted OFF-derived data under ODbL); (b) look products up live and don't store them (changes the "saved once" behaviour and the stable-snapshot rule, which still holds because diary snapshots are copies); (c) drop the barcode fallback and rely on USDA Branded. Get this checked by someone qualified. Sources: [OFF ODbL page](https://wiki.openfoodfacts.org/ODBL_License), [OFF legal guidance](https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/tutorials/license-be-on-the-legal-side/). |
| Restaurant / branded text search provider | None integrated. See `docs/RESTAURANT_NUTRITION_STRATEGY.md`. | n/a | Any paid provider needs its own terms, caching and attribution reviewed first. |

Also keep: nutrition invariants in `CLAUDE.md` (no invented numbers, provenance preserved). Selling the app does not
change them, and they are part of the product's value.

## 2. Running costs

- **Claude API** (Ask, recipe import/ideas): every active user costs money. A price has to cover it, or Ask needs a
  free-plan limit, a daily cap per user, or a cheaper model for simple requests. The built-in rules already handle simple
  requests when Claude is unavailable. Measure real cost per active user before pricing (Settings → AI usage now shows it per person; each person has a
  $0.50/day allowance, `Claude__DailyUserLimitUsd`, stored with their user id for 90 days: mention it in a privacy notice). Never put the API key in the app.
- **Hosting**: Render service and Neon Postgres. Check plan limits, backups and cold starts before real users depend on it.
- **Firebase** (Google sign-in): fine at small scale; check quotas.
- **No paid services without the owner's approval** (standing rule).

## 3. Privacy, security and accounts

Diary and body-related data is sensitive. Before opening up:
- A privacy policy and terms of service, linked in the app and the store listing. Data safety / privacy forms in the Play
  Console must match what the app really collects.
- In-app **account and data deletion** and a data export. (Not built yet.)
- Decide how sign-up works: today it is **invite-only** (`docs/AUTH.md`); open sign-up needs abuse limits, email
  verification (already required), and support.
- Check whether privacy laws apply to the users you open it to (for example GDPR in Europe, state laws in the US).
  *Unverified for this app; ask a professional.*
- Backups and restore tested; production data never touched without approval (standing rule).
- Keep the existing protections: per-user data scoping, fail-closed auth, rate limits, safe errors, anti-SSRF fetcher.

## 4. Distribution

- Check the [Google Play trader declaration](https://support.google.com/googleplay/android-developer/answer/17594752?hl=en)
  across the whole developer account. Google allows non-trader status if no apps are distributed in the EEA or UK.
  Reassess before changing regions or starting commercial activity. Intent to earn regular revenue is a factor even
  while an app is free. Individual traders should review which contact details will become public.

- A **protected release signing key** (the APK uses the Expo template debug key today). Moving to a real key forces a
  one-time reinstall for current users, and the key's SHA-1 must be registered in Firebase for Google sign-in.
- The Android package id `com.nutriplan.app` must **never** change.
- A Play Store listing needs a developer account, store assets, content rating, and testing-track steps. Whether to publish
  on iOS is undecided. Payments through the stores carry store fees. *Unverified: current fee schedule.*
- Release APKs only after CI passes, as versioned immutable artifacts (standing rule). The workflow today overwrites the
  mutable `android-latest` release.
- The web build is used daily by the owner and must keep working.

## 5. Claims and wording

Keep the app to tracking and planning. Don't present suggestions as medical or diet advice; keep "this is not medical
advice" wording in the terms. Fill the Gaps already says when it can't tell (unknown nutrients stay unknown); keep that.

## 6. Market notes (from a web search on 2026-12-07; prices change, check the stores)

- Paid calorie trackers are an established category. Roundup prices seen: MacroFactor about $72/year, Lose It! premium about
  $80/year, Yazio about $48/year. Sources: [BGR roundup](https://www.bgr.com/2246095/best-food-apps-to-track-your-calories/),
  [Fortune roundup](https://fortune.com/article/best-calorie-counter-apps/). Cronometer, MyFitnessPal and Noom were not
  priced in the results. *Unverified: current prices and plan terms.*
- **What looks different about Intake Grid** (from this codebase; not tested against the competing apps):
  - Missing nutrient values stay unknown instead of counting as zero, and every number traces to a database entry,
    user label or calculation. Claude never supplies nutrition numbers.
  - Fill the Gaps: deterministic, real portions only (plus ounces for foods people weigh), your own carbs and fat setting,
    and a note when the calories can't cover the macros left.
  - Ask: plain-language logging, changing and removing entries, with a preview and Undo.
  - Nested recipes that update every recipe using them while past diary entries stay unchanged.
- **Where it is behind** the established apps: a restaurant database, social features, wearable integrations, polish and
  scale. A paid launch would be judged on these. The most defensible niche is people who care about accurate data and
  planning rather than a general calorie counter.
- "Better flow" is not established. Before claiming it, compare logging a typical day side by side in two or three
  competing apps, with a few real users, and count taps and time.

## 7. Decisions the owner has to make (record answers here)

| Decision | Options | Answer |
| --- | --- | --- |
| Who is it for (and is it free, paid, or free with a paid tier)? | Personal only / small invited group / public free / public paid | *open* |
| Open Food Facts | comply / live lookup only / drop barcode fallback | *open* |
| What the price must cover (Claude cost, hosting) | needs measured cost per user | *open* |
| Sign-up | invite-only / open | *open* |
| Platforms | Android only / plus web / plus iOS | *open* |

## 8. Ready-to-open checklist

- [ ] Open Food Facts decision made and implemented (attribution or live lookup or removal)
- [ ] Cost per active user measured; limits or pricing set
- [ ] Privacy policy and terms published and linked; store data-safety forms match
- [ ] Account deletion and data export built and tested
- [ ] Protected signing key in use; Firebase SHA-1 registered; reinstall plan communicated
- [ ] Backup and restore tested; support contact in place
- [ ] Legal check of the data licences and privacy obligations
- [ ] Owner decisions in section 7 filled in
