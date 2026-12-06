# Korean-first life-admin assistant for Mom: technology evaluation

*Research date: 2026-12-06. Not an implementation plan yet. Every claim is labeled:*

- **[Confirmed]**: verified against official documentation (Apple, Google, Kakao, Twilio, USPS, HHS, Anthropic) during this research.
- **[Reported]**: reported consistently by reputable third parties, but no official source was found.
- **[Unverified]**: my belief or an inference. It needs a proof of concept (POC) or a phone call before you rely on it.

---

## 0. Summary

1. **Don't build a standalone app first.** The hard part isn't the UI. It's getting her information (texts, mail, email, bills) into one place without her doing anything. The best interface is one she already uses: the iPhone share sheet or Back Tap, a contact in Messages or KakaoTalk, and her spoken Korean. Behind that sits a small backend that you own and that keeps structured records.
2. **The iPhone 12 is the biggest technical constraint.** iOS 27 still supports it, but it gets **no Apple Intelligence** [Confirmed]. That means no Live Translation in Messages or Phone and no Visual Intelligence. Most of Apple's built-in translation features this year need an iPhone 15 Pro or later. Rule out the obvious alternative first: a ~$500–600 phone upgrade could replace months of custom work (see §6).
3. **iOS doesn't let third-party apps read SMS or iMessage.** Proactive text monitoring is possible only through workarounds:
   - a Shortcuts "Message" automation set to run immediately [Reported; the setup is fragile];
   - a Mac that mirrors her Messages (the BlueBubbles pattern) [Confirmed that it works; it costs hardware and privacy];
   - for spam, a Message Filter extension, which sees only unknown senders and can't save anything [Confirmed].

   Email (Gmail API) and paper mail (USPS Informed Delivery emails) are much easier to automate fully.
4. **USAA has no public consumer API** [Reported]. Fully automated retrieval and payment of her USAA bill isn't realistic. The reliable route is USAA autopay, paperless statements and alert emails sent to her Gmail, and the assistant parses and explains them. Payments stay with you or with autopay, never with the AI.
5. **Nobody can remotely *control* an iPhone from Android or a PC** [Reported; Apple restriction]. You can only *see* her screen, through Google Meet, Zoom or TeamViewer QuickSupport screen broadcast, and guide her by voice.
6. **Recommended approach (Option C, §4):**
   - **Inputs:** Gmail ingestion, USPS Informed Delivery, an "Explain this" share/Back Tap shortcut, and optionally SMS capture.
   - **Backend:** Claude for extraction and explanations, Postgres for records.
   - **Outputs:** answers to her in Korean (spoken), a family dashboard for you, and urgent-only push alerts to your Android.
   - **Cost:** about **$10–30/month** recurring, roughly **4–8 weekends** to reach a solid v1.
   - **Phase 0** needs no code and probably removes 30–50% of your workload by itself (autopay, paperless, account clean-up).

---

## 1. Platform facts that shape everything

