# Warm Clarity Design Specification v1.0

> Markdown conversion of `Warm_Clarity_Design_Specification-v1.0.docx` (the authoritative original), kept so the spec is searchable and diffable. If they ever differ, the .docx wins. Implementation notes and flagged deviations: [`design-decisions.md`](design-decisions.md).

VERSION 1.0 • DESIGN HANDOFF FOR CLAUDE CODE

A Korean-first personal life assistant for an older adult who reads
little English and is uncomfortable with technology. The primary
experience is on an iPhone 12; the family-support experience is on
Android and desktop.

## Design intent

A calm, trusted assistant that explains, organizes and guides.
Prioritize independence, readability, emotional comfort and low
cognitive load over visual novelty. The user should immediately know
whether anything needs her attention.

## Non-negotiable principles

• Korean-first interface; original English only in a collapsed source
section.

• Large readable type, generous spacing, high contrast and labeled
controls.

• One purpose per screen; at most 3–4 main actions; no hidden
navigation.

• Use a warm cream canvas, clean cards and restrained illustrations. No
decorative flowers or large illustrations.

• Always distinguish confirmed facts, scheduled actions, uncertainty and
danger. Never equate autopay enabled with payment completed.

• Every explanation provides its source and a prominent read-aloud
action.

## How to use this document

Treat the written parameters and acceptance criteria as the
implementation contract. The embedded mockups are visual references, not
pixel-perfect specifications or live financial records. Where they
conflict with the written requirements, follow the written requirements.

# 01 / Visual references

Selected direction: Option C simplified, with Option A’s cream
background and clean, high-contrast cards. Calm and danger states share
layout, but use different status colors and language.

<table>
<colgroup>
<col style="width: 50%" />
<col style="width: 50%" />
</colgroup>
<thead>
<tr class="header">
<th><p><img
src="design-spec-media/screen-2-insurance.png"
style="width:2.55in;height:5.51254in" /></p>
<p>Screen 2 — Insurance explanation</p></th>
<th><p><img
src="design-spec-media/screen-3-scam.png"
style="width:2.55in;height:5.51254in" /></p>
<p>Screen 3 — Scam warning</p></th>
</tr>
</thead>
<tbody>
</tbody>
</table>

Reference limitations: original English should be collapsed by default
(the images show it expanded). The sender-verification claim requires
independent verification; payment follow-up requires an actual
monitoring integration. Use the \$142.18 / December 15 / \$2,004
six-month premium only as sample data.

# 02 / Color and status system

Warm neutral surfaces and deep forest green for normal actions; semantic
colors communicate state, never decoration alone.

| **Swatch** | **Token / hex**     | **Usage**                           |
|------------|---------------------|-------------------------------------|
|            | Canvas \#FAF6EE     | Main background                     |
|            | Surface \#FFFEFB    | Cards                               |
|            | Border \#E2DBD0     | Dividers; not sole control boundary |
|            | Text \#242823       | Primary text                        |
|            | Muted text \#555B55 | Secondary text                      |
|            | Brand \#14583E      | Primary actions                     |

## Semantic states and contrast

| **State / label**          | **Foreground / background** | **Contrast** | **Icon**        |
|----------------------------|-----------------------------|--------------|-----------------|
| Information / 안내         | \#234D73 / \#E8EFF6         | 7.61:1       | Info circle     |
| Completed / 완료           | \#14583E / \#E6F0E5         | 7.20:1       | Check circle    |
| Attention / 확인 필요      | \#78500B / \#FFF0D1         | 6.32:1       | Clock / alert   |
| Danger / 사기 의심         | \#A32323 / \#FCE8E5         | 6.31:1       | Shield alert    |
| Unverified / 확인되지 않음 | \#555B55 / \#EEECE8         | 5.91:1       | Question circle |

## Core contrast checks

| **Pair**                | **Ratio** |
|-------------------------|-----------|
| Primary text on cream   | 13.89:1   |
| Secondary text on cream | 6.46:1    |
| White on forest green   | 8.42:1    |
| White on danger red     | 7.44:1    |

Target 7:1 for normal text where practical; minimum 4.5:1 for normal
text. Large text AAA target is 4.5:1. Controls and essential graphics
need 3:1 against adjacent colors. Test actual rendered states, including
disabled, focus and pressed states. Reference:
https://www.w3.org/WAI/WCAG22/Understanding/contrast-enhanced.html

# 03 / Typography and spacing

Primary: Pretendard. Fallbacks: Apple SD Gothic Neo on iOS and Noto Sans
KR on Android/web. Avoid thin weights, condensed glyphs and tight line
spacing. All measurements below are logical points, not physical pixels.

