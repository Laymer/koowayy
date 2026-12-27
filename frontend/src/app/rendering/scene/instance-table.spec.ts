import {
  BoxGeometry,
  DataTexture,
  InstancedMesh,
  Matrix4,
  MeshDepthMaterial,
  MeshStandardMaterial,
  ShaderLib,
  WebGLRenderer,
} from 'three';
import { InstanceTable } from './instance-table';

const VALUES = 20;
type Program = Parameters<MeshStandardMaterial['onBeforeCompile']>[0];

/** What Three.js would compile for the material. */
function compile(material: MeshStandardMaterial | MeshDepthMaterial): Program {
  const { vertexShader, fragmentShader } =
    material instanceof MeshStandardMaterial ? ShaderLib.standard : ShaderLib.depth;
  const program = { uniforms: {}, vertexShader, fragmentShader } as Program;
  material.onBeforeCompile(program, null as unknown as WebGLRenderer);
  return program;
}

const textureOf = ({ uniforms }: Program) => uniforms['instanceTable']?.value as DataTexture;
const valuesOf = (program: Program) => [...(textureOf(program).image.data ?? [])];

describe('InstanceTable', () => {
  it('stores the rows of each matrix, and the surface', () => {
    const material = new MeshStandardMaterial({ roughness: 0.25, metalness: 0.5 });
    material.color.setRGB(0.125, 0.5, 1);
    const mesh = new InstancedMesh(new BoxGeometry(), material, 2);
    mesh.setMatrixAt(0, new Matrix4());
    mesh.setMatrixAt(1, new Matrix4().makeScale(2, 3, 4).setPosition(5, 6, 7));
    const table = new InstanceTable(3);
    const program = compile(table.connect(new MeshStandardMaterial()));
    const { version } = textureOf(program);
    table.write(1, mesh, material);
    const values = valuesOf(program);
    expect(values.slice(0, VALUES).every((value) => value === 0)).toBe(true);
    expect(values.slice(VALUES, VALUES + 12)).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);
    // prettier-ignore
    expect(values.slice(2 * VALUES)).toEqual([
      2, 0, 0, 5,  0, 3, 0, 6,  0, 0, 4, 7,  0.125, 0.5, 1, 0.25,  0.5, 0, 0, 0,
    ]);
    expect(textureOf(program).version).toBeGreaterThan(version);
    table.dispose();
  });

  it('makes the picture and the shadow read the table', () => {
    const table = new InstanceTable(1);
    const lit = compile(table.connect(new MeshStandardMaterial()));
    const depth = compile(table.connect(new MeshDepthMaterial()));
    expect(textureOf(depth)).toBe(textureOf(lit));
    for (const { vertexShader } of [lit, depth]) {
      expect(vertexShader).toContain('mat4 batchingMatrix = transpose(');
      expect(vertexShader).not.toContain('#include <batching_vertex>');
    }
    expect(lit.fragmentShader).toContain('roughnessFactor = vInstanceColorRoughness.a');
    expect(depth.fragmentShader).toBe(ShaderLib.depth.fragmentShader);
    table.dispose();
  });

  it('shares one shader between tables', () => {
    const keys = [1, 2].map((rows) =>
      new InstanceTable(rows).connect(new MeshStandardMaterial()).customProgramCacheKey(),
    );
    expect(keys[0]).toBe(keys[1]);
  });

  it('reports an update of Three.js that would change the picture', () => {
    const material = new InstanceTable(1).connect(new MeshStandardMaterial());
    const program = { uniforms: {}, vertexShader: '', fragmentShader: '' } as Program;
    expect(() => {
      material.onBeforeCompile(program, null as unknown as WebGLRenderer);
    }).toThrow('Three.js does not use batching_pars_vertex any more');
  });

  it('replaces its texture only to grow, also in materials that use it already', () => {
    const table = new InstanceTable(2);
    const program = compile(table.connect(new MeshStandardMaterial()));
    const first = textureOf(program);
    const disposed = vi.fn();
    first.addEventListener('dispose', disposed);
    table.reserve(2);
    expect(textureOf(program)).toBe(first);
    table.reserve(3);
    expect(disposed).toHaveBeenCalledOnce();
    expect(textureOf(program)).not.toBe(first);
    expect(textureOf(program).image).toMatchObject({ width: 5, height: 4 });
    expect(table.bytes).toBe(4 * VALUES * 4);
    table.reserve(100);
    expect(textureOf(program).image.height).toBe(100);
    table.dispose();
  });
});
