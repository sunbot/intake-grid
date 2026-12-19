# Logging, editing and deleting food

## Measures (what a food can be logged in)

`FoodMeasures.For(food)` (Domain/Units) lists the measures a food really supports, and the app only offers those:

| Kind | Where it comes from | Example |
|---|---|---|
| Count / named portion | the food's own USDA or label portions | almond (1.2 g), large (egg), container, scoop, slice, serving |
| Volume | **solid food:** only through a volume USDA measured for that food (tbsp = its measured cup ÷ 16). **Drink per 100 ml:** exact ml conversions | cup, tbsp, tsp; for drinks also fl oz and ml |
| Mass | exact unit conversion; **never** for a drink measured per 100 ml (that would need its density) | g, oz |

A **restaurant item** (`NutrientBasis.Serving`, entered from the restaurant's own nutrition information) has one measure:
its own count ("burger", or "serving" when none was named). It is stored per 100 servings so the same arithmetic applies; its
diary snapshots record no gram weight, weights and volumes are refused (never guessed), the typo limit is 50 servings, and it
can't be a recipe ingredient or a Fill the Gaps suggestion.

Every measure is computed by the same `QuantityResolver` that converts a logged amount, so a measure the app offers always
resolves to the same weight on the server. Labels are natural ("almond", "container"); the original USDA wording is kept and
shown under each measure ("From USDA: cup, whole"). A solid food without a measured volume says so instead of offering cups.
Measures are sent with every food (`measures` on `GET /api/foods/{id}`, search and match results).

### Names of USDA portions

- A portion is named by its first word ("slice", "large", "container"), which must resolve back to that same portion.
- A description led by a number that qualifies the noun is named by the whole phrase: "100 calorie package" →
  **100-calorie package** (plural "100-calorie packages"), "1-3 ring thin pretzel" and "…thick pretzel" stay two measures.
  The phrase is also the unit that's sent and stored, and `QuantityResolver` matches it exactly (description, label or plural);
  if several portions share that name with different weights, it isn't offered. A number followed by a unit keeps the noun
  ("6 oz container" → container). Entries logged earlier as "calorie" still resolve to the same 18 g.
- "calorie", "kcal" and "NFS" are never a measure, and a portion that starts with a weight ("oz, NFS", "oz, without shell",
  "oz grilled patties", "lb, boneless") is a weight (offered as g/oz), not an item called "nfs", "shell" or "patty".
- The original USDA description is always kept (`source`) and shown under the measure.

### Foundation foods with no USDA measures

Many USDA Foundation foods have no portions in USDA's own download (e.g. "Nuts, almonds, whole, raw": none in
`food_portion.csv`), so only g/oz can be offered. Most continue an SR Legacy food and carry its NDB number (here 12061, SR
Legacy "Nuts, almonds", which has almond 1.2 g and cup, whole 143 g). `enrich-usda-portions` (below) copies the SR food's
portions onto the Foundation food only when `EquivalentPortions` shows they're the same physical food:

