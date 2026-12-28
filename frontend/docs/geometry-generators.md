# Geometry generators

Each generator creates one physical component from the parameters of its catalogue definition. The
frontend implements this list, and the backend validates definitions against it.

## Conventions

- Parameters are millimetres with the suffix `Mm`, degrees with `Degrees`, or whole numbers with
  `Count`. All of them are required and positive unless stated otherwise. Unknown parameters are
  errors. Impossible combinations, such as a hole larger than its part, are errors too.
- Axes are right-handed with Y up. Output is in metres.
- The axis of rotationally symmetric parts is local Y. Exceptions are stated below.
- The definition's `dimensionsMm` is the local bounding box: `length` = X, `height` = Y, `width` = Z.
- Hexagons have corners on the X axis and flats facing ±Z.
- **Bolt patterns:** hole 0 lies on +X, or on the first axis stated. Hole _i_ is hole 0 rotated by
  _i_ × 360° / count about +Y.
- A generator never includes separately catalogued parts such as bolts, nuts, washers or gaskets.
- Attachment directions point out of the component.
- Higher detail levels may add detail but never change the bounding box.
- A result that changes the shape for existing parameters needs a new version.

## Joint

| Generator              | Parameters                                                                                                        | Origin and extent                                                         | Attachments            |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ---------------------- |
| `flange` 1             | `outerDiameterMm`, `boreDiameterMm`, `thicknessMm`, `boltCircleDiameterMm`, `boltHoleCount`, `boltHoleDiameterMm` | Centre of the sealing face, which points to +Y. Y from −thickness to 0    | `face` +Y, `pipe` −Y   |
| `gasket` 1, `washer` 1 | `innerDiameterMm`, `outerDiameterMm`, `thicknessMm`                                                               | Centre of the lower face. Y from 0 to thickness                           | `bottom`, `top`        |
| `hex-bolt` 1           | `threadDiameterMm`, `lengthMm`, `threadLengthMm`, `pitchMm`, `headAcrossFlatsMm`, `headHeightMm`                  | Centre of the bearing face. Head Y from 0 to headHeight, shank to −length | `bearing` −Y, `tip` −Y |
| `hex-nut` 1            | `threadDiameterMm`, `heightMm`, `acrossFlatsMm`, `pitchMm`                                                        | Centre of the lower bearing face. Y from 0 to height                      | `bearing` −Y, `top` +Y |

## Pipework

Pipe walls are open tubes: the bore is visible from both ends.

| Generator         | Parameters                                                                                                               | Origin and extent                                                                                                                                                                                                                  | Attachments                                                                    |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `straight-pipe` 1 | `outerDiameterMm`, `wallThicknessMm`, `lengthMm`                                                                         | Centre of the start. Y from 0 to length                                                                                                                                                                                            | `start` −Y, `end` +Y                                                           |
| `pipe-elbow` 1    | `outerDiameterMm`, `wallThicknessMm`, `bendRadiusMm`, `angleDegrees` (at most 180)                                       | Centre of the start face at Y = 0. Leaves along +Y and bends towards +X around (bendRadius, 0, 0)                                                                                                                                  | `start` −Y; `end` at (R(1 − cos A), R sin A, 0), pointing to (sin A, cos A, 0) |
| `pipe-tee` 1      | `mainOuterDiameterMm`, `branchOuterDiameterMm`, `wallThicknessMm`, `lengthMm`, `branchLengthMm`                          | Intersection of the axes. Main pipe Y from −length/2 to length/2. The branch ends at X = branchLength                                                                                                                              | `start` −Y, `end` +Y, `branch` +X                                              |
| `pipe-reducer` 1  | `inletOuterDiameterMm`, `outletOuterDiameterMm`, `wallThicknessMm`, `lengthMm`                                           | Concentric. Centre of the inlet. Y from 0 to length                                                                                                                                                                                | `inlet` −Y, `outlet` +Y                                                        |
| `flange` 2        | Those of `flange` 1, plus `raisedFaceDiameterMm`, `raisedFaceHeightMm`, `neckDiameterMm`, `hubDiameterMm`, `hubLengthMm` | Weld-neck flange. Raised face at Y = 0, bolting face at −raisedFaceHeight, back of the plate at −thickness. The hub tapers from hubDiameter to neckDiameter at −(thickness + hubLength)                                            | `face` +Y, `pipe` −Y                                                           |
| `blind-flange` 1  | Those of `flange` 1 without `boreDiameterMm`                                                                             | As `flange` 1                                                                                                                                                                                                                      | `face` +Y                                                                      |
| `pipe-support` 1  | `pipeDiameterMm`, `axisHeightMm`, `widthMm`, `lengthMm`, `plateThicknessMm`                                              | Saddle on a base plate, for a pipe running along X at Y = axisHeight. Centre of the base at Y = 0. Base plate length along X and width along Z, a web, and a cradle under the lower third of the pipe                              | `base` −Y, `saddle` +Y at (0, axisHeight − pipeDiameter/2, 0)                  |
| `pipe-clamp` 1    | `innerDiameterMm`, `widthMm`, `thicknessMm`, `earLengthMm`, `boltHoleDiameterMm`                                         | One half of a two-part clamp around a pipe along Y. Centre of the pipe. Y from −width/2 to width/2, body on the +Z side, ears along ±X with their contact face at Z = 0 and one through hole each along Z at the middle of the ear | `contact` −Z                                                                   |

