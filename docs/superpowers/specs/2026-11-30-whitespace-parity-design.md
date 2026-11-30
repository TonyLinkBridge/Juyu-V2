# Authored whitespace parity

User-approved scope: fix the four diagnosed display classes without changing stored content, fold behavior, permissions, links or real drafts. Preserve literal spaces, leading/middle/final line breaks, and standalone blank paragraphs across editing, draft previews and published reading, including rich nested content.

Approaches: changing article data would violate preservation; globally enlarging margins would not represent authored line counts. Use display-only inline whitespace rules and an end-of-block line placeholder, applying equivalent handling to exported BlockNote HTML and initial server content. Keep native authoring behavior intact.

Constraints: no new dependencies, APIs, migrations or production-data writes. Do not change code-block whitespace or table values. Retain safe React escaping and existing URL validation. Reuse isolated fixtures for all four content kinds; check fold open/close and original links. The user directly authorized execution, browser acceptance and main push with passing Verify.