| **Token**        | **Size / line height** | **Weight** |
|------------------|------------------------|------------|
| Display / amount | 48 / 60                | 700        |
| Page title       | 36 / 48                | 700        |
| Section heading  | 30 / 42                | 600        |
| Body             | 28 / 42                | 400–500    |
| Button           | 26 / 36                | 600        |
| Metadata         | 22 / 32                | 400        |
| Original source  | 20 / 30                | 400        |

## Type specimen

**오늘 할 일**

**병원 예약**

내일 병원에 가세요.

**소리로 듣기**

## Layout tokens

| **Parameter**                 | **Value**                    |
|-------------------------------|------------------------------|
| Spacing scale                 | 4, 8, 12, 16, 24, 32, 48, 64 |
| Screen margins / card padding | 20 / 20–24 pt                |
| Card gap / section gap        | 16–24 / 32 pt                |
| Button gap                    | 12–16 pt                     |
| Touch target / primary height | 60 × 60 / 72–80 pt minimum   |
| Home action height            | 88–104 pt minimum            |
| Card / button radius          | 16–20 / 16 pt                |
| Border / icon / critical icon | 1–2 / 28–32 / 40–48 pt       |

iPhone 12 portrait: 390 × 844 logical points (1170 × 2532 physical
pixels). Respect safe areas, allow vertical scrolling, support 200% text
scaling and never shrink text to fit. Larger text may require wrapping
or additional scrolling.

# 04 / Components and interaction

## Action hierarchy

| **Role**   | **Example label** | **Behavior**                                         |
|------------|-------------------|------------------------------------------------------|
| Primary    | 소리로 듣기       | Full-width filled forest green; one dominant action. |
| Secondary  | 더 물어보기       | Outlined green; follow-up question.                  |
| Protective | 가족에게 확인하기 | Filled danger red in scam state.                     |
| Navigation | 이전으로          | Clearly labeled back or home action.                 |

| **소리로 듣기** |
|-----------------|

| **더 물어보기** |
|-----------------|

| **가족에게 확인하기** |
|-----------------------|

## Iconography

Use one rounded outline family (e.g., Lucide), medium stroke weight.
Pair actionable icons with visible Korean labels: home, camera,
calendar, wallet, speaker, microphone, family, shield alert, check
circle, clock, phone and document. No swipe-only or gesture-only
interactions.

## Voice and error recovery

• Read aloud on every explanation; summarize the conclusion first.

• Large pause, resume and replay controls; slightly slower default
speech.

• Show when the microphone is active; provide a typed or retry
alternative.

• Repeat important dates and amounts before consequential actions.

• Provide clear Korean loading, offline, permission and failure states.

# 05 / Information and navigation

## Explanation pattern

| **Order** | **Content**                                                    |
|-----------|----------------------------------------------------------------|
| 1         | Immediate conclusion: what is this; does it require attention? |
| 2         | Critical amount, date, time or risk level.                     |
| 3         | What should I do now?                                          |
| 4         | What is it and why does it matter?                             |
| 5         | Source attribution and collapsed original English.             |
| 6         | Listen aloud, ask more, or request family help.                |

Keep source attribution visible near the conclusion even when the
original text is collapsed. For dangerous messages, put protective
instructions before supporting reasons.

## Home-centered navigation

Four large labeled actions. Avoid a tiny bottom navigation bar or
hamburger menu; every secondary screen has a clear return path.

| **이게 뭐예요?** |
|------------------|

| **오늘 할 일** |
|----------------|

| **다음 병원 예약** |
|--------------------|

| **가족에게 도움 요청** |
|------------------------|

## Family interface

| **Mother**                           | **Family / caregiver**                          |
|--------------------------------------|-------------------------------------------------|
| Korean only; 28 pt body              | English primary; optional Korean; 14–16 pt body |
| Low density; voice and large actions | Moderate density; dashboard, tabs, filters      |
| Immediate next steps                 | Full records, exceptions, history               |
| Warm light theme                     | Light or dark theme; same status semantics      |

# 06 / Screen requirements

These are the agreed screen concepts; only screens 2 and 3 have visual
mockups in this handoff. Other screens are specified for later design
and implementation.