## Structure and fasteners

| Generator           | Parameters                                                                                                                            | Origin and extent                                                                                                                                                                                                                                  | Attachments                              |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| `steel-beam` 1      | `section` (`"I"`, `"U"`, `"L"` or `"BOX"`), `heightMm`, `widthMm`, `webThicknessMm`, `flangeThicknessMm`, `lengthMm`                  | Runs along X from 0 to length. Section centred on Y = 0 and Z = 0, height along Y and width along Z. `U` opens to +Z. `L` has its corner at −Y, −Z                                                                                                 | `start` −X, `end` +X                     |
| `steel-column` 1    | `depthMm`, `widthMm`, `webThicknessMm`, `flangeThicknessMm`, `heightMm`                                                               | I-section standing on Y = 0. Depth along X, flange width along Z                                                                                                                                                                                   | `base` −Y, `top` +Y                      |
| `baseplate` 1       | `lengthMm`, `widthMm`, `thicknessMm`, `holeSpacingXMm`, `holeSpacingZMm`, `holeDiameterMm`                                            | Four holes centred on the plate. Y from 0 to thickness                                                                                                                                                                                             | `bottom` −Y, `top` +Y                    |
| `support-bracket` 1 | `depthMm`, `widthMm`, `heightMm`, `thicknessMm`, `holeDiameterMm`                                                                     | Wall bracket. Back plate against the plane X = 0, X from 0 to thickness, Y from −height to 0. Shelf X from 0 to depth with its upper face at Y = 0. One central gusset. Two holes through the back plate on the line Y = −height/2 at Z = ±width/4 | `wall` −X, `shelf` +Y at (depth/2, 0, 0) |
| `concrete-slab` 1   | `lengthMm`, `widthMm`, `thicknessMm`                                                                                                  | Centre of the underside. Y from 0 to thickness                                                                                                                                                                                                     | `bottom` −Y, `top` +Y                    |
| `shell-course` 1    | `bottomDiameterMm`, `topDiameterMm`, `heightMm`, `wallThicknessMm`, `sweepDegrees`                                                    | Centre of the lower rim. Y from 0 to height. 180° occupies Z ≤ 0. 360° forms a full ring                                                                                                                                                           | `bottom` −Y, `top` +Y                    |
| `railing-segment` 1 | `outerDiameterMm`, `lengthMm`                                                                                                         | Solid round bar along X from 0 to length                                                                                                                                                                                                           | `start` −X, `end` +X                     |
| `stair-tread` 1     | `widthMm`, `depthMm`, `thicknessMm`, `barWidthMm`, `barCount`                                                                         | Grating. Walking surface at Y = 0, Y from −thickness to 0. X from 0 (front edge) to depth, Z centred. `barCount` equal bars along Z including front and rear edge, joined by a side plate at each end, all `barWidthMm` wide                       | `front` −X                               |
| `socket-screw` 1    | `threadDiameterMm`, `lengthMm`, `threadLengthMm`, `pitchMm`, `headDiameterMm`, `headHeightMm`, `socketAcrossFlatsMm`, `socketDepthMm` | As `hex-bolt`, with a round head and a hexagonal recess from the top                                                                                                                                                                               | `bearing` −Y, `tip` −Y                   |
| `threaded-rod` 1    | `threadDiameterMm`, `lengthMm`, `pitchMm`                                                                                             | Y from 0 to length                                                                                                                                                                                                                                 | `start` −Y, `end` +Y                     |

