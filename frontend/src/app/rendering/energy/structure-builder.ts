import {
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  Euler,
  Group,
  InstancedMesh,
  Material,
  Matrix4,
  Quaternion,
  Vector3,
} from 'three';

export type Point = readonly [x: number, y: number, z: number];

const UP = new Vector3(0, 1, 0);

/**
 * Collects simple bodies in metres and draws all bodies of one shape and material with one command.
 * Boxes and cylinders stand on their position.
 */
export class StructureBuilder {
  private readonly shapes = {
    box: new BoxGeometry().translate(0, 0.5, 0),
    cylinder: new CylinderGeometry(0.5, 0.5, 1, 16).translate(0, 0.5, 0),
  } satisfies Record<string, BufferGeometry>;
  private readonly bodies = new Map<Material, Map<keyof StructureBuilder['shapes'], Matrix4[]>>();
  private readonly meshes: InstancedMesh[] = [];

  box(material: Material, [x, y, z]: Point, [w, h, d]: Point, turn = 0): void {
    this.add('box', material, new Vector3(x, y, z), new Vector3(w, h, d), turn);
  }

  cylinder(material: Material, [x, y, z]: Point, diameter: number, height: number): void {
    const scale = new Vector3(diameter, height, diameter);
    this.add('cylinder', material, new Vector3(x, y, z), scale, 0);
  }

  /** A straight bar between two points. */
  strut(material: Material, from: Point, to: Point, width: number): void {
    const start = new Vector3(...from);
    const along = new Vector3(...to).sub(start);
    const length = along.length();
    if (length === 0) return;
    const rotation = new Quaternion().setFromUnitVectors(UP, along.divideScalar(length));
    this.push(
      'box',
      material,
      new Matrix4().compose(start, rotation, new Vector3(width, length, width)),
    );
  }

  /** Adds everything collected so far to a group. */
  build(group: Group): void {
    for (const [material, shapes] of this.bodies) {
      for (const [shape, matrices] of shapes) {
        const mesh = new InstancedMesh(this.shapes[shape], material, matrices.length);
        matrices.forEach((matrix, i) => {
          mesh.setMatrixAt(i, matrix);
        });
        mesh.computeBoundingSphere();
        this.meshes.push(mesh);
        group.add(mesh);
      }
    }
    this.bodies.clear();
  }

  get bytes(): number {
    return this.meshes.reduce((sum, mesh) => sum + mesh.instanceMatrix.array.byteLength, 0);
  }

  dispose(): void {
    for (const mesh of this.meshes) {
      mesh.removeFromParent();
      mesh.dispose();
    }
    for (const shape of Object.values(this.shapes)) shape.dispose();
  }

  private add(
    shape: keyof StructureBuilder['shapes'],
    material: Material,
    position: Vector3,
    scale: Vector3,
    turn: number,
  ): void {
    const rotation = new Quaternion().setFromEuler(new Euler(0, turn, 0));
    this.push(shape, material, new Matrix4().compose(position, rotation, scale));
  }

  private push(shape: keyof StructureBuilder['shapes'], material: Material, matrix: Matrix4): void {
    let shapes = this.bodies.get(material);
    if (!shapes) {
      shapes = new Map<keyof StructureBuilder['shapes'], Matrix4[]>();
      this.bodies.set(material, shapes);
    }
    const matrices = shapes.get(shape);
    if (matrices) matrices.push(matrix);
    else shapes.set(shape, [matrix]);
  }
}
