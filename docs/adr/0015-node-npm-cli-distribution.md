# Publish the CLI through npm and run it on Node

The unscoped `patterns` package belongs to an unrelated project, so the CLI is published as `@mimrai/patterns` while retaining the `patterns` binary. Pattern **bundles** remain Git-native; npm distributes only the CLI. This amends ADR-0008: `bun link` remains a contributor convenience, not the user installation path.

Runtime code targets Node.js 20 and newer. Bun remains the development package manager and test runner. The release bundles TypeScript to ESM while leaving dependencies external so tree-sitter WASM assets resolve from the installed package.

## Status

accepted