## Equipment

Connecting flanges that are cast onto equipment are part of it. Their bolting is not.

| Generator                 | Parameters                                                                                                                                                                                                                                                                                                                                                                                                | Origin and extent                                                                                                                                                                                                                                           | Attachments                              |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| `ball-valve-body` 1       | `boreDiameterMm`, `lengthMm`, `bodyDiameterMm`, `flangeDiameterMm`, `flangeThicknessMm`, `boltCircleDiameterMm`, `boltHoleCount`, `boltHoleDiameterMm`, `stemDiameterMm`, `stemHeightMm`                                                                                                                                                                                                                  | Flow along Y from 0 to length. Centre of the inlet face. The stem points to +X and ends at X = stemHeight                                                                                                                                                   | `inlet` −Y, `outlet` +Y, `stem` +X       |
| `pressure-relief-valve` 1 | `nominalDiameterMm`, `housingDiameterMm`, `heightMm`, `outletHeightMm`, `outletReachMm`, `flangeDiameterMm`, `flangeThicknessMm`, `flangeBoltCircleDiameterMm`, `flangeBoltCount`, `flangeBoltHoleDiameterMm`                                                                                                                                                                                             | Angle valve. Inlet flange face at Y = 0 pointing down, spring housing up to Y = height. The outlet flange faces +X at (outletReach, outletHeight, 0), with bolt hole 0 of the outlet towards +Y                                                             | `inlet` −Y, `outlet` +X                  |
| `handwheel` 1             | `outerDiameterMm`, `rimDiameterMm`, `hubDiameterMm`, `hubHeightMm`, `boreDiameterMm`, `spokeCount`                                                                                                                                                                                                                                                                                                        | Hub Y from 0 to hubHeight, rim centred on hubHeight/2. Spoke 0 along +X                                                                                                                                                                                     | `stem` −Y                                |
| `electric-motor` 1        | `frameDiameterMm`, `lengthMm`, `finCount`, `finHeightMm`, `shaftDiameterMm`, `shaftLengthMm`, `axisHeightMm`, `footLengthMm`, `footWidthMm`, `footThicknessMm`                                                                                                                                                                                                                                            | Stands on Y = 0. Shaft along X at Y = axisHeight. Drive face at X = 0, body X from 0 to length, shaft to X = −shaftLength. `frameDiameterMm` includes the fins. Two feet centred on X = length/2, `footLengthMm` along X, outer width `footWidthMm` along Z | `shaft` −X, `base` −Y                    |
| `round-cover` 1           | `outerDiameterMm`, `depthMm`, `wallThicknessMm`                                                                                                                                                                                                                                                                                                                                                           | Cup with an open rim at Y = 0 and a closed, rounded end at Y = depth                                                                                                                                                                                        | `rim` −Y                                 |
| `box-enclosure` 1         | `lengthMm`, `widthMm`, `heightMm`, `lidThicknessMm`                                                                                                                                                                                                                                                                                                                                                       | Closed box with a slightly overhanging lid. Centre of the underside, Y from 0 to height. The parameters include the overhang                                                                                                                                | `bottom` −Y                              |
| `pressure-vessel` 1       | `outerDiameterMm`, `lengthMm`, `headDepthMm`                                                                                                                                                                                                                                                                                                                                                              | Ellipsoidal heads. Y from 0 to length, including both heads                                                                                                                                                                                                 | `bottom` −Y, `top` +Y                    |
| `pressure-gauge` 1        | `dialDiameterMm`, `depthMm`, `rangeBar`, `stemDiameterMm`, `stemLengthMm`                                                                                                                                                                                                                                                                                                                                 | Lower end of the stem at Y = 0. The case sits on the stem and its dial faces +Z, with raised scale marks and a pointer at zero. Case depth centred on Z = 0                                                                                                 | `process` −Y                             |
| `exchanger-plate` 1       | `widthMm`, `heightMm`, `thicknessMm`, `portDiameterMm`, `portSpacingYMm`, `portSpacingZMm`                                                                                                                                                                                                                                                                                                                | Upright plate. X from 0 to thickness, Y from 0 to height, Z centred. Four ports centred on the plate                                                                                                                                                        | `front` −X, `back` +X                    |
| `exchanger-frame` 1       | Those of `exchanger-plate`, plus `rodHoleDiameterMm`, `rodHoleCount`                                                                                                                                                                                                                                                                                                                                      | As `exchanger-plate`, with `rodHoleCount` equally spaced through holes near each vertical edge                                                                                                                                                              | `front` −X, `back` +X                    |
| `pump-casing` 1           | `casingDiameterMm`, `casingWidthMm`, `axisHeightMm`, `suctionBoreDiameterMm`, `suctionReachMm`, `suctionFlangeDiameterMm`, `suctionBoltCircleDiameterMm`, `suctionBoltHoleCount`, `suctionBoltHoleDiameterMm`, `dischargeBoreDiameterMm`, `dischargeHeightMm`, `dischargeFlangeDiameterMm`, `dischargeBoltCircleDiameterMm`, `dischargeBoltHoleCount`, `dischargeBoltHoleDiameterMm`, `flangeThicknessMm` | Volute with its shaft along X at Y = axisHeight, casing X from −casingWidth/2 to casingWidth/2. Suction flange faces −X at X = −suctionReach, with hole 0 towards +Y. Discharge flange faces +Y at (0, dischargeHeight, 0), with hole 0 towards +X          | `suction` −X, `discharge` +Y, `shaft` +X |

