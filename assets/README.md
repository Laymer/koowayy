# Model assets

`approved/` holds the reviewed GLB models with one record each (`<name>.model.json`). The backend
registers and serves them. `tools/` holds the scripts that create and check them.

```bash
cd assets/tools
npm ci
npm run build   # creates the impeller again
npm test        # checks every approved model against its record
```

## Models

| Model | Origin | Size | Triangles |
|---|---|---|---|
| `closed-impeller-200` | Original work of this project, modelled by `tools/build-impeller.mjs` | Ø 200 × 42 mm | 4,196 |

The pump housing is generated geometry (`pump-casing`), so no housing model is needed.

## Other graphics

- **All other parts** are generated from catalogue parameters by this project's own
  [33 generators](../frontend/docs/geometry-generators.md).
- **Reflections** are calculated in the browser from the `RoomEnvironment` of Three.js (MIT licence).
- **Fonts** are those of the user's system. There are no textures or images from other sources.
- **The pictures and the video** of the user guide show this application.

## Reviewed candidates

The [closed impeller](https://www.innerscene.com/tools/library/3d-parts/closed-pump-impeller-200-mm-6-backward-curved-vanes-23be0149)
and [pump skid](https://www.innerscene.com/tools/library/3d-parts/centrifugal-pump-skid-with-baseplate-and-motor-2dcc3ad2)
from plan section 10.3 were reviewed on 26 December 2026. The part page and the
[library terms](https://www.innerscene.com/tools/library/terms) state CC0 1.0. The server answered
the scripted download with a placeholder that says "Bulk downloads are not allowed", so nothing from
the library is used here. Plan section 10.4 still asks for a free model with a verified licence.
To close this gap, a person can download a part in the browser and add it with its record.

## Licences

The project has no source-code licence yet (plan section 2.3), and this also applies to its own
models. Records of such models use `LicenseRef-koowayy-original`: no public licence has been granted.

## Adding a model

1. Verify the source, author and licence, and keep the original file's SHA-256.
2. Use metres, Y up, triangles, one embedded buffer and no external files. Remove hardware that is a
   separate catalogue part.
3. Put the GLB and its record in `approved/` and run `npm test`.

The database keeps a registered model and its record unchanged. For any later change, including an
edit of `build-impeller.mjs`, use a new name and a new ID and keep the old files.
