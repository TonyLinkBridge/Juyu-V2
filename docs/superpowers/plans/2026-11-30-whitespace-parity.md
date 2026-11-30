# Whitespace Parity Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans to implement this plan inline, then one whole-branch review.

**Goal:** Preserve authored spaces and line counts in previews and published content without changing saved data.

**Architecture:** Keep native BlockNote editing. Normalize only the display boundary: preserve inline whitespace and terminal line boxes in React rendering, full HTML export and server fallback.

**Tech Stack:** Existing React/TypeScript, BlockNote 0.54.2, Fumadocs 16.15.13, Next.js 16.4.6 and Playwright.

**Spec:** docs/superpowers/specs/2026-11-30-whitespace-parity-design.md

## Global Constraints
- No real draft, content, role, publication, history or URL changes.
- No new dependencies; preserve unrelated AGENTS.md and account-clerk.ts changes in main.
- Use Node 24.19.0 and empty production credentials for isolated verification.

## Review Focus
- Newlines split across styled spans and links must create exactly the authored number of lines.
- A newline before later text must not add a phantom blank line.
- Empty blocks and checkbox/list/toggle labels must keep their existing semantics.
- Rich nested exports must match native reading without changing JSON or dropping links.
- Initial server HTML must preserve whitespace before client hydration.

## Task 1: Shared display whitespace
- [x] Add real-component fixture tests for terminal lines, middle lines, repeated spaces and content preservation; observe intended failures.
- [x] Add the minimum common display helper and apply it at block boundaries, keeping nested inline rendering separate.
- [x] Verify preview, lists/checks/toggles and published table cells; keep code blocks untouched.

## Task 2: Export and fallback parity
- [x] Add tests for rich Tabs/Steps/Columns/Accordion and initial HTML; observe failures.
- [x] Preserve terminal line boxes in detached full-HTML exports and preserve whitespace in server rendering.
- [x] Verify standalone blanks, nested content, fold operation and unchanged original links.

## Task 3: Acceptance and release
- [x] Run focused desktop/mobile/light/dark fixtures and browser checks.
- [x] Run verify:build, critical UI, reader navigation and isolated database contracts.
- [x] Obtain whole-branch review; fix material findings with red/green tests.
- [ ] Commit only scoped files, fast-forward main, push and confirm fresh GitHub Verify and deployment.

## Ledger
- Base main 772c10c; native managed worktree juyu-whitespace-parity. Main dirty files remain unchanged.
- Prior diagnostic snapshot reproduced preview terminal-line loss, list whitespace collapse, published table whitespace collapse and rich-export terminal-line loss. Standalone blank paragraphs were retained.

- Fresh remote main advanced to 985958c with prior authentication/migration/Slack changes; fast-forwarded the isolated worktree before final acceptance. Main working files still retain their exact initial hashes.
- RED reproduced missing terminal line boxes, link space collapse, legacy body line loss, cross-style CRLF table duplication and advanced table line collapse. Regression metrics use exact marker boundaries and content height, excluding container padding/borders.
- Final display handling also covers old plain-text bodies, custom link/annotation labels, advanced grid/cards and CR/LF across styled runs. Stored blocks and default print output stay unchanged.
- Whole-branch independent review and follow-up Chromium measurements confirmed material findings fixed. Final focused matrix: 30/30 passed on desktop/mobile, light/dark; 501 isolated database checks passed before remote integration and are scheduled again on the final tree.
- Restored locked dependencies only in this worktree. Required bundled PostgreSQL symlinks were hydrated using its existing reviewed postinstall. Lockfile unchanged; audit unchanged at four previously accepted low formula/diagram advisories, no moderate/high/critical advisories.
- Acceptance tests run sequentially after rebuilding: overlapping a build with fixture setup temporarily removed generated CSS. No application fix or weaker assertion was used for that environment failure.

- Final optimized build passed on remote base 985958c: typecheck, lint (one existing warning), 634/634 unit tests, style/browser/font trace checks. Direct Chrome fixture acceptance confirmed preview/public/server whitespace, four-line legacy text, original href, fold open/close and tab switching; only test UI was touched.

- Final acceptance: 634 unit tests, 30 dedicated whitespace UI cases, 28 navigation cases and 501 isolated database tests passed. Complete critical suite verified 673 cases initially; its two Reference setup failures/12 unrun cases were caused by a missing fixture module list entry. Added only that existing display module, then all 14 Reference cases passed. Total verified critical cases: 687, with one pre-existing mobile skip. The forthcoming clean GitHub Verify run remains the final release gate.
- No production content/draft/history/permission writes were made. Main AGENTS.md and account-clerk.ts hashes still match the initial snapshots.
