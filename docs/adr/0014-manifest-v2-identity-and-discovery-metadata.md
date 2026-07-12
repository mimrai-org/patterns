# Manifest v2 separates immutable identity from discovery metadata

Amended by [ADR-0017](0017-flat-manifest-schema.md): `schemaVersion` and the required-arrays rule are dropped; identity/title and the typed facets stand.

`patterns.yaml` schema v2 keeps `name` as the immutable machine identity and adds `title` as the human
label. It also requires explicit `category`, `targets`, `languages`, `frameworks`, `runtimes`, `tags`,
`aliases`, and `related` arrays. `stack` remains as a backwards-compatible mixed technology bag. A
missing `schemaVersion` parses as legacy v1; both versions preserve unknown additive fields.

We chose additive metadata instead of renaming seed slugs because `name` addresses durable bundle
concerns: the claimed registry namespace, relationship lookup, update selector, and
`.patterns/<name>/`. The separate `ref` addresses the Git location and index row. Treating a copy edit
as a name change would strand existing installs; `update` therefore refuses a resolved manifest whose
name differs from the installed name. Explicit compatibility arrays also distinguish “agnostic” (`[]` in v2) from
“not classified” (missing in v1), which a single free-form `stack` array cannot express.

Discovery ranking remains owned by patterns.directory under ADR-0001. The CLI accepts enriched result
fields and preserves the order returned by the server; it does not re-rank by install count. Publishing
continues to send only the git ref, so the server derives all searchable metadata from the canonical
manifest rather than trusting a second client-supplied copy.

## Status

accepted
