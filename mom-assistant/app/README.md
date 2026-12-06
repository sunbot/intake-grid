# Life assistant app (Warm Clarity)

Korean-first assistant UI for an older adult on iPhone 12. Built to the [Warm Clarity Design Specification](../docs/design-spec.md). Implementation decisions and flagged deviations are in [design-decisions.md](../docs/design-decisions.md).

## Structure

| Path | What |
|---|---|
| `src/design/tokens.ts` | All design tokens: palette, semantic states, interaction states, type scales (mother and family), spacing, layout, speech |
| `src/design/text-scale.tsx` | 100–200% text scaling, preview override, stacked rows at large sizes |
| `src/design/contrast.ts` | WCAG contrast helper (used by tests) |
| `src/copy/ko.ts` | All Korean strings (해요체), separate from layout |
| `src/domain/` | Types that encode the spec's data-integrity rules, copy selection, read-aloud scripts, sample data |
| `src/components/` | Shared components: `AppText`, `Button` (primary/secondary/protective/navigation), `Card`, `StatusBadge`, `ConclusionBanner`, `SectionCard`, `StepList`/`BulletList`, `AmountSummary`, `SourceLine`, `OriginalText`, `SenderCheck`, `ListenControls`, `HomeAction`, `StateView`, `ScreenLayout`, plus composed `InsuranceExplanation` (screen 2) and `ScamWarningView` (screen 3) |
| `src/app/` | Routes: `/` Home (screen 1), `/explain/insurance`, `/explain/scam` (sample data), `/not-ready`, `/dev` gallery |
| `assets/fonts/` | Pretendard (SIL OFL 1.1; see `Pretendard-LICENSE.txt`) |

## Commands

```bash
npm install
npx expo start            # dev server (use a development build on device)
npx tsc --noEmit && npx expo lint && npx jest
```
