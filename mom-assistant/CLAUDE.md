# Life assistant (Korean-first) — instructions for Claude

## Design standard (mandatory)

`docs/design-spec.md` (Warm Clarity Design Specification v1.0; the original `.docx` is alongside it and wins if they differ) is the **authoritative** UI/UX standard. Every screen, component and UI change must follow it.

- **Written spec over mockups.** Where a visual mockup conflicts with the written requirements, follow the written requirements.
- **Flag deviations before implementing them.** Add them to `docs/design-decisions.md` § C and get the owner's approval first. Record new interpretations in § B.
- **Use the shared system; don't restyle locally.** Colors, type, spacing and sizes come from `app/src/design/tokens.ts`. Screens compose components from `app/src/components/`. No hex values, font sizes or one-off styles in screens. If a token or component is missing, add it to the shared layer.
- **Text:**
  - Korean strings live in `app/src/copy/ko.ts`, written in 해요체, separate from layout.
  - Use `AppText` for all text. It never shrinks text to fit, and it supports 200%.
- **Data integrity is encoded in types** (`app/src/domain/`):
  - unknown amounts stay `null` and are shown as unknown;
  - autopay is never "paid";
  - "진짜 … 이에요" needs `independently_verified`;
  - "알려드릴게요" needs `paymentMonitoringConfigured`.

  Don't work around these rules.
- **Priorities:** readability, accessibility and low cognitive load for an older Korean-speaking adult come before visual novelty.

## App (`app/`)

Expo SDK 58 / React Native. Follow `app/AGENTS.md` for Expo conventions: `npx expo install`, Expo Router in `src/app/`, and check versioned docs before using Expo APIs.

Before declaring UI work done, run these in `app/`:

```bash
npx tsc --noEmit
npx expo lint
npx jest          # includes spec checks: contrast, type scale, copy rules, explanation order
```

For visual review, `npx expo start --web` and open `/dev` (design gallery). Append `?textScale=2` to any route to preview 200% text (dev builds only, or with `EXPO_PUBLIC_PREVIEW=1`).