| Fact | Status | Implication |
|---|---|---|
| iOS 27 supports iPhone 11 and newer, so the iPhone 12 gets it | [Confirmed] (Apple via MacRumors/9to5Mac) | The platform is good through roughly 2027–28 |
| Apple Intelligence (Live Translation, Siri AI, Visual Intelligence) needs iPhone 15 Pro or newer | [Confirmed] | None of Apple's AI translation works on her phone |
| Live Translation in **Messages** supports Korean; the **Phone** app may or may not | Messages [Confirmed]; Phone [Unverified] | Only matters if you upgrade her phone |
| Apple Translate app, camera/Live Text translation, Korean dictation, Korean Siri and Korean "Speak Text" voices work without Apple Intelligence | [Unverified in detail; long-standing iOS features] | Free on-device building blocks |
| Live Voicemail transcription is English (US/Canada) only | [Reported] | Voicemail in Korean needs a custom path |
| Third-party apps can't read SMS or iMessage. A Message Filter extension sees only **unknown-sender SMS/MMS**, can't use the network except through Apple-mediated deferral, and **can't write to a container shared with its app** | [Confirmed] (Apple IdentityLookup docs) | A native app can't act as an inbox monitor |
| Shortcuts personal automations: since iOS 17/18, "Message" triggers can run without asking | [Reported] (Cassinelli, others; Apple's docs are inconsistent) | The main candidate for auto-forwarding texts. Needs a POC on iOS 27 (the option was renamed "Confirm Before Run") |
| The Message trigger needs a Sender **or** a "Contains" value. Workaround: "contains a space" | [Reported] | Misses messages with no space, such as codes. Acceptable |
| Back Tap (double/triple-tap on the back of the phone) can run a Shortcut on the iPhone 8 and later | [Unverified, but a well-known feature] | A one-gesture "help me" button |
| Assistive Access gives a simplified, large-button iOS; it can include most third-party apps but not the App Store | [Confirmed] (Apple support) | Strong option for her home screen. POC whether Shortcuts, the share sheet and Back Tap still work inside it |
| Nobody can remotely control an iPhone; only view it, with screen broadcast via Meet, Zoom or TeamViewer QuickSupport | [Reported] (TeamViewer KB and others) | Guided help by voice and view only |
| An Apple **Recovery Contact** must own an Apple device (iOS 15+) | [Confirmed] (Apple support) | You can't be her recovery contact from Android. Pick another relative with an iPhone, or use a recovery key |

---

## 2. Capability by capability

For each capability: options, how far it can be automated, feasibility, and build versus buy.

### 2.1 Communication and translation

| Approach | What it covers | Notes |
|---|---|---|
| **Papago (Naver)** / Google Translate apps | Camera, photo, text and conversation translation; good Korean | Free. Literal translation only, no "what should I do?". She has to open an app. **Buy** |
| **ChatGPT / Gemini / Claude apps** in Korean | Natural explanations, follow-up questions, photos of documents, Korean voice | ChatGPT has Korean Live voices [Confirmed in OpenAI release notes]. Gemini Live's Korean support on iPhone is **[Unverified]**. Free tiers have limits, Plus is ~$20/mo. No memory of her records, and she has to start each conversation herself. **Buy, as an interim step** |
| **Custom "Explain this" shortcut** (share sheet + Back Tap → Take Screenshot → POST to your backend → Korean explanation shown large and read aloud with Speak Text) | Any screen, any app, any photo of mail | This is the core of the product. ~1–2 days to build. Your backend adds her context ("this is from USAA; last month was $142") and saves the item. **Build (thin)** |
| Composing English replies | She dictates in Korean (Korean dictation) → the backend drafts polite English → the shortcut copies it to the clipboard or opens a Messages/Mail draft | Feasible [Unverified details]. Keep a human "send" tap; never send automatically |

**Can be automated:** about 90% of "what does this mean" questions, if getting the content in takes a single gesture.
**Not feasible:** a floating overlay inside other apps. iOS has no system overlay for third-party apps; Back Tap plus the share sheet is the closest substitute.

### 2.2 Proactive message monitoring

| Source | Best option | Automation | Reliability | Notes |
|---|---|---|---|---|
| **Email** | Consolidate everything into one Gmail account (forwarding from Naver/Daum/iCloud if needed). Gmail API `users.watch` → Pub/Sub, or poll every 5 min | Full | High | [Confirmed] Gmail push docs. Apps Script is a free, low-maintenance alternative for polling |
| **SMS / iMessage, option A** | Shortcuts "Message" automation, contains " ", Run Immediately → Get Contents of URL (POST sender and text) to the backend | Near-full | Medium: [Reported] behavior varies across iOS versions; may show a banner; OS updates can reset it | Free. **POC #1.** She must agree to it, and she can switch it off herself |
| **SMS / iMessage, option B** | A Mac mini (used, ~$300–500) at your home, signed in to her Apple ID with Messages in iCloud and Text Message Forwarding; a script reads `chat.db` (the BlueBubbles pattern) | Full | High once set up; macOS updates can reset Full Disk Access permissions [Reported] | Full message history plus attachments. Her Apple ID on your hardware is a big trust and security step. Fallback if option A fails |
| SMS spam only | Message Filter extension (native app, $99/yr developer account) | Classification only | High | Unknown senders only, and no data leaves the extension. Low value given the carrier filters and iOS 26 "Screen Unknown Senders" already available [Unverified] |
| **Paper mail** | USPS Informed Delivery: daily email with images of the address side of up to 10 letters [Confirmed] → Gmail → the assistant flags "USAA envelope arriving today: open it and press the Explain button" | Full (exterior only) | High | Free. Contents still need a photo |
| **Voicemail** | (a) Manual: share the voicemail audio to the Explain shortcut. (b) Conditional call forwarding (no answer/busy) to a Twilio number → record → transcribe → Korean summary to her and to you | (a) manual; (b) full | (b) depends on the carrier [Unverified] | (b) means her voicemail moves off the carrier. **POC #5** |
| Patient portals | Apple Health Records (SMART on FHIR; Epic, Cerner, athena) [Confirmed], but it holds clinical records, not appointments. MyChart emails and texts are the real appointment signal | via email/SMS | High | Turn on email and text reminders in every portal |

**Distinguishing important messages from routine ones:** a cheap classifier (Claude Haiku 5.5) on every item labels it bill, appointment, payment confirmation, cancellation, delivery, personal, marketing, or possible scam. Only actionable items reach her or you.

### 2.3 Appointment management

- **Extract** appointments from email/SMS/photos with structured-output LLM calls. Fields: provider, date and time, address, phone, preparation and what to bring, source message ID, status.
- **Deduplicate and reconcile:** match on (provider, date ±1 day). Keep a status history (scheduled → rescheduled → cancelled) and keep every source message linked.
- **Single place:** a Google Calendar owned by her account and shared with you. The iOS Calendar app shows it natively and you see it on Android [Unverified that this needs no extra setup; it's standard CalDAV/Google account sync]. The database is the source of truth; the calendar is a projection of it.
- **Reminders in Korean:** a scheduled Shortcut at 9am fetches the daily briefing → shows it in large text → Speak Text in Korean. Or a push notification that she taps to hear it.
- **"When is my next appointment / what do I bring?"** Answered from the database with tool calls, not from model memory. Each answer cites its source ("from the text Kaiser sent on Nov 28").
- **Automation level:** high, provided appointment reminders arrive by email or SMS. Robocall-only reminders are the gap; they need voicemail capture.

### 2.4 Bills and payments

| Need | Options | Recommendation |
|---|---|---|
| See bills | Statement emails (paperless) + photos of paper bills → extraction into a `bills` table (issuer, statement date, **amount due now**, balance, annual premium, due date, autopay flag) | **Build** extraction. Keep the three amounts in separate fields and **never let the model merge them** |
| Payment status, failed and unusual charges | **Plaid** (Transactions; read-only bank feed) for her checking and cards, or simply bank alert emails to Gmail | Bank email alerts first (free, zero maintenance). Plaid later if needed. Plaid pricing for individual developers is **[Unverified]**; check its current plans |
| USAA insurance | No public API [Reported]. USAA supports autopay, payment in the app/by phone/by mail, and payment from another bank's bill pay [Confirmed, USAA billing FAQ] | Autopay on USAA + paperless + billing alerts to Gmail. The assistant explains each statement and compares it with the previous one |
| Making payments | Aggregators that pay arbitrary billers (Prism shut down in 2023; doxo charges fees and is a frequent target of complaints [Unverified]) | **Don't automate payments.** Use autopay where possible. Otherwise the assistant prepares a "pay $X to Y by date" task and **you approve or perform it**, or it opens the biller's official payment page for her |
| Duplicate and unauthorized payment prevention | Rules in your database: one open bill per issuer per period; alert if a payment appears without a matching bill or two payments match one bill | **Build** (simple SQL rules) |
| Credentials | Fewer logins (autopay) + a password manager (§2.10) | |

**Not feasible, or not advisable:** an AI that logs into USAA and pays bills by screen-scraping. It's fragile (multi-factor authentication, bot detection), may breach the terms of service, and is the highest-risk action in the whole system.

### 2.5 Insurance

- **Input:** USAA statement and declarations PDFs (download from usaa.com once a year, or paperless email) and photos of paper notices.
- **Analysis:** Claude reads the PDF directly (native PDF input up to 600 pages [Confirmed in Anthropic docs]) and fills a structured schema: coverages, limits, deductibles, premium per vehicle/property, discounts, fees, term dates.
- **Comparison:** compare the stored structured records year over year in code (deterministic), then have the LLM explain the differences in Korean. Label each statement as **verified** (a field on the document), **inferred** (e.g., "the premium went up across the industry"), or **unknown** ("call USAA to ask why"). Reserve Opus-class models for this monthly or yearly job; it's cheap at that volume.
- **"Why did my insurance go up?"** Often the documents don't say. The honest answer is "the declarations show coverage X unchanged and the premium +18%; the reason isn't stated. Here is a Korean script/English question for USAA". That is still valuable.

### 2.6 Scam and fraud protection

- **Layered defense:**
  - carrier filters (e.g., T-Mobile Scam Shield and similar, [Unverified] per carrier);
  - iOS Silence Unknown Callers and unknown-sender filtering;
  - your assistant's analysis;
  - a "trusted sources" list in the database (real USAA, bank and doctor phone numbers and domains).
- **Analysis:** an LLM classification with explicit signals (urgency, gift cards/crypto/wire transfers, link domain vs. the real one, a callback number not in the trusted list, a sender name that doesn't match the address). Output a **risk level plus reasons plus "what to do"** in Korean, never a bare "safe". Hand-written rules catch the most common patterns (toll-road SMS, package redelivery, IRS/SSA impersonation).
- **Escalation to you:** high risk + she engaged (clicked a link, or a reply was drafted) → immediate push to your Android.
- **Security note: prompt injection.** Scam emails will contain text aimed at your LLM. The ingestion pipeline must have **no write or send tools**: it classifies and extracts only.

### 2.7 Persistent knowledge and records

Use **structured tables, not a chat transcript or only a vector store**:

`people_and_providers`, `trusted_contacts`, `documents` (original file + OCR text + hash), `communications` (raw source + classification), `appointments` (+ status history), `bills`, `payments`, `insurance_policies` / `policy_snapshots`, `tasks` (owner: mom, you or the assistant; due date; state), `cases` (issue → resolution notes).

- **Questions:** the LLM gets read-only tools (`next_appointments`, `bill_history(issuer)`, `search_documents(q)`, `open_tasks`) and must cite its sources. Postgres full-text search plus optional pgvector covers search.
- **Hosting:** Neon or Supabase free/low tier Postgres, with documents in encrypted object storage (S3/R2). Your environment already has a Neon connection.
- **Why not a ChatGPT/Claude Project as the memory?** Uploaded files aren't structured, deduplicated or auditable. "Did I already pay?" has to come from a ledger, not from recall.

### 2.8 Voice and accessibility

- **Input:** iOS Korean dictation (free, on-device). Or record audio in the shortcut → speech-to-text on the server (OpenAI, Google Chirp and Naver Clova all handle Korean well [Unverified ranking]). Run a POC to compare dictation with server-side speech-to-text on her actual speech.
- **Output:** the Speak Text action with a Korean Siri voice (free, offline) is good enough for v1. Neural text-to-speech (Google Cloud, Azure, OpenAI, ElevenLabs) sounds more natural for daily briefings and costs pennies a month at her volume [Unverified exact free tiers].
- **UI:**
  - Assistive Access, or a single Home Screen page with 3–4 big Shortcut icons labeled in Korean: "이게 뭐예요? (What is this?)", "오늘 할 일 (Today)", "다음 병원 예약 (Next appointment)", "도와줘 (call my child)".
  - Back Tap ×2 → Explain this.
  - Set the iPhone language to Korean if it isn't already.
- **Authentication:** Face ID + the password manager + autopay = almost no logins. Your backend authenticates the shortcut with a long per-device token stored in the shortcut, which can be revoked.

### 2.9 Family experience (you, on Android or a computer)

- **Dashboard:**
  - **v0:** a Google Sheet, or a Postgres view in a cheap admin UI (Retool/Appsmith/NocoDB).
  - **v1:** a small web app (PWA) with sections "Needs you", "Upcoming 14 days", "Bills and changes", "Handled by the assistant this week", "Scam alerts".
- **Notifications:** urgent only, to Android via ntfy (free, self-hostable), Pushover, or Telegram/email. A daily or weekly digest email covers everything else.
- **Escalation rules (examples):**
  - payment failed or overdue;
  - bill more than 15% above the previous one;
  - new insurance or medical charge over $X;
  - high-risk scam that she engaged with;
  - an appointment cancelled less than 48h before;
  - the assistant couldn't classify an item with confidence for more than 24h.
- **Remote help:**
  - **Voice call + screen broadcast:** Google Meet ("Present screen" → Start Broadcast) [Confirmed in Google help], Zoom, or TeamViewer QuickSupport on her phone with TeamViewer on yours [Confirmed in TeamViewer KB]. View only.
  - **One-tap "Help me" Shortcut on her phone:** texts you plus a screenshot plus the last item she explained, then starts a call.

### 2.10 Additional capabilities

| Capability | Feasible? | How | Status |
|---|---|---|---|
| Voicemail transcription and explanation | Yes | Share to shortcut (manual) or carrier forwarding to Twilio (automatic) | POC |
| **Live phone translation** | Partly | (1) **Ask for a free interpreter.** Covered health providers and insurers must offer one under ACA §1557 [Confirmed rule; some 2024 provisions are stayed in court, check hhs.gov/1557]. Many large companies have Korean interpreter lines [Unverified per company]. (2) A three-way call with you. (3) A custom Twilio + realtime speech-to-speech bridge: experimental, latency and accuracy risk on medical/financial calls. (4) Apple Live Translation on a newer iPhone, with Korean in the Phone app **[Unverified]** | (1) is the best answer |
| Customer service help | Yes | Before a call: an English script plus Korean cheat-sheet generated from the case record. After a call: she says what happened in Korean → it's saved to the case | Build (small) |
| English forms | Partly | Photograph the form → Korean field-by-field explanation + suggested answers from her profile. She or you write them in. Auto-filling PDF forms is possible for fillable PDFs | Build (medium) |
| Remote screen sharing | View only | Meet / Zoom / TeamViewer | Buy |
| Passwords | Yes | **Bitwarden Families** (~$47.88/yr in 2026 [Reported]; emergency access, works on Android + iOS). Apple Passwords works for her alone, but you can't share with it from Android | Buy |
| Prescription refill reminders | Yes | Pharmacy apps/text reminders (CVS, Walgreens and others) → captured via SMS/email → tasks. Many pharmacies also offer automatic refills | Buy + ingest |
| Physical mail scanning | Yes | Informed Delivery (exterior) + "Explain this" photo (contents). Paid mail-scanning services (Earth Class Mail and similar) need a change of address: overkill | Buy + build |
| Daily spoken Korean briefing | Yes | Scheduled shortcut or push → server-generated briefing → TTS | Build (small) |

---

## 3. Capability-to-technology map

| Capability | Existing software (buy) | Custom (build) | Automation level |
|---|---|---|---|
| Translate and explain anything | Papago, ChatGPT app (interim) | Explain-this shortcut + backend with context | High, one gesture |
| Compose English replies | ChatGPT app | Dictate → draft → copy to clipboard | Medium, she taps send |
| Email monitoring | Gmail filters | Gmail API/Apps Script → classifier | Full |
| SMS monitoring | Carrier spam filters | Shortcuts message automation, or a Mac relay | Medium–full, after POC |
| Paper mail | USPS Informed Delivery | Digest parser | Full (exterior) |
| Appointments | Google Calendar, portal reminders | Extraction + dedupe + calendar sync | High |
| Bills | Autopay, paperless, bank alerts | Bill ledger + change detection | High (read side) |
| Payments | Autopay, bank bill pay | Approval tasks only | Deliberately manual |
| Insurance | USAA app/website | PDF → structured snapshot → diff → Korean explanation | High |
| Scam protection | Carrier filters, iOS filters | Risk analysis + trusted list + escalation | High (advisory) |
| Records and Q&A | — | Postgres + tool-calling Q&A | High |
| Voice | iOS dictation, Speak Text | Optional neural TTS/STT | High |
| Simple UI | Assistive Access, Back Tap | 3–4 Korean-labeled shortcuts | — |
| Family dashboard and alerts | ntfy/Pushover, Sheets | Web dashboard + escalation rules | High |
| Remote help | Meet/Zoom/TeamViewer | "Help me" shortcut | View only |
| Passwords | Bitwarden Families | — | — |
| Phone interpreting | Free legal interpreter services | (Experimental bridge) | Low |

---

## 4. Solution options

### Option A: Existing software only ("configure, don't build")
ChatGPT Plus (or Gemini) in Korean with Gmail/Calendar connected, Papago, Assistive Access, autopay/paperless, Informed Delivery, Bitwarden, Google Meet for help, and a shared Google Calendar.
- **Cost:** $0–25/mo. **Effort:** 1–2 weekends of setup. **Maintenance:** low.
- **Gaps:**
  - nothing proactive for SMS;
  - no ledger, so "did I pay?" answers are unreliable;
  - no family triage, so you still check everything yourself;
  - she has to start every conversation.
- **Verdict:** do this as **Phase 0** in any case.

### Option B: Low-code automation
Option A + Make/Zapier/n8n + Airtable/Google Sheets: Gmail trigger → LLM step → row in a sheet → digest email to you; an iOS shortcut posts to a Make webhook.
- **Cost:** $10–40/mo (Make/Zapier tiers) + LLM. **Effort:** 2–3 weekends.
- **Weaknesses:** branching logic, dedupe and tool-calling Q&A get unwieldy in low-code tools; prompt and versioning control is weak; schemas built in sheets are brittle.
- **Verdict:** fine for prototyping; you'll outgrow it.

### Option C: Thin custom backend + native iOS surfaces (**recommended**)
- **Her surfaces:** Shortcuts (Explain this, Today, Next appointment, Help me), Back Tap, Speak Text, optional message automation, Assistive Access.
- **Backend:**
  - a small TypeScript or Python service (Cloudflare Workers / Render / Fly / Cloud Run) with Postgres (Neon) and object storage;
  - Claude API: Haiku 5.5 for triage, Sonnet 5.5 for explanations and extraction, Opus 5.5 for monthly insurance analysis;
  - Gmail API ingestion, a scheduler, ntfy/email for you.
- **Your surface:** a small web dashboard (PWA) + digest + urgent push.
- **Cost:** $10–30/mo. **Effort:** v1 in ~4–8 weekends. **Maintenance:** low–medium; the risk is iOS Shortcuts behavior changing.

### Option D: Chat-app front door (KakaoTalk channel bot or SMS/MMS number)
Same backend as C, but she talks to a "비서" (assistant) contact in **KakaoTalk** or in **Messages** (a Twilio number).
- **KakaoTalk:**
  - Kakao i Open Builder skills have a **5-second timeout**, so longer LLM answers need the AI-chatbot **callback**, which requires approval [Confirmed in Kakao docs].
  - The callback URL validity is documented as both 1 and 5 minutes [Confirmed inconsistency].
  - Whether the bot receives photos and voice is **[Unverified]**.
  - Setting up a channel business from the US is **[Unverified]**.
- **SMS/MMS via Twilio:**
  - She texts a photo to a contact.
  - US traffic needs toll-free verification (sole proprietors are exempt from the business registration number; privacy and terms URLs are required from 2026-09-15) [Confirmed, Twilio], or 10DLC registration.
  - A few dollars a month.
- **Strength:** the most natural conversation, with follow-up questions in a familiar thread.
- **Weakness:** compliance and approval friction; no "screenshot of what I'm looking at" gesture. Combine it with C's shortcuts.
- **Verdict:** a strong **Phase 3 add-on** if she prefers chatting. Run POC #4 first.

### Option E: Native iOS app
SwiftUI app + share extension + widgets + App Intents (Siri phrases in Korean) + Assistive Access-optimized scene (iOS 26 API [Confirmed]) + optional Message Filter extension.
- **Costs:**
  - $99/yr Apple developer account;
  - distribution via TestFlight (builds expire after 90 days [Unverified for the current policy]) or ad-hoc with a yearly profile;
  - you need a Mac and Xcode.
- **Gains over C:** a nicer UI, widgets, push notifications. It doesn't make SMS monitoring any easier.
- **Verdict:** only if C's shortcut UX proves too clunky for her. Maybe Phase 5.

### Option F: Mac mini relay (adds to C)
Gives C full text-message ingestion when POC #1 fails. ~$300–500 one-time + always-on Mac at your home.

### Comparison

| | A Existing | B Low-code | **C Custom-thin** | D Chat bot | E Native app |
|---|---|---|---|---|---|
| Her experience | OK (English UI in places) | OK | **Very good** (one gesture, Korean voice) | Very good | Best |
| Proactive monitoring | Email only (via ChatGPT/Gemini, unreliable) | Email | **Email + mail + SMS (POC)** | same as C | same as C |
| Grounded records | ✗ | Partial | **✓** | ✓ | ✓ |
| Your workload reduction | Low–medium | Medium | **High** | High | High |
| Build effort | ~1–2 days | ~2–3 weekends | **~4–8 weekends** | +2–3 weekends | +4–6 weekends |
| Recurring cost | $0–25 | $20–60 | **$10–30** | +$2–10 | +$8/mo (developer account) |
| Maintenance | Low | Medium | **Low–medium** | Medium (compliance) | Medium–high |
| Fragility | Low | Medium | Medium (Shortcuts) | Medium (platform approval) | Medium (signing/distribution) |

---

## 5. Recommended stack

| Layer | Choice | Why |
|---|---|---|
| Her front end | Shortcuts + Back Tap + Speak Text (Korean voice) + Assistive Access or a pared-down Home Screen | Zero install, free, works across apps |
| Email | One Gmail account; Gmail API (watch + history) or polling | Reliable, free, has an official API |
| Text messages | Shortcuts automation (POC) → fallback Mac relay | Only feasible routes on iOS |
| Mail | USPS Informed Delivery → Gmail | Free, automatic |
| LLM | Claude API: **Haiku 5.5** ($0.10/$0.50 per million tokens) for triage; **Sonnet 5.5** ($2/$10) for Korean explanations, extraction, Q&A; **Opus 5.5** ($4/$20) for insurance diffs [Confirmed pricing as of 2026-11] | Strong Korean, vision and PDF input, structured outputs; API data isn't used for training by default [Unverified that this is current policy; check the commercial terms] |
| Records | Postgres (Neon) + R2/S3 for originals, encrypted at rest; app-level encryption for account numbers | Structured, queryable, cheap |
| Backend | One small service + cron (Cloud Run / Render / Workers) | Few moving parts |
| Your UI | PWA dashboard; ntfy or Pushover for urgent alerts; daily or weekly email digest | Works on Android and desktop |
| Calendar | Google Calendar owned by her, shared with you | Shows in iOS Calendar and on your Android |
| Passwords | Bitwarden Families | Cross-platform, emergency access |
| Remote help | Google Meet screen broadcast + voice | Free, works from Android |

### Estimated recurring cost (monthly)

| Item | Estimate |
|---|---|
| LLM: ~100 triaged items/day on Haiku (~2k tokens in, 300 out) | ~$1 |
| LLM: ~20 explanations or Q&A per day on Sonnet (~5k in incl. image, ~1k out) | ~$10–15 |
| LLM: monthly insurance and bill analysis (Opus) | <$2 |
| Hosting + Postgres + storage | $0–10 (free tiers are likely enough) |
| Neural TTS/STT (optional) | $0–3 |
| Bitwarden Families | ~$4 |
| Twilio number + SMS (only for Option D or voicemail) | $2–10 |
| **Total** | **~$15–35/mo**, plus an optional one-time Mac mini |

### Build complexity (rough, for one experienced developer)

| Component | Effort |
|---|---|
| Phase 0 account clean-up | 1–2 days spread over a few weeks, mostly phone calls |
| Explain-this shortcut + backend endpoint + storage | 2–3 days |
| Gmail ingestion + classification + extraction (appointments, bills) | 4–6 days |
| Records schema + Q&A with tools + citations | 3–5 days |
| Family dashboard + digest + escalation rules | 3–5 days |
| SMS automation POC → production | 1–3 days (or 3–5 for the Mac relay) |
| Insurance snapshot and diff | 2–3 days |
| Voicemail forwarding | 2–3 days |
| Evaluation set: real anonymized samples of her mail and messages + expected outputs | 2 days. Don't skip this |

---

## 6. Assumptions worth challenging

1. **"It must run on her iPhone 12."** It will. But an iPhone 16e/17 (~$500–600) adds Apple Intelligence: Korean Live Translation in Messages [Confirmed], probably in calls [Unverified for Korean], on-device notification summaries, and possibly better call screening. Several POCs below would become unnecessary. Price that against your hours.
2. **"The assistant should pay bills."** Autopay plus alerts removes most of the payment work with zero AI risk. Keep the AI in the "explain and verify" role, with you as the approver.
3. **"Translation is the product."** For high-stakes calls, the legally required free interpreter (§1557 for health; many insurers and utilities also offer one) beats any AI. The assistant's job is to tell her to ask for one, in English: "I need a Korean interpreter, please."
4. **"Monitor everything."** Start with email + mail + the Explain gesture. Two weeks of logging your actual help requests (Phase 0) will show whether SMS capture is worth its fragility.
5. **"A separate app for you."** A digest email plus urgent push may be all you need. Build the dashboard only after the digest proves insufficient.
6. **Legal and account authority.** Many problems are about access, not technology:
   - a durable financial power of attorney and a healthcare proxy/HIPAA release naming you;
   - being added as an authorized person on her USAA policy [Unverified what USAA allows: call them];
   - a "trusted contact" at her bank or brokerage.

   These let you resolve issues directly by phone, without her credentials.
7. **Human help.** Korean American community service organizations in many metro areas help seniors with benefits, insurance and forms in Korean, often for free [Unverified for her area].
8. **Elder-fraud protections:** credit freezes at the three bureaus, carrier SIM-swap/port-out locks, and the Do Not Call registry. Each takes an hour, is free, and permanently reduces risk.

---

## 7. Major risks and dependencies

| Risk | Impact | Mitigation |
|---|---|---|
| A Shortcuts message automation silently stops after an iOS update | Missed texts | Heartbeat: if no SMS arrives in 48h, alert you. Fallback: the Mac relay |
| Wrong extraction (amount due vs. balance; wrong appointment date) | Late payment, missed appointment | Separate typed fields; deterministic checks (dates in the future, amounts consistent with history); show the source snippet; route low-confidence items to you |
| Overconfident scam verdicts | She ignores a real notice or trusts a fake | Risk levels with reasons; "verify by calling the number on your card"; trusted-contacts list; never say "safe" |
| Prompt injection in incoming emails | LLM manipulated into misleading her | Ingestion has no tools; quote untrusted content; the Q&A agent is read-only; no automatic sending or payment |
| Sensitive data (medical, financial) in your backend | Breach | Minimal data, encryption, least-privilege keys, per-device revocable tokens, no long-lived bank credentials (Plaid tokens if any), regular backups; document consent with her |
| Her Apple ID on a Mac relay | Account compromise, trust | Only if needed; a dedicated macOS user; FileVault; she knows and agrees |
| Kakao or Twilio approval and compliance changes | Front door breaks | Keep shortcuts as the primary channel; the chat bot is optional |
| You are the only maintainer | Everything stops if you're busy | Prefer bought components; Phase 0 changes work without any code; keep a short runbook |
| Platform API changes (Gmail OAuth verification for a personal app, Kakao policies) | Rework | Gmail for a single user can run in "testing" mode, but refresh tokens expire after 7 days in testing [Unverified for 2026; check before building]. Apps Script avoids this |
| Her dependence and confusion | Tool abandonment | Co-design with her; ≤4 buttons; same phrasing every time; a weekly 10-minute check-in |

---

## 8. Proofs of concept before committing

| # | POC | Pass criterion | Effort |
|---|---|---|---|
| 1 | **Shortcuts Message automation** on iOS 27/iPhone 12: "contains space", Run Immediately/no confirmation, POST sender + body to a test endpoint; screen locked; after a reboot; SMS and iMessage; Korean and English | ≥95% of 50 test messages captured over a week with no prompts she has to answer | 2–3 h |
| 2 | **Back Tap → Take Screenshot → upload → Speak Text Korean** latency and UX; also inside **Assistive Access** | Under 10 s end to end; works inside Assistive Access (or decide against Assistive Access) | 2–4 h |
| 3 | **Korean explanation quality**: 30 real items (USAA statements, medical letters, scam texts) through Sonnet 5.5 vs. Haiku 5.5, judged by her and by you | She understands without your help on ≥80%; zero dangerous errors on amounts and dates | 1 day |
| 4 | **KakaoTalk channel bot** (only if she lives in KakaoTalk): create a channel from the US, Open Builder access, callback approval, receiving images | A photo in → Korean explanation out within 60 s | 1–2 days |
| 5 | **Carrier conditional forwarding** to a Twilio number → recording → Korean summary | Works on her carrier; voicemail greeting acceptable | 3–4 h |
| 6 | **Gmail ingestion** on 3 months of her real email: classification precision/recall for bills and appointments | ≥95% recall on bills and appointments | 1 day |
| 7 | **Insurance diff**: two USAA declarations pages → structured snapshot → Korean explanation | Every number matches the documents; verified and inferred clearly separated | 4 h |
| 8 | **Dictation**: iOS Korean dictation vs. server speech-to-text on her actual voice | Fewer corrections needed | 2 h |
| 9 | **Remote help drill**: she starts a Google Meet screen broadcast on her own with a Korean picture guide | She manages it alone 3 times out of 3 | 30 min × 3 |

---

## 9. Phased roadmap

**Phase 0: No code (weeks 1–3)**
- One Gmail account; forward other inboxes; paperless and email alerts everywhere; autopay for USAA and utilities.
- Bank alerts for payments over $X, failed payments and low balance.
- USPS Informed Delivery; Bitwarden Families with you as emergency access; credit freezes; carrier port-out lock.
- Google Calendar shared with you; portal reminders by email or text.
- Papago + ChatGPT (Korean voice) on her phone as a stopgap; Google Meet help drill.
- Legal: power of attorney, HIPAA release, USAA authorization.
- **Log every help request for two weeks** to set priorities.

**Phase 1: "Explain this" (weeks 3–5)**
- POCs 2, 3, 8.
- Backend endpoint + storage; Explain-this + Help-me shortcuts; Korean speech output.
- Every item she explains is saved; scam-risk escalation to you; daily digest email to you.

**Phase 2: Proactive email and mail (weeks 5–8)**
- POCs 6, 7.
- Gmail ingestion, classification, extraction into appointments, bills and tasks; Google Calendar sync.
- Informed Delivery parsing; "Today" shortcut with a spoken morning briefing.
- Bill change detection; insurance snapshot and diff.

**Phase 3: Texts and voice channels (weeks 8–11)**
- POC 1 → production, or the Mac relay.
- POC 5 voicemail.
- Optional: POC 4 KakaoTalk / Twilio SMS chat front door.
- Grounded Q&A ("When is my next appointment?") over the records.

**Phase 4: Family dashboard and polish (weeks 11–14)**
- PWA dashboard; escalation rules tuned from real data; weekly "handled by the assistant" report.
- Evaluation set re-run on each prompt or model change.

**Phase 5: Optional**
- Form-filling help; customer-service call prep and notes; Plaid feed; native app if the shortcut UX limits her; realtime phone-interpreter bridge (experimental).

---

## 10. Sources

**Apple platform**
- [iOS 27 compatible iPhones (MacRumors)](https://www.macrumors.com/2026/09/14/ios-27-compatible-iphones/)
- [iOS 27 supports iPhone 11 and newer (MacRumors)](https://www.macrumors.com/2026/06/08/ios-27-supports-iphone-11-newer/)
- [iOS 27 and Siri AI compatibility (TechRadar)](https://www.techradar.com/phones/ios/ios-27-and-siri-ai-compatibility-explained)
- [Apple: Use Live Translation on iPhone](https://support.apple.com/en-us/123720)
- [AppleInsider: iOS 26 Live Translation languages](https://appleinsider.com/articles/25/06/11/new-ios-26-translation-tool-works-inside-calls-chats-video)
- [Asiae: Korean added to Live Translation](https://www.asiae.co.kr/en/article/2025110410190888668)
- [Apple: SMS and MMS message filtering (IdentityLookup)](https://developer.apple.com/documentation/identitylookup/sms-and-mms-message-filtering.md)
- [Apple: deferQueryRequestToNetwork](https://developer.apple.com/documentation/identitylookup/ilmessagefilterextensioncontext/deferqueryrequesttonetwork(completion:).md)
- [Apple: Shortcuts automations](https://support.apple.com/guide/shortcuts/apdfbdbd7123/)
- [Apple: Shortcuts event triggers](https://support.apple.com/en-gu/guide/shortcuts/apd932ff833f/ios)
- [Matthew Cassinelli: automations run immediately](https://matthewcassinelli.com/automations-run-immediately-shortcuts-notifications/)
- [re-text-forward: can iPhone forward SMS automatically (2026)](https://re-text-forward.com/blog/can-iphone-forward-sms-automatically.html)
- [Shortcuts automation fixes for iOS 27](https://calpaper.app/guides/shortcuts-automation-not-running/)
- [Apple: Set up Assistive Access](https://support.apple.com/guide/assistive-access-iphone/devcd5016d31)
- [Apple: customize apps in Assistive Access](https://support.apple.com/en-hk/guide/assistive-access-iphone/devd7d3e3b512/ios)
- [WWDC25: Assistive Access session](https://developer.apple.com/videos/play/wwdc2025/238/)
- [Apple: Set up a recovery contact](https://support.apple.com/102641)
- [Apple: Health Records](https://apple.com/healthcare/health-records/)
- [Apple: Health Records vendor guidelines](https://support.apple.com/guide/healthregister/apde63dd3f84/web)
- [Telus: Live Voicemail (English only)](https://telus.com/business/support/article/apple-live-voicemail)
- [Apple: iOS feature availability](https://www.apple.com/ios/feature-availability/)

**Messaging, Mac relay and remote help**
- [Kakao: AI chatbot callback guide](https://kakaobusiness.gitbook.io/main/tool/chatbot/skill_guide/ai_chatbot_callback_guide)
- [Kakao: skill response JSON format](https://kakaobusiness.gitbook.io/main/tool/chatbot/skill_guide/answer_json_format)
- [Kakao: bot REST API](https://developers.kakao.com/docs/ko/bot/rest-api)
- [Twilio: toll-free verification onboarding](https://support.twilio.com/hc/en-us/articles/13264118705051-Toll-Free-Verification-Onboarding-Guide)
- [Twilio changelog: business registration numbers for toll-free (Feb 2026)](https://www.twilio.com/en-us/changelog/business-registration-numbers-required-for-toll-free-messaging-p)
- [BlueBubbles server docs](https://docs.bluebubbles.app/server)
- [BlueBubbles FAQ](https://bluebubbles.app/faq/)
- [TeamViewer: mobile-to-mobile connections](https://www.teamviewer.com/en-us/global/support/knowledge-base/teamviewer-classic/mobile/connections-from-mobile-to-mobile-devices/)
- [Google Meet known issues / mobile presenting](https://support.google.com/meet/answer/7290456)

**Google and AI assistants**
- [Gmail API push notifications](https://developers.google.com/gmail/api/guides/push)
- [Gmail API users.watch](https://developers.google.com/gmail/api/v1/reference/users/watch)
- [Gemini iPhone app launch](https://blog.google/products/gemini/gemini-iphone-app/)
- [Gemini on the Korean App Store](https://apps.apple.com/KR/app/id6477489729)
- [OpenAI: voice mode FAQ](https://help.openai.com/ko-kr/articles/8400625-voice-mode-faq)
- [OpenAI: ChatGPT release notes](https://help-lb.openai.com/en/articles/6825453-chatgpt-release-notes)
- [TechRadar: Gmail and Calendar in ChatGPT](https://www.techradar.com/ai-platforms-assistants/chatgpt/im-loving-the-new-gmail-and-calendar-access-in-chatgpt-plus-heres-how-to-use-it)

**Bills, mail, legal and passwords**
- [USAA: insurance billing support](https://usaa.com/support/insurance/billing)
- [USAA: billing FAQ](https://www.usaa.com/support/insurance/billing/faq/)
- [apis.io: USAA provider entry](https://apis.io/providers/usaa/)
- [Open Banking Tracker: USAA](https://openbankingtracker.com/provider/usaa)
- [USPS Informed Delivery](https://www.usps.com/manage/informed-delivery.htm)
- [USPS: Informed Delivery basics](https://faq.usps.com/articles/FAQ/Informed-Delivery-The-Basics)
- [HHS: Section 1557 language access letter](https://www.hhs.gov/sites/default/files/ocr-dcl-section-1557-language-access.pdf)
- [HHS: limited English proficiency fact sheet](https://www.hhs.gov/civil-rights/for-individuals/section-1557/fs-limited-english-proficiency)
- [Federal Register: Section 1557 final rule (May 2024)](https://www.govinfo.gov/content/pkg/FR-2024-05-06/html/2024-08711.htm)
- [Bitwarden pricing](https://bitwarden.com/pricing.md)
- [Bitwarden Families](https://bitwarden.com/en-gb/products/families.md)

**AI pricing**
- Claude API model pricing and capabilities: Anthropic documentation, snapshot of 2026-11-03.
