# Geometry contracts

Keep the geometry discriminators and parameter schemas here. Follow
[plan section 7.7](../../FULL_IMPLEMENTATION_PLAN.md) for units and transforms.
World positions use metres, definition dimensions use millimetres and rotations
use degrees in XYZ order. Compose parent and child matrices in a right-handed,
Y-up coordinate system.

## Joint generators

The versioned schemas in this directory are packaged as classpath resources
during Maven and container builds. The initializer validates each generated
definition and checks dimension relationships before committing. A new
generator needs a schema named `<generator>-v<version>.schema.json`, a
database registry entry and the matching renderer.

[Joint agreement](https://github.com/Laymer/koowayy/issues/9) defines each
origin. All five rotational axes are local Y. The flange occupies negative Y
from its sealing face. The bolt head sits above its bearing face, with the
shank below. The gasket, washers and nuts extend upwards from their lower
faces. Hexagonal flats are measured along Z. The local size fields length,
height and width correspond to X, Y and Z respectively.
