# Geometry contracts

The pair `(generator, version)` selects exactly one `<generator>-v<version>.schema.json`.
Each file includes a valid example. The initializer discovers the packaged
schemas and registers the pairs in PostgreSQL. It checks the JSON Schema
and cross-field dimensions before committing. Unknown versions fail without
a fallback. Preserve old versions used by existing definitions. Add a new
version for a changed parameter contract, shape, origin or attachment and
update the renderer, dimension checks and this table together.

## Coordinates

- Use local right-handed coordinates with +Y up. The dimensions length,
  height and width span X, Y and Z respectively. A dimension is an extent,
  so it does not locate the origin.
- Parameters ending in `Mm` are millimetres. Angles use degrees, pressure
  uses bar and counts are positive integers. The catalogue caps repeated
  features at 360 per pattern. The steel beam section selects its profile.
- Attachments have a unique name per part, a position in local metres and
  an outward unit direction. Transform positions with the world matrix.
  Rotate directions without translation. Mating connections have coincident
  positions and opposite directions. A mating gap requires an explicit
  component or placement offset.
- In the table, O means (0,0,0). A scalar offset follows its signed axis.
  Formulae omit the `Mm` suffix. Convert their results to metres. The final
  signed axis after each position gives the direction.
- The first hole on a Y-axis bolt circle is on +X. Each subsequent hole
  advances 360° / count about +Y towards −Z. Hex corners lie on X and flats
  face ±Z. Detail levels preserve the local bounds and attachments.

## Local origins and attachments

| Generator version | Local frame | Attachment positions and directions |
| --- | --- | --- |
| flange-v1 | Sealing face at O | face O +Y, pipe −Y·thickness −Y |
| flange-v2 | Raised sealing face at O. Thickness includes the raised face | face O +Y, pipe −Y·(thickness + hubLength) −Y |
| blind-flange-v1 | Sealing face at O, solid plate below | face O +Y |
| gasket-v1 | Lower face at O | bottom O −Y, top Y·thickness +Y |
| washer-v1 | Lower face at O | bottom O −Y, top Y·thickness +Y |
| hex-bolt-v1 | Bearing face at O, head above | bearing O −Y, tip −Y·length −Y |
| hex-nut-v1 | Lower face at O | bearing O −Y, top Y·height +Y |
| socket-screw-v1 | Bearing face at O, socket in upper face | bearing O −Y, tip −Y·length −Y |
| threaded-rod-v1 | Lower end at O | start O −Y, end Y·length +Y |
| straight-pipe-v1 | Lower end at O | start O −Y, end Y·length +Y |
| pipe-elbow-v1 | Starts along +Y and bends towards +X about (R,0,0), R = bendRadius and A = angleDegrees | start O −Y, end (R(1 − cos A),R sin A,0) towards (sin A,cos A,0) |
| pipe-tee-v1 | Axes intersect at O | start −Y·length/2 −Y, end Y·length/2 +Y, branch X·branchLength +X |
| pipe-reducer-v1 | Inlet at O | inlet O −Y, outlet Y·length +Y |
| pipe-support-v1 | Base centre at O, pipe along X | base O −Y, saddle Y·(axisHeight − pipeDiameter/2) +Y |
| pipe-clamp-v1 | Pipe axis along Y, half-clamp on +Z | contact O −Z |
| steel-beam-v1 | Section centred at O. U opens to +Z and L has its corner at −Y,−Z | start O −X, end X·length +X |
| steel-column-v1 | Base centre at O, depth along X | base O −Y, top Y·height +Y |
| baseplate-v1 | Underside centre at O | bottom O −Y, top Y·thickness +Y |
| support-bracket-v1 | Wall at X = 0, shelf surface at Y = 0 | wall O −X, shelf X·depth/2 +Y |
| concrete-slab-v1 | Underside centre at O | bottom O −Y, top Y·thickness +Y |
| shell-course-v1 | Bottom centre at O. A half course occupies Z ≤ 0 | bottom O −Y, top Y·height +Y |
| railing-segment-v1 | Start at O | start O −X, end X·length +X |
| stair-tread-v1 | Front edge centre at O, bars along Z, tread extends towards +X | front O −X |
| ball-valve-body-v1 | Inlet at O, stem along +X | inlet O −Y, outlet Y·length +Y, stem (stemHeight,length/2,0) +X |
| pressure-relief-valve-v1 | Inlet at O. First outlet hole towards +Y | inlet O −Y, outlet (outletReach,outletHeight,0) +X |
| handwheel-v1 | Hub base at O. First spoke along +X | stem O −Y |
| electric-motor-v1 | Drive face at X = 0, feet at Y = 0 | shaft (−shaftLength,axisHeight,0) −X, base X·length/2 −Y |
| round-cover-v1 | Rim at O, body towards +Y | rim O −Y |
| box-enclosure-v1 | Underside centre at O | bottom O −Y |
| pressure-vessel-v1 | Lower end at O, length includes both heads | bottom O −Y, top Y·length +Y |
| pressure-gauge-v1 | Stem base at O, dial facing +Z | process O −Y |
| exchanger-plate-v1 | Front lower edge centre at O | front Y·height/2 −X, back (thickness,height/2,0) +X |
| exchanger-frame-v1 | Front lower edge centre at O | front Y·height/2 −X, back (thickness,height/2,0) +X |
| pump-casing-v1 | Shaft along X, casing centred at (0,axisHeight,0). First suction hole towards +Y | suction (−suctionReach,axisHeight,0) −X, discharge Y·dischargeHeight +Y, shaft (casingWidth/2,axisHeight,0) +X |
| rack-frame-v1 | Underside centre at O, depth along X, front towards −X | bottom O −Y, top Y·height +Y, mount (railInset − depth/2,(height − 44.45·unitCount)/2,0) −X |
| server-chassis-v1 | Lower edge centre of the mounting plane at O, front towards −X | mount O +X |
| cable-tray-v1 | Start at the underside centre, tray along X | start O −X, end X·length +X |
| fan-rotor-v1 | Hub underside centre at O. First blade along +X | shaft O −Y |