## Data centre

| Generator          | Parameters                                                                                                                                                          | Origin and extent                                                                                                                                                                                                                                                     | Attachments                                                                               |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `rack-frame` 1     | `widthMm`, `depthMm`, `heightMm`, `postWidthMm`, `railSpacingMm`, `railWidthMm`, `railInsetMm`, `unitCount`                                                         | Open cabinet standing on Y = 0, centred in X and Z. Depth along X and width along Z, with the front towards −X. Four posts between a base and a roof that are all `postWidthMm` thick, and two pairs of square mounting rails `railInsetMm` behind the front and rear | `bottom` −Y, `top` +Y, `mount` −X at the lower edge of the lowest unit on the front rails |
| `server-chassis` 1 | `widthMm`, `bodyWidthMm`, `heightMm`, `depthMm`, `bezelDepthMm`, `earThicknessMm`, `slotSpacingMm`, `slotHeightMm`, `slotOffsetMm`, `bayColumnCount`, `bayRowCount` | Rack-mounted unit with its front towards −X. The rear of the ears lies in the plane X = 0, X from −bezelDepth to depth. Y from 0 to height, Z centred. `widthMm` includes the ears and `bodyWidthMm` does not                                                         | `mount` +X                                                                                |
| `cable-tray` 1     | `widthMm`, `heightMm`, `lengthMm`, `thicknessMm`, `rungWidthMm`, `rungHeightMm`, `rungCount`                                                                        | Ladder tray along X from 0 to length. Y from 0 to height, Z centred. Rungs of `rungHeightMm` between two side rails of `thicknessMm`                                                                                                                                  | `start` −X, `end` +X                                                                      |
| `fan-rotor` 1      | `outerDiameterMm`, `hubDiameterMm`, `boreDiameterMm`, `heightMm`, `ringThicknessMm`, `bladePitchDegrees` (less than 90), `bladeCount`                               | Axial fan with a ring around its blades. Hub and ring Y from 0 to height. Blade 0 along +X                                                                                                                                                                            | `shaft` −Y                                                                                |

## Details that affect validation and dimensions

**Pipework**

- `pipe-elbow`: the bend radius must exceed the outer radius of the pipe.
- `pipe-tee`: both pipes share one wall thickness. The branch may be as wide as the main pipe, not
  wider. `lengthMm` must exceed the branch diameter and `branchLengthMm` the main radius.
