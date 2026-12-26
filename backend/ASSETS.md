# Register reviewed GLB models

Complete the source, licence, component, scale and orientation review in
[plan section 10.4](../FULL_IMPLEMENTATION_PLAN.md) first. Validate the processed
GLB with the Khronos glTF Validator and record the result. The importer trusts
the reviewer's approval and original-file digest. It does not retrieve source
URLs or verify redistribution rights.

Set `KOOWAYY_MODELS_DIRECTORY` on the **migrate** process to a directory
containing only reviewed assets. Mount the directory read-only. Leaving the
setting unset or empty skips import. The HTTP service needs no filesystem
access to these files.

Compose copies pairs from `assets/approved/` into `/app/models` at build time.
After changing a pair, run `docker compose up --build --wait` at the repository root.

Place each pair side by side, for example `impeller-v1.model.json` and
`impeller-v1.glb`. Use lowercase ASCII letters, digits and hyphens for the
shared stem. The importer scans only the top level and rejects symbolic links.
It derives the storage key from the GLB filename and measures the file size.
The original filename is metadata only.

## Manifest

Replace the illustrative values and SHA-256 placeholders below with the
reviewed metadata. Use lowercase 64-digit hexadecimal digests from
`sha256sum` on the original download and the final export respectively.
The manifest limit is 64 KiB.

```json
{
  "id": "fc40d91c-9c31-45c5-9296-c134ab94b903",
  "approvalStatus": "APPROVED",
  "originalFilename": "impeller.glb",
  "sourceUrl": "https://example.org/impeller",
  "author": "Example artist",
  "licenceId": "CC0-1.0",
  "licenceUrl": "https://creativecommons.org/publicdomain/zero/1.0/",
  "acquiredOn": "2026-01-01",
  "originalSha256": "<original SHA-256>",
  "processedSha256": "<processed SHA-256>",
  "triangleCount": 1500,
  "lengthMm": 200,
  "widthMm": 200,
  "heightMm": 50,
  "normalization": {"units": "m", "upAxis": "Y"},
  "processingHistory": ["Centered the shaft origin.", "Validated the final export."]
}
```

Record positive dimensions in millimetres. Export a GLB 2.0 file up to
64 MiB with one JSON chunk, one embedded binary buffer and no URI fields.
Use triangle primitives with float VEC3 positions and optional unsigned
indices. Count triangles once per mesh primitive, independent of how many
nodes reference each mesh. The importer checks the processed digest, GLB
envelope, embedded buffer ranges, position and index accessor ranges and
triangle count. Full glTF validation remains part of asset preparation.

## Repeated imports and revocation

The initializer registers the directory in one database transaction. An
invalid pair rolls back the import. Reinstalling an identical approved pair
is safe. Publish changed content or provenance with a new UUID and filename.
The database keeps the bytes and provenance immutable.

To withdraw a model, first remove catalogue references through the preparation
workflow, then revoke approval in `model_asset` and remove the pair from the
import directory. Retaining a revoked pair causes the next import to fail.
Only approved models are available at `GET /api/v1/models/{assetId}` after
sign-in.
