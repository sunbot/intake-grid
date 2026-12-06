# Design decisions and flagged deviations

The **Warm Clarity Design Specification v1.0** ([`design-spec.md`](design-spec.md), original `.docx` alongside) is the authoritative UI/UX standard. Where a mockup conflicts with the written spec, the written spec wins. This file records:

- **Resolved conflicts:** places where the written spec was followed over the mockups. No approval needed.
- **Interpretations:** where the spec is silent and a choice was needed. Please confirm.
- **Proposed deviations:** none are implemented. Each waits for owner approval.

Status legend: ✅ follows spec · 🔎 interpretation, please confirm · ⏸ proposed, not implemented

---

## A. Conflicts resolved in favor of the written spec

| # | Mockup shows | Written spec says | Implemented |
|---|---|---|---|
| C1 | Original English expanded, near the top | Collapsed by default; source/original is item 5 of the explanation order | ✅ `OriginalText` is collapsed and placed after the explanation sections |
| C2 | "진짜 USAA 이메일이에요" | Only with independent verification; AI interpretation alone isn't enough | ✅ `SenderCheck` shows it only for `independently_verified`. Sample data is `ai_assessment_only`, so it shows "보낸 곳이 진짜인지 아직 확인되지 않았어요" |
| C3 | "12월 15일 이후에 납부가 되었는지 알려드릴게요." | Only when follow-up monitoring is configured | ✅ `capabilities.paymentMonitoringConfigured` (false today) controls it; otherwise "납부가 되었는지는 아직 확인되지 않았어요." |
| C4 | Screen 2 order: sender, amount, original, what, why, to-do | Order: conclusion → amount/date → what to do → what/why → source + original → actions | ✅ Written order. The source line sits under the conclusion |
| C5 | Screen 3 order: reasons (왜 의심되나요?) before "하지 마세요" | Protective instructions before supporting reasons | ✅ 하지 마세요 → 어떻게 할까요? → 왜 의심되나요? |

## B. Interpretations (spec is silent; please confirm)

| # | Topic | Choice made | Why |
|---|---|---|---|
| D1 | **Platform** | Expo / React Native (SDK 58, same as `nutriplan/mobile`), with react-native-web for previews and later the family dashboard | Native Korean TTS, VoiceOver and Dynamic Type on her iPhone. The same components and tokens run on web for you. Tokens are plain TypeScript and portable to SwiftUI if needed |
| D2 | Listen button on the scam screen | Outlined **green** secondary (spec: secondary = outlined green). Protective red is the dominant action | The mockup shows a red outline. The spec only defines secondary as outlined green. A red outline would weaken "red = the one thing to do". Say if you prefer red |
| D3 | Conclusion copy | "USAA 자동차 보험 청구서예요. 지금 따로 하실 일은 없어요." | Spec item 1 asks for "what is this; does it require attention?". The mockup has no explicit conclusion sentence |
| D4 | Conclusion tone for autopay | Info (blue), not Completed (green) | Autopay enabled is not payment completed (section 06) |
| D5 | Unverified labels | Chip: "확인되지 않음" (section 02 table). Sentence: "아직 확인되지 않았어요" (section 07). Sender line: "보낸 곳이 진짜인지 아직 확인되지 않았어요" | The spec uses two forms; both are kept, by context |
| D6 | Failed payment color | **Attention** (amber) with the label "납부 실패", not danger red | Section 02 defines Danger as "사기 의심". Reserving red for scams keeps it unambiguous. A failed payment still escalates to family (see the spec's screen 9) |
| D7 | Unbuilt features (이게 뭐예요? capture, 오늘 할 일, 다음 병원 예약, 가족에게 도움 요청, 더 물어보기, 가족에게 확인하기) | Route to an honest "이 기능은 아직 준비 중이에요" screen | "Never promise future monitoring that is not implemented". The same applies to claiming family was contacted |
| D8 | Interaction colors (pressed, disabled, focus) | Pressed: brand `#0E4430`, danger `#821B1B`, secondary `#E6F0E5`, nav `#EEE8DD`. Disabled: `#555B55` on `#E9E4DA` (no opacity fade). Focus: brand | Not in the spec. All meet ≥4.5:1 text contrast (enforced in `__tests__/tokens-test.ts`) |
| D9 | Family type scale | 24/18/16/14 (title/heading/body/small) | Spec gives only "14–16 pt body" |
| D10 | Text scaling | Font size **and** line height scaled explicitly, clamped to 100–200%. Icons scale up to 150%. Icon rows stack vertically at ≥150% | Prevents clipped Korean glyphs at large sizes. Rows beside icons waste width at 56 pt body |
| D11 | Korean line breaking | iOS `lineBreakStrategyIOS="hangul-word"`; web `word-break: keep-all` | Avoids splitting words (설명해드\|릴게요). **Android has no RN equivalent**, so Android text may break mid-word (her phone is iOS) |
| D12 | Speech rate | `0.85` (expo-speech; 1.0 = normal) | "Slightly slower default speech". Tune with her |
| D13 | Pause on Android | Shows "그만 듣기" (stop) instead of pause | expo-speech pause/resume are iOS/web only |
| D14 | Read-aloud amounts | "$142.18" is read as "142달러 18센트", with particles adjusted (이에요→예요) | Natural Korean speech |
| D15 | Card radius / home action height / primary height | 18 / 96 / 72 pt | Picked within the spec ranges (16–20, 88–104, 72–80) |

## C. Proposed deviations (not implemented; need approval)

None so far. Any future change that departs from the written spec gets listed here **before** it is implemented.

## Known gaps to validate

- On-device validation on the actual iPhone 12 at default and enlarged text sizes (spec section 08) is still to do. Checks so far used web renders at 390 × 844 and a 200% preview (`?textScale=2`).
- VoiceOver walkthrough on device.
- iOS silent mode mutes expo-speech on physical devices (expo-speech docs). We may need `useApplicationAudioSession` or a visible hint.
- Usability tests in section 08 with your mother, uncoached.