- `pipe-reducer`: a plain cone. It may widen or narrow. The wall is measured radially.
- `flange` 2: `thicknessMm` includes the raised face. The `pipe` attachment is at the end of the hub.
- `pipe-support`: the cradle covers 120° of the pipe, so the part ends at
  Y = axisHeight − pipeDiameter / 4. Base, web and cradle are `plateThicknessMm` thick, and
  (pipeDiameter / 2 + plateThickness) · sin 60° must not exceed width / 2.
- `pipe-clamp`: ears are `thicknessMm` thick and `earLengthMm` is measured from the outside of the
  body, so X reaches ±(innerDiameter / 2 + thickness + earLength).

**Equipment**

- `exchanger-frame`: `rodHoleCount` applies to each vertical edge. Hole _i_ is one
  `rodHoleDiameterMm` from the edge at Y = (_i_ + ½) · height / count.
- `pump-casing`: has no feet, because they are separate parts. Its lowest point is
  axisHeight − the larger of the casing and suction flange radii, not Y = 0. A smaller
  `axisHeightMm` than that radius is an error.
- `electric-motor`: `axisHeightMm` is at least half of `frameDiameterMm`.
- `pressure-relief-valve`, `pump-casing`: flanges must not collide. The bores are open at the
  flanges and end inside the body.
- `pressure-gauge`: the stem is narrower than the case and than 40% of the dial.
- `exchanger-plate`: the pressed ribs appear from level 3.
- Attachments: valve `stem` at (stemHeight, length / 2, 0). Motor `shaft` at the shaft tip and `base`
  at (length / 2, 0, 0). Pump `shaft` at (casingWidth / 2, axisHeight, 0). Exchanger `front` and
  `back` at half the height.

**Data centre**

- `rack-frame`: a rack unit is 44.45 mm high. All units are centred between base and roof and must fit
  there. Rails keep clear of the posts and `railSpacingMm` is measured between their centres. Level 4
  adds one square hole per unit and rail. The roof has an opening for cables towards the rear.
- `server-chassis`: `bezelDepthMm` exceeds `earThicknessMm`. One slot per ear, `slotHeightMm` high and
  centred at Y = `slotOffsetMm`, is open outwards. It ends half a slot height inside
  Z = ±slotSpacing / 2 and must stay outside the body. Level 2 is a plain box with ears, level 3 adds
  the bays and power supplies, and level 4 the slots, levers and cooling fins.
- `cable-tray`: rung _i_ is centred on X = (_i_ + ½) · length / count, so that the pitch continues
  across a joint. Level 2 shows a closed floor. Level 4 folds the upper edges of the rails inwards.
- `fan-rotor`: turning about +Y moves air towards +Y. `bladePitchDegrees` is the pitch at the tips,
  which grows by at most 40° towards the hub from level 3. The hub must be narrower than 90% of the
  opening of the ring.

**Structure and fasteners**

- `shell-course`: the outer diameter varies linearly. The radial thickness is less than both radii.
  Stacked courses use 96 segments per turn at every detail level so their rims meet without gaps.
- `support-bracket`: holes must not touch the gusset or the shelf. The `wall` attachment is at the
  local origin, the upper edge of the back plate.
- `stair-tread`: `barCount` is at least 2.
- `socket-screw`: `socketDepthMm` is less than `headHeightMm`.
- All threads: `pitchMm` is less than `threadDiameterMm`.
- `hex-bolt`, `hex-nut`: level 4 cuts the corners of the head. Lower levels show a plain hexagon.
- `hex-bolt`, `socket-screw`, `threaded-rod`: level 4 cuts grooves along `threadLengthMm`, drawn as
  separate rings. Threads with more than 40 turns stay smooth.

## Inside of the pump casing

`pump-casing` has a chamber for an impeller on the shaft axis. It is open to the suction bore. With
the casing diameter D and width W, measured from the centre of the casing towards the drive:

| Feature    | Size                                                  |
| ---------- | ----------------------------------------------------- |
| Chamber    | radius 0.375 × D, from −0.22 × W to +0.1 × W          |
| Shaft bore | diameter 0.14 × D, from the chamber to the drive side |

Both become smaller where a wide bore leaves less room. The discharge pipe ends above the chamber.