### Shell courses

The outer diameter varies linearly between the bottom and top rims. The
constant radial wall thickness must be less than both radii. Both ends are
open, with solid rim faces. The sweep starts at +X and turns around +Y
towards −Z. A 180° course has two closed cut faces pointing towards +Z.
For the larger diameter D, the X extent is [−D/2, D/2] and the Z extent
is [−D/2, 0] at 180° or [−D/2, D/2] at 360°. Height runs from 0 to heightMm.

### Racks and their equipment

A rack unit is 44.45 mm high (EIA-310). The units of a rack-frame-v1 are
centred between its base and roof, which are as thick as the posts. They
must fit in between. Its front faces −X. The outer faces of the front and
rear rails lie railInset behind the front and rear of the frame. The rails
are square bars, centred at Z = ±railSpacing/2 between the posts. Each has
a square hole, 0.6·railWidth wide, at the centre of every unit. Detail
levels below 4 leave out the holes.

A server-chassis-v1 occupies X from −bezelDepth to depth. The rear of its
ears lies on the mounting plane X = 0. Coincident mount attachments put it
in the lowest unit of a rack. Add 44.45 mm to Y for each further unit. A
slot in each ear is open outwards and centred at Y = slotOffset. Its inner
end lies slotHeight/2 inside Z = ±slotSpacing/2, outside the body.

A cable-tray-v1 has rungs centred at X = (i + ½)·length/rungCount, so the
pitch continues across joined trays. Rungs reach from Y = 0 to rungHeight.
Cables lie on top of them.

A fan-rotor-v1 has a ring around its blades. Hub and ring reach from Y = 0
to height. Turning about +Y, it moves air towards +Y. The blade pitch
applies to the tips. The hub is narrower than 0.9 times the inner diameter
of the ring.
