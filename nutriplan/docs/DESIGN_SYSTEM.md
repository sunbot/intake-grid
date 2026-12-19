# Hearth design system

Current conventions for Intake Grid's dark-first Android and web experience. Code is the source for token values and component APIs; screenshots/mockups are acceptance references when the owner provides them. Do not change branding, palette or global component behavior without approval.

## Implementation
- Read colors, typography, spacing and motion from `mobile/src/theme/tokens.ts` through `useTheme()`; do not hardcode a second palette. The current UI uses warm charcoal surfaces, sage-teal primary actions and restrained apricot accents. Macro colors are labelled, not used alone.
- Use `mobile/src/components/ds` for redesigned screens. Existing legacy screens may use `src/lib/theme.ts` and `src/components/ui.tsx`; migrate only within scope.
- Import icons from `src/components/ds/icons.ts`. Use the shared Lucide conventions in [app rules](../CLAUDE.md); no emoji as functional icons.
- Prefer AppText, AppCard, SectionHeader, PrimaryButton, SecondaryButton, TextButton, IconButton, SearchField, FilterChip, Badge, ListGroup, ListRow and SegmentedControl. For diary/recipe/nutrient rows reuse FoodRow, RecipeCard, MacroProgress and NutrientProgress. Use BottomSheet, ConfirmationSheet and the shared snackbar for overlays and feedback.

## Interaction and accessibility
- Prioritize frequent tasks, clear primary actions and minimal taps. Labels must fit at narrow phone widths and larger system fonts. Give touch targets at least 48 dp and identify icons with accessible names.
- Never rely on color alone. Check contrast on intended surfaces and give focus and selected/disabled states distinct treatment. Use readable text, predictable navigation and reduced-motion behavior.
- Keep loading, empty, error, offline and recovery states distinct. Preserve typed input, draft state and scroll position where appropriate. Avoid layout jumps and remounts. Use confirmation/Undo for destructive actions as appropriate.
- Use the existing quantity picker and display real source measures; never make up numbers or conceal unknown nutrients. Ask must distinguish drafts, pending interpretation and logged food. Explicitly confirm any change to saved records.
- Web is a supported environment, not a mock of Android. Do not rely on `Alert.alert` for essential web actions. Verify keyboard, safe areas, native sheets, scrolling, screen readers and camera/microphone behavior on Android when applicable.

## Acceptance
Compare the real screen to the approved mockup and adjacent screens, using synthetic data. Capture before/after images when useful. Exercise normal taps, narrow widths, long labels, large text, empty/loading/error states, Undo, focus and reduced motion as relevant. Run existing unit and browser tests. Record native checks separately; browser evidence is not device verification. Never mark a mockup or a still screenshot as proof of interaction performance.
