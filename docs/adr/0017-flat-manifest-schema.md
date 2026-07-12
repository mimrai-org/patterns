# Collapse the versioned manifest into one flat schema

`patterns.yaml` is a single flat schema with no `schemaVersion`. Only `name`, `version`, and
`description` are required; `title`, the discovery facets (`category`, `targets`, `languages`,
`frameworks`, `runtimes`, `tags`, `aliases`, `related`), the rich index, `boundaries`, `isolations`,
and `scope` are optional flat fields. An empty array and an absent field mean the same thing:
unclassified on that axis.

This partially supersedes ADR-0014. What stands: `name` as the immutable machine identity, `title`
as the human label, and the typed facets as flat fields. What is abandoned: the `schemaVersion`
discriminator and the v2 rule that required every discovery array so `[]` (agnostic) could be told
apart from a missing field (unknown). The package is unpublished, so the versioning machinery was
pure cost: two schemas to maintain, a preprocess step, and a distinction no consumer acted on.
Authoring honesty moves to the tooling instead — `patterns init` still prompts for every
classification axis — rather than living in the schema as a validation gate.

Manifests that still carry a residual `schemaVersion: 1|2` keep parsing: the schema passes unknown
fields through unvalidated, so the key survives round-trips and never fails a parse. The
patterns.directory index reflects this same flat contract.

## Status

accepted