- the shared NDB number (USDA's link), **and** every word of the SR name appears in the Foundation name, which adds only
  "raw", "whole", "halves" or "kernels" (so no other variety, state, cut, salt level or form: Honeycrisp ≠ Golden Delicious,
  raw ≠ grilled/dried/roasted, ground flaxseed ≠ whole seeds);
- if the Foundation name adds a cut ("whole", "halves"), only portions naming that cut, and items, are taken: whole almonds
  get "cup, whole", never "cup, sliced/slivered/ground", and no plain cup;
- weights are copied unchanged, each borrowed portion records `origin` ("USDA SR Legacy “Nuts, almonds” (FDC 170567, same
  NDB 12061)"), and the app shows it under the measure. Nutrition, names and ids are never changed.

Anything that can't be shown to be the same food stays without household measures (the command lists each one and why).
Against the 2026-04 Foundation and 2018-04 SR Legacy downloads it fills 49 of 115 linked foods; 66 are left as they are.

```bash
# From backend/src/NutriPlan.Api, with DATABASE_URL pointing at the database to change:
dotnet run -- enrich-usda-portions <foundation folder> <sr legacy folder>           # dry run: lists what would change
dotnet run -- enrich-usda-portions <foundation folder> <sr legacy folder> --apply   # saves; safe to re-run
# In the Docker image the folders are under /data/usda:
#   dotnet NutriPlan.Api.dll enrich-usda-portions /data/usda/<foundation>/<…> /data/usda/<sr legacy>/<…> [--apply]
```

On a hosted deployment with no shell (Render), set the environment variable `Usda__EnrichPortions` to `dry-run` and restart: the
server logs every food it would change and each one it leaves alone, and saves nothing. Then set it to `apply` and restart to
save, and **remove the variable afterwards** (it is harmless but runs every start). It uses the USDA files baked into the image
(`Usda:SeedFolder`).

It only touches Foundation foods with **no** portions, so re-running changes nothing. A fresh database gets this automatically
after the first-start USDA import; an existing one only when someone runs the command. Undo:
`update foods set portions = '[]' where source = 'UsdaFoundation' and portions @> '[{}]' and not exists (select 1 from jsonb_array_elements(portions) p where p->>'origin' is null);`
Diary and plan entries keep their snapshots; recipe ingredients keep their stored grams until edited or re-matched.

### Search

`FoodRanker` adds a small +2 to a food with a count or household-volume measure from USDA data (its own, or borrowed as above)
(`FoodRanker.HasMeasuredPortion`). That only separates otherwise-equal matches: what you asked for (raw/cooked, the food
itself), the source's trust and your own history all count for more.

## Editing an amount

- `PATCH /api/diary/{id}` accepts `{ amount, unit }` (and still `scale` / `meal` / `date`); `POST /api/plan/{id}/amount`
  does the same for a planned item (only while it's planned).
- `ItemAmounts.ChangeAsync` resolves the new amount to a weight and scales **the entry's own logged nutrition** by the change
  in weight (same unit: the ratio of amounts). Historical numbers are never re-read from a food that changed since, and the
  amount, unit, weight and nutrition always agree. Recipes change in servings; quick entries have no amount.
- An entry can always change its amount in its own unit (even an older one such as "oz (23 whole kernels)" or "2 eggs"
  stored as "serving"); plural spellings count as the same unit. Undo sends the previous amount, unit and weight, so an
  older unit is restored exactly.
- Refused with the reason (400): zero/negative/non-numbers, amounts that would round to nothing (under 0.001, or 0.01 g/ml),
  more than 5 kg, 5 litres or 50 servings (new logs too), a measure the food doesn't have, converting a drink to grams, a unit
  sent without an amount, or converting an old entry whose original weight is unknown.
- Typing "1,000" is refused (it could mean 1000 or 1.000); a decimal comma like "1,5" is fine.
- The app's `features/quantity` model (parse, convert, preview) mirrors this exactly for the live preview; the server is
  authoritative. One `QuantityPicker` is used by the diary editor, new logs/plans/recipe ingredients, planned items and Ask.
- The diary and planned-item editors keep the height they opened at (`BottomSheet` `steadyKey`): opening the measure list
  scrolls inside the editor instead of pushing the sheet's top and title up (#52). The sheet still gives way to the keyboard.
- Typing: decimals with `.` or `,`, fractions `1/2`, `1 1/2`, `½`, `1½`. Switching measure keeps the physical amount.
- Save is disabled for invalid amounts and while saving; a failed save keeps the draft; Undo restores the previous amount
  and measure (and meal).
- **View nutrition** in the editor shows the saved entry's snapshot, including catalog nutrients and units. Missing values say
  "Not reported"; a reported zero stays zero. It does not include unsaved quantity changes or read the food's current nutrition.
  Recipe values may be incomplete when ingredients or nutrients were missing.

## Deleting

Swipe a logged diary row left (Today and Week) to reveal **Delete**; it never deletes by itself. Tapping Delete hides the row
and shows Undo; the server delete happens when the Undo window closes (about 5 s). One row is open at a time; tapping a row or
starting to scroll closes it (that tap doesn't open the editor). A drag has to be clearly sideways to take the touch, so taps and
vertical scrolling are untouched. Screen readers get a "Delete" action on the row, and Delete is also in
the editor. Press and hold does nothing special (it opens the editor like a tap).

On Today, open a nonempty meal's **…** menu and choose **Clear breakfast/lunch/dinner/snack**. The confirmation names the date and
number of logged entries; planned items are not removed. Undo cancels the clear before the five-second window closes.
Only the confirmed entries are sent to the server, so entries added later are left alone. If a confirmed entry was moved
or removed meanwhile, the clear fails as a whole and the diary refreshes. Clearing a logged planned item reopens its plan.

**A logged recipe's ingredients:** tap it → **Show ingredients**: each counted ingredient scaled to the servings you logged,
from the recipe as it is now (lines the recipe doesn't count are listed as such). If the recipe changed since you logged it,
the old and new totals are shown. **Log as separate foods** (tap twice) replaces the entry with one entry per counted ingredient,
each editable on its own; a planned-meal link moves to the first one, and your saved recipe doesn't change. API:
`GET /api/diary/{id}/ingredients` (preview) and `POST /api/diary/{id}/split`, both for your own entries only.

**Moving or copying a meal** (**…** → Move or copy…; press-and-hold selection was removed at the owner's request): choose Move
or Copy, a day (Yesterday / Same day / Tomorrow, ‹ › for any other) and a meal. Move uses `POST /api/diary/move` (with
`toDate`); moving to the same meal on the same day is disabled. Copy uses `POST /api/diary/copy`; the meal stays and copies
are added. Both offer Undo: a move goes back, a copy's new entries are deleted. Single foods are still edited, moved (their
meal) or deleted on their own.

- Implementation: `features/diary/SwipeableDiaryRow.tsx`: React Native's own `PanResponder` + `Pressable` (not a gesture-handler
  swipe component: inside `ReanimatedSwipeable` taps on the row and on the revealed Delete button never arrived on an Android phone,
  so editing and deleting didn't work). `GestureHandlerRootView` and gesture-handler's `ScrollView` on Today/Week stay from the
  earlier version and still work. With reduced motion on, the row jumps instead of sliding.
- Web: works with touch (phone browsers). A desktop mouse drag does not open the swipe; use Delete in the editor there.

## Barcode scanner

- Android keeps continuous autofocus (expo-camera's Android `autofocus` option focuses once at a corner of the preview, so it
  isn't used). Blur is usually the phone held closer than its camera can focus: the guide is shorter and wider, a hint asks for
  15–20 cm, a **zoom** toggle (a share of the phone's own max zoom, so magnification varies by phone) lets you stand back, and a
  **torch** toggle helps in dim light.
- **Type the barcode** is always available (digit count and check digit validated). It's also offered when camera access is
  denied (with Open settings when Android won't ask again) or the camera fails to start.
- One lookup at a time; a code that just failed isn't looked up again for 4 s while the camera keeps seeing it. USDA → Open
  Food Facts lookup, Retry for temporary failures, and manual label entry for unknown codes are unchanged; a focus problem is
  never reported as "not found".
- Devices whose Google Play services lack ML Kit barcode scanning can't scan with the camera; typing the barcode still works.

### Web scanner (Chrome on Android, desktop browsers)

`features/scan/ScanCamera` is split by platform. Android/iOS use `ExpoScanCamera` (expo-camera `CameraView`, the same props as before).
On web, `ScanCamera.web.tsx` opens the camera itself when the browser has `BarcodeDetector`, because expo-camera's web camera
can't be told a picture size, a focus mode or a lens: it asks for `facingMode: environment` only, so Chrome returns its default
size (measured: 640×480 even from a camera that supports 3840 px wide), stretched over the screen, and the focus mode it tries
to set is dropped by its own converter. What the web scanner does (pure logic in `webCamera.ts`, tested):

- Requests the rear camera at an ideal 1920×1080; if the browser says that can't be met it retries looser (rear camera, then any).
- Applies continuous focus only when the camera's capabilities list it. If the default lens reports focus modes **without**
  continuous (fixed focus), it tries the other rear lenses once, one at a time (a phone can't open two), keeps the first with
  continuous focus (if none has it, the browser's own choice stays), and closes the rest. No device ids or labels are hard-coded; a camera that reports
  nothing about focus is left as the browser chose it. No repeated restarts.
- **Zoom** is offered only when the camera has a zoom range with a real step above the normal view; it goes to 2× (never
  further: more is only digital enlargement). **Torch** is offered only when the camera lists it. Native buttons are unchanged.
- Reads EAN-13, EAN-8, UPC-A and UPC-E (the formats this browser's detector supports) about four times a second, one detection
  at a time, paused while the tab is hidden. The screen's gate, lookup, haptics and manual entry are shared with native.
- Browsers without `BarcodeDetector` (Safari, Firefox) use the previous expo-camera scanner unchanged (it loads a decoder).
- Failures say what to do: blocked (how to allow it in Chrome), no camera, in use by another app/tab, not https. Typing the
  barcode is always offered. The camera and the detection loop stop when you leave the screen or the camera is taken away.
- Development builds log the chosen camera's size, focus modes, zoom range and torch support to the console (no images, ids or tokens).

## Logging your recipes by asking

Ask ("I had my turkey chili and toast for lunch") offers one of your saved recipes on a line when its **whole name** was
said ("turkey chili", "turkey chilis", "turkey chili with beans"); part of a name counts only after "my" ("my chili"), so
"banana" is a banana, not your banana bread. Ingredients and categories never count. The recipe is chosen first, and the
database foods stay listed as alternatives. Servings come only from a serving count ("2 servings", a bare "2"); anything
else ("a bowl", "300 g", nothing) is 1 serving marked "Check servings" until you set it. "Log N selected" sends foods and
recipes in one request (`/api/diary/foods` with `recipes`), saved together or not at all. Planning keeps its separate
recipe cards. Code: `AssistantService.OwnRecipeNamed` / `ServingsSaid`, app `features/ask/draft.ts`.

## Changing or removing a logged food by asking

Ask understands "remove the cookie from yesterday", "delete my lunch rice" and "change my lunch rice to 1 cup" (Claude, or
the built-in rules when Claude is unavailable). It looks only in your own diary, on the day said (default today) and in the
meal said, if any, and lists the entries whose names contain every word you said (otherwise entries sharing a meaningful
word), up to four. Nothing changes when you ask: each entry shows what is logged now and, for a change, what it would become
(previewed with `ItemAmounts` from the entry's own snapshot, so the numbers are exactly what Save would give; a measure the
food doesn't have is explained instead). Tapping **Remove** hides it with Undo and deletes when the Undo window closes;
tapping **Change to …** saves the new amount and offers Undo, which puts the old amount back. When several entries match,
you pick one. Code: `AssistantService.EntryEditsAsync` / `MatchEntries`, `DiaryService.PreviewAmountAsync`, app
`features/ask/EntryEditsCard.tsx`.

## When Ask can't find a food

Nothing is logged until you tap the button. A food with no database match shows "No food found. Tap to search." and the
button reads "Choose food" (disabled), or "Set amount" / "Fix N foods" for other blockers (short, so they fit on a phone).
Search words are respelled the way USDA spells them first (`FoodService.AsUsdaSpells`: donut → doughnut, yoghurt → yogurt,
omelette → omelet, courgette → zucchini, aubergine → eggplant, chilli → chili). The model's own sentence is checked
(`AssistantService.TruthfulReply`): a reply that says something "was logged/added/saved" or promises "I'll update it" is
dropped, because Ask never changes anything itself; the app's wording is shown instead.

A cooked/raw word ("cooked", "raw", "baked"…) is a preference, not part of a food's name. When it comes with a dish
("macaroni and cheese cooked", added by the language model), the search also runs without it, and the version whose best
match is named with more of the words you said wins (`FoodService.MatchAsync`). Before this, "1 cup macaroni and cheese"
offered "Fish, cooked, as ingredient" with no amount; it is now "Macaroni or noodles with cheese", 1 cup = 230 g. Staples
named with their state ("cooked rice", "raw spinach") are unchanged. On 40 cooked/raw lines against local USDA data, only
cooked oatmeal, macaroni and cheese, mashed potatoes and roasted sweet potato changed, each to the right food.

A bare category word means the food itself (`FoodRanker`, 2026-12-18). USDA names many foods "Category, part" ("Nuts,
almonds", "Chicken, breast"), so the ranker reads the part as the food. When every segment after the category is only a
descriptor ("NFS", "raw", "fresh", "plain"), the category is the food: "half an ounce of fish" is now "Fish, raw" or "Fish, NFS",
not "Fish sandwich, NFS"; "beef" is "Beef, NFS", not "Beef curry". Meat-free stand-ins and by-products ("Chicken, meatless",
"Chicken, tail", "Chicken, back", "Chicken, skin (…)") get the same strong penalty as organ meats, so "chicken" is chicken meat
and "chicken thigh" in a recipe is the thigh, not the skin. Filet mignon, which USDA calls beef tenderloin, is searched as
"beef tenderloin steak" (`FoodService.AsUsdaSpells`, also for recipe lines in `IngredientQuery`). Checked on 97 everyday
logging lines and the recipe matching benchmark against local USDA data: the benchmark is unchanged; on the logging lines
only fish, beef, chicken, pork (Ask), chicken thigh (recipe), filet mignon, bacon (Ask: turkey bacon instead of meatless bacon)
and a recipe's "1 potato" (a whole potato instead of 38 g of potato skin) changed.

## Planning your recipes by asking

"Plan 2 servings of turkey chili for Friday dinner" (a future day is always planning, never logging) uses the same review card as
logging: your recipe named like that is chosen first, with the servings you said (no count said: 1 serving, flagged "Check
servings"), and the database foods stay available as alternatives. **Plan N selected** sends foods and recipes in one request
(`POST /api/plan/foods`, `items` plus `recipes`; `DiaryService.BuildFoodsAndRecipesAsync` validates every item before anything is
written, so it is all or nothing, with the same idempotency key as logging). Planned entries are never counted as eaten, and
Undo removes exactly the entries just planned. A recipe already in the review isn't listed again as a card; a partly-named recipe
("plan chili" when yours is "Turkey chili verde") still appears as a card with a one-tap Plan button for 1 serving.

## Days and meals in what you ask

Ask works the day out from your phone's date with fixed rules (`DateReferences`), never by a language model's arithmetic: when
Claude understood the sentence, a day the rules recognise replaces Claude's (`RuleBasedInterpreter.DateFor`); Claude's date is
kept only for wording the rules don't know ("the weekend").

- today, tonight, this morning/evening, yesterday, tomorrow, the day before yesterday, the day after tomorrow;
- "last Tuesday" (always before today, so on a Wednesday "last Wednesday" is a week ago), "next Tuesday" (on a Tuesday, a week on);
  a bare "Tuesday" is the coming one when planning and the last one when you say you had it ("I had pizza on Tuesday");
- "2 days ago", "a couple of days ago", "a week ago", "in 3 days" (up to 60 days or 8 weeks; further than that is not read as a day);
- "Dec 3", "December 3rd", "3 Dec", "the 3rd of December": the nearest one, so "Jan 2" said on 16 December is next month;
- possessives: "tomorrow's breakfast", "yesterday's lunch rice", "Friday's dinner".

Some words also give the meal when you didn't name one: last night, tonight, this evening, "Friday night" → dinner; this
morning, "yesterday morning" → breakfast. A meal you name wins ("popcorn as a snack last night"), an implied meal never turns
a search into a log, and edits search the whole day ("remove the pizza from last night" looks in every meal). Numeric dates
(12/3) are not read: they clash with fractions and mean different days in different countries. A day in the future is always
a plan. When logging to a day other than today, the review says "Logging to yesterday, not today" and the confirmation names
the day.

## Follow-ups add to the open card

"Half an ounce of fish", then "and an apple": the apple goes into the review card that's still open instead of a second
card, marked "Just added" (a word, not just colour), and the follow-up's reply is short: "Added an apple. That's 119
calories so far." ("so far" because nothing is logged yet; "at least" while a food has no amount or match). It joins only
when it is the same kind of request (log, or plan for a plan) for the same day, names no other meal, and found only foods
(`canJoin` in `features/ask/draft.ts`; a log is `LogFood` or `FindFood`). Anything else gets its own answer: "toast for
lunch" when the card is on breakfast, another day, a recipe search, a change to a logged entry. Once a card is logged, the
next foods start a new one.

**Corrections to the open card** are worked out on the phone with fixed rules (`features/ask/followUp.ts`, unit-tested;
no AI, no server call): "actually, make that one ounce" / "make it two" / "change the fish to 2 oz" (amount, only in a
measure the food really has: `sayAmount` in `draft.ts` returns nothing rather than guess, and the reply says to tap the
row), "remove the apple" / "no toast" (remove), "that was for lunch" (meal), "make that yesterday" (day; plans can't move
into the past). Food names can be several words ("change the chicken thighs to 4 oz", "the chicken thighs were 4 oz"),
and a food named after the amount is the one meant, with or without "of" ("make that 3 oz of chicken thighs", "make that
3 oz chicken thighs"; without "of" only after a unit such as oz, g, cup or slice, so "make that two eggs" is still a count).
"That"/"it" alone means the food added last; a named food always wins over it. A name that fits more than one row asks
which ("Which chicken do you mean: chicken thighs or chicken breast?") and changes nothing, unless one row is called exactly
that. Two names for one amount must be the same food ("change the chicken to 4 oz of chicken thighs": the narrower one
wins); if they are different foods, or one isn't on the card ("change the chicken thighs to 4 oz of collards"), it asks
which one and changes nothing (`findTarget` in `followUp.ts`). A correction naming
nothing on the card goes to Ask as usual (it may be about a logged entry). Nothing is logged until you tap Log.

**Moving and scrolling**: the card is a sibling of the conversation's turns, keyed by card, so moving it under a newer
reply reorders it without remounting (open sheets and state survive). The screen follows the newest message with one
animated scroll after the new content is laid out (`onContentSizeChange`), not on timers. On web the list turns off the
browser's scroll anchoring (`overflow-anchor: none`): moving the card took Chrome's anchor away and snapped the list to the
top for a frame before the scroll began. The browser test records every scroll position and fails on no scroll, a single
jump, or any step backwards.

**The card**: a compact "Today · Snacks ▾" at the top opens the Meal and day sheet (Breakfast/Lunch/Dinner/Snacks;
Yesterday/Today or Today/Tomorrow for plans; Pick a date with day steps; Done). Why the meal was picked ("Suggested from
the time of day") is said in the sheet only. Rows: checkbox, a readable name ("Fish (unspecified)" for USDA's "Fish, NFS";
the stored name and the edit sheet keep USDA's), the amount and its grams, calories on the right; tap to edit. At the
bottom: the meal's total in large type marked "not logged yet", Protein/Carbs/Fat with words, then "+ Add food" and "Log N
foods" (they wrap on narrow screens or large text). The one-key guard against logging twice is unchanged.

**Undo, redo and Start over** (owner's Ask UX brief, phase 1, 2026-12-19). The conversation and its meal drafts live in one
session (`features/ask/session.ts`, unit-tested) with one history for voice, typing and touch. Each completed change is one
step: a whole request ("two eggs and toast"), a spoken correction, a checkbox, a removal, a meal or day change; changes made
in a sheet (typing an amount) become one step when it closes. Questions, failed requests and opening a sheet aren't steps.
- **Undo** (the arrow in the card's header, named "Undo adding apple"), or say/type "undo", "undo that", "scratch that";
  **redo** by saying "redo" or from **⋯ → Redo last change**. Undo puts back the exact earlier draft (same USDA matches and
  amounts): nothing is asked again. Undoing the first request leaves the card empty. A new change clears redo. "Undo lunch"
  is unclear and changes nothing. History words are checked before corrections (`historyCommand` in `followUp.ts`).
- **"Scratch that" while an answer is on its way** cancels that request ("Canceled that request."), typed or spoken (voice
  mode hands cancel words over at once instead of queueing them: review 121-B); its late answer or failure is ignored and
  the earlier meal and its undo history are untouched. A diary save is never cancelled this way.
- **⋯ → Start over** (or say "start over"): with nothing unlogged it clears at once; otherwise a sheet says what will be
  discarded ("2 unlogged foods", unticked ones included, a request still running, typed or dictated words), with **Keep meal** /
  **Start over**. The snackbar's **Undo** (on Ask the snackbar sits above the composer and voice bar, `useSnackbarLift`,
  so their buttons stay usable while it shows) and **⋯ → Restore cleared conversation** (while the new conversation is empty)
  bring back the conversation, drafts, ticks, day and unsent words (in the voice bar if it's open, still paused); a request
  that was still running comes back as text, not resent. Typing, speaking or sending anything new retires the restore, so it
  never replaces new words. Clearing drops voice mode's queue (nothing from the old conversation can be sent into the new
  one), stops the microphone and nothing turns it back on. It clears this session only (nothing was stored). Review notes:
  `docs/reviews/121-ask-history.md`.
- **The card sits under the latest reply that changed it**, so it stays in reach; unrelated answers (a recipe search) stay
  where they are and manual edits don't move it. **Remove food** is in the food's edit sheet (with Undo). With nothing
  ticked, Log is disabled and the card says "Select at least one food to log."
- **After Log** (only on confirmed success) the meal and the turns that built it fold into a receipt: "Logged to Lunch · 151
  kcal", "2 foods · Today", which opens that day in Today. The draft's history ends there: no undo, redo or restore makes
  logged food editable again, and Ask never changes it (the old snackbar Undo that deleted the new entries is gone; change
  them in Today). A correction to it ("make the fish two ounces") says it's already logged with **View in Today**; more food
  ("and an apple for lunch") starts a new draft and says so. A failed save keeps the draft and its history.
- Not built (phase 2 of the brief): editing or deleting a sent message.

**One footer per answer**: "Nutrition from USDA ⓘ" names only the sources actually in the answer (`features/ask/sources.ts`:
USDA, your own foods, Open Food Facts, your recipes), with "· Claude unavailable" when the built-in rules stood in. ⓘ opens
"About this answer": the sources, who understood the words (Claude or the built-in rules; Claude never supplies numbers),
and the limits (assumed amounts, unknown nutrients aren't counted as zero, totals are a preview). A follow-up added to an
earlier card doesn't repeat it.

Recipe search: "Your recipes" is one list (bookmark, name, kcal per serving, chevron); a new idea is its own card marked
"AI recipe idea · not saved" with kcal per serving, P/C/F, and how many ingredients matched or need review (an unmatched
line is never counted as checked). With no full match the reply says so plainly: "No exact matches. I found 2 similar
recipes (with "teriyaki" or "rice" in the name or tags) and made 2 new ideas for you."

## Needs checking on a physical Android phone (not verifiable in CI)

1. Tap a logged food on Today and Week: the editor opens; Save and Delete there work. Swipe left on a logged food: Delete appears;
   tap it: the food disappears with Undo (Undo brings it back; after ~5 s it's gone on the server and stays gone after a refresh);
   a short drag or vertical scrolling doesn't open it; TalkBack offers "Delete".
2. Editor: decimal keypad appears, the field isn't hidden by the keyboard, switching measure keeps the amount, Save/Undo work.
   Open View nutrition and return with a quantity draft: the saved amount and values remain distinct from the draft, scrolling
   and large text work, and nothing saves until Save changes is pressed. Open the measure list (on a food with many measures):
   the editor's title must not move; the list scrolls with the editor; picking a measure and typing still work with the keyboard up.
3. Scanner: sharpness at 15–20 cm, with and without zoom; torch on/off; a small barcode; dim light; denied permission;
   typing a barcode.
   **Web in Android Chrome** (confirmed on a Pixel: sharp, reads a barcode; repeat on other phones): open the site in Chrome, Today → scan;
   hold a barcode 15–20 cm away: the preview should be sharp and refocus as you move; a pickle jar's barcode should read
   within a couple of seconds; try the zoom button; deny camera access (Chrome site settings) and check the message and that
   typing works; open the camera in another app first and check the "in use" message; leave the screen and check the camera
   light goes off. Use `chrome://inspect` → the page's console in a dev build to see the chosen camera's size and focus modes.
4. Ask review: tap a row's checkbox to leave a food out (name struck through, totals and "Log N selected" update); TalkBack
   reads it as a checkbox "Include <food>".
5. Recipes: search a recipe's name in Add food: foods come first and a "Your recipes · N match" row sits below them (tap to open;
   it opens by itself when nothing else matches); opened recipes carry a "Your recipe" badge; log 1 serving
   and, on a recipe with a finished volume, 1 cup; edit the logged entry between cups and servings. On a recipe, choose an
   ingredient → pick another recipe → Use as this ingredient; the line reads "Your recipe: …".
6. Recipe editor (Phase 2): on a recipe, Ingredients → Add → search "oats" → pick cups → Add to recipe; tap the new line, change
   it to 2 cups, Save amount; Remove line asks twice; Scale recipe ×2 → Apply (servings double, per-serving kcal unchanged, line
   text doubles); on an imported recipe with unmatched lines, Review steps through only those; Log or plan in cups on a recipe
   with a finished volume.
7. Clear a meal: on a non-today date, open each nonempty meal's **…** menu and check Clear, the count/date and Cancel. Confirm and Undo:
   entries and totals return unchanged. Confirm again and wait; refresh and check only that date and meal were cleared,
   planned items remain, and a logged planned item returns to the plan. Empty meals have no **…** menu. Repeat offline:
   the error is shown and entries return or refresh when connectivity is restored.
8. Move or copy a meal: **…** → Move or copy…. Move breakfast to lunch: the foods move, amounts unchanged; Undo puts them
   back. Copy → Tomorrow → Breakfast: today's breakfast stays and tomorrow gets a copy; Undo removes only the copies. Same
   meal + same day with Move: the button is disabled. Press and hold a food: it just opens the editor (no checkboxes).
9. Plan by asking: "plan 2 servings of <your recipe> for Friday dinner" shows the recipe with 2 servings; change the servings, tap
   Plan; Week shows it on Friday under dinner as planned (not eaten); Undo removes it.
10. Large text (Android font size at maximum) on the editor, rows, Ask review and scanner.
11. Ask "I had an egg last night": the review says "Logging to yesterday, not today", the meal is Dinner, and after Log the egg
    is on yesterday's dinner (Today → ‹). Ask "plan oatmeal for tomorrow's breakfast": Week shows it tomorrow at breakfast.
12. Ask history with TalkBack and by voice: say "add a tablespoon of butter", "make that a teaspoon", untick it, "scratch that",
    tap Undo, "undo that", "redo"; the card's Undo is announced with what it undoes; ⋯ → Start over with a draft shows the sheet,
    Keep meal keeps it, Start over clears it and stops the microphone (it stays off), the snackbar Undo restores it. Log, then
    tap the receipt: Today opens on that day.

## Removing items from the grocery list

Any grocery item, including ones generated from planned meals, can be removed with the minus button on its row (Undo in the snackbar). This only hides the item for the signed-in user (`grocery_exclusions`, owner-scoped); plans, recipes and snapshots are never changed.

- **Identity**: an exclusion is keyed by ingredient (`food:{foodId}`, or `text:{lowercase name}` for unmatched lines), not by amount, aisle or date range. Merged lines from several recipes are one item, so one removal hides them all; quantity changes, recalculation and other date ranges keep it hidden.
- **Checked-off**: check marks stay a device-local state per range; a removed item is simply not shown or counted, and its check returns if restored.
- **Restore**: "Show removed items" at the bottom lists the removed items of the current range (tap to restore) and "Restore all" clears every exclusion.
- **Plan changes do not reset it**: if the plan no longer needs the item the exclusion sits unused; if it is planned again later it stays removed (visible under "removed items") until restored.

Android check: plan a recipe, open Groceries, tap the minus on an ingredient, confirm it disappears and the count drops; edit the plan's servings, return and confirm it is still gone; tap Undo or restore it from "removed items"; confirm the recipe and plan are unchanged. A second signed-in user must not see the exclusion.
