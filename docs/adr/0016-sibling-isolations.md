# Declare sibling isolation with one captured identity

`from → to` boundaries cannot express “apps must not import other apps” without also rejecting imports inside one app. Manifests therefore gain `isolations: [{ within, why }]`.

`within` contains exactly one segment-level `*` that captures the sibling identity; `**` may match remaining path segments. An edge violates the rule when both paths match and their captured identities differ. Same-sibling imports are allowed. The field defaults to an empty array so existing schema-v1 and schema-v2 manifests remain valid.

## Status

accepted