| **Screen**              | **Required content**                                                                                                                                                                                                           |
|-------------------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| 1\. Home                | Four large actions: 이게 뭐예요?, 오늘 할 일, 다음 병원 예약, 가족에게 도움 요청.                                                                                                                                              |
| 2\. Explain this        | Friendly title 보험 청구서를 설명해드릴게요; amount due now \$142.18; due Dec 15; six-month premium \$2,004.00 as reference only; autopay status; three sections 무엇인가요?, 왜 중요한가요?, 해야 할 일. Listen and ask more. |
| 3\. Scam warning        | 사기 의심; risk 높음; fake package text; reasons; 링크를 누르지 마세요 / 답장하지 마세요; 가족에게 확인하기 and listen.                                                                                                        |
| 4\. Today               | 2–3 items: doctor at 2:30 PM; insurance payment handled automatically; letter to read. Large play button.                                                                                                                      |
| 5\. Next appointment    | Doctor, date/time, address, map snippet, 챙겨갈 것, call action.                                                                                                                                                               |
| 6\. Bill clarity        | Amount due now \$142.18 most prominent; total balance; annual premium; due date 12월 15일; 자동 납부: 켜짐. Unknown amounts must remain unknown.                                                                               |
| 7\. Insurance change    | Last year vs this year (+18% sample); label facts 확인된 사실 and assumptions 추정; suggested insurer question.                                                                                                                |
| 8\. Family dashboard    | Desktop 1440 × 1024: needs you, upcoming 14 days, bill changes, handled this week, scam alerts.                                                                                                                                |
| 9\. Urgent notification | Android: payment failed, USAA auto insurance, \$142.18 due Dec 15. Detail actions: Call Mom, Mark handled, View source.                                                                                                        |

## Data integrity

Use only known values. The six-month premium and annual premium are
different fields; never infer one from the other. Sample figures are not
actual bills. Distinguish autopay enabled, scheduled, paid and failed.
Do not claim a sender is authentic based on AI interpretation alone. Use
“진짜 USAA 이메일이에요” only with sufficient independent verification;
otherwise indicate uncertainty. Never promise future monitoring that is
not implemented.

# 07 / Korean copy and trust

Use warm, polite 해요체. Short sentences, familiar vocabulary, ideally
two lines per paragraph at the default scale; allow longer wrapping when
accessibility text is enlarged. Respectful, not childish or
bureaucratic.

| **Avoid**                      | **Prefer**              |
|--------------------------------|-------------------------|
| 납부 의무가 발생하였습니다.    | 보험료를 내야 해요.     |
| 조치를 취하시기 바랍니다.      | 이렇게 하시면 돼요.     |
| 인증에 실패하였습니다.         | 로그인하지 못했어요.    |
| 해당 링크에 접근하지 마십시오. | 링크를 누르지 마세요.   |
| 추가 조치가 불필요합니다.      | 따로 하실 일은 없어요.  |
| 일정이 변경되었습니다.         | 예약 시간이 바뀌었어요. |

## Status labels

| **Korean label**       | **Meaning**                           |
|------------------------|---------------------------------------|
| 납부 완료              | Payment confirmed                     |
| 자동 납부 예정         | Automatic payment scheduled           |
| 자동 납부: 켜짐        | Autopay enabled, not proof of payment |
| 확인 필요              | Needs attention                       |
| 사기 의심              | Possible scam                         |
| 아직 확인되지 않았어요 | Not yet verified                      |

## Specific copy for insurance explanation

자동 납부가 켜져 있으니 따로 하실 일은 없어요.

12월 15일 이후에 납부가 되었는지 알려드릴게요.

Use the first sentence only if the known payment arrangement means no
action is required. Use the second only when follow-up monitoring is
configured. Otherwise say payment status is not yet confirmed. Use
numbered circles or bullets for outstanding steps, not checkmarks. Avoid
encouraging manual payment when autopay is scheduled.

## Source disclosure

Example: 출처: USAA 이메일, 11월 28일. For a photographed bill, label
the actual source as a photo rather than an email. Original text is
collapsed under 원문 보기 (영문). Never make suspicious links tappable.

# 08 / Acceptance criteria and testing

## Implementation checklist

• Body ≥28 logical pt on mother-facing screens; touch targets ≥60 × 60
pt.

• Text scales to 200% without clipping or loss of functionality; no
normal horizontal scrolling.

• Normal text contrast ≥4.5:1, target 7:1; no color-only meaning.

• Every interactive control has a visible Korean label; VoiceOver can
navigate essential functions.

• Every explanation has listen aloud; every screen has a clear back or
home action.

• At most four main actions; original English collapsed by default.

• Korean loading, offline and error states; accessible alternatives to
time-limited interactions.

• Financial amounts and verification states never misleading; no
unsupported promises.

## Proposed usability tests

| **Task**                             | **Target**                     |
|--------------------------------------|--------------------------------|
| Find next appointment                | ≤15 seconds                    |
| Understand whether payment is needed | ≤15 seconds                    |
| Listen to explanation                | ≤2 taps from result            |
| Understand scam warning              | ≤10 seconds                    |
| Photograph and submit letter         | ≤3 taps, excluding permissions |
| Return home                          | Without assistance             |
| Request family help                  | ≤2 taps from home              |

## Engineering handoff

Create reusable theme tokens and shared components rather than
screen-specific styling. Validate on the actual iPhone 12 at default and
enlarged text sizes. Keep Korean strings separate from layout; test long
strings, dates, amounts and missing data. Observe the mother using a
prototype without coaching. Treat these targets as provisional until
usability testing.

Reference for native accessibility:
https://developer.apple.com/design/human-interface-guidelines/accessibility
