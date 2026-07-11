# Changelog

## 0.2.0

- Breaking (pre-release): collapse the v1/v2 manifest into a single flat `patterns.yaml` schema with no `schemaVersion` (ADR-0017). Only `name`, `version`, and `description` are required; discovery fields are optional, and an empty array equals an absent field (unclassified). Residual `schemaVersion` keys still parse via passthrough.
- Accept the directory's `{ data: ... }` response envelope on publish (with fallback to the bare object).

## 0.1.0

- First public `@mimrai/patterns` CLI release for Node.js 20 and newer.
- Schema-v2 discovery metadata, catalog filtering, inspection, boundaries, and sibling isolations.
- Transactional pattern installation and hardened filesystem, Git, and network boundaries.
- Git-native pattern distribution with npm-based CLI distribution.
