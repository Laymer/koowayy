import {
  DataTexture,
  FloatType,
  InstancedMesh,
  Material,
  MeshStandardMaterial,
  RGBAFormat,
} from 'three';

/** Texels per instance: three rows of its matrix, then colour and roughness, then metalness. */
const COLUMNS = 5;
const VALUES_PER_ROW = COLUMNS * 4;

/** Attribute with the row of the first instance of a mesh. */
export const ROW_ATTRIBUTE = 'instanceRow';

const READ_ROW = /* glsl */ `
attribute float ${ROW_ATTRIBUTE};
uniform highp sampler2D instanceTable;
vec4 readInstance( const in int column ) {
	return texelFetch( instanceTable, ivec2( column, int( ${ROW_ATTRIBUTE} ) + gl_InstanceID ), 0 );
}
`;
const READ_MATRIX = /* glsl */ `
mat4 batchingMatrix = transpose( mat4(
	readInstance( 0 ), readInstance( 1 ), readInstance( 2 ), vec4( 0.0, 0.0, 0.0, 1.0 )
) );
`;
const SURFACE = /* glsl */ `
varying vec4 vInstanceColorRoughness;
varying float vInstanceMetalness;
`;
const READ_SURFACE = /* glsl */ `
vInstanceColorRoughness = readInstance( 3 );
vInstanceMetalness = readInstance( 4 ).x;
`;

/** Matrix and surface of many instances, in a texture from which shaders read them. */
export class InstanceTable {
  private values: Float32Array;
  /** Shared by all connected materials, so that they follow when the texture is replaced. */
  private readonly texture: { value: DataTexture };

  constructor(rows: number) {
    this.values = new Float32Array(rows * VALUES_PER_ROW);
    this.texture = { value: createTexture(this.values) };
  }

  get bytes(): number {
    return this.values.byteLength;
  }

  /** Makes room for more instances. All rows must be written again afterwards. */
  reserve(rows: number): void {
    const { length } = this.values;
    if (rows * VALUES_PER_ROW <= length) return;
    this.texture.value.dispose();
    // Growing in large steps avoids a new texture for every change.
    this.values = new Float32Array(Math.max(rows * VALUES_PER_ROW, 2 * length));
    this.texture.value = createTexture(this.values);
  }

  /** Copies the instances of a mesh into the rows from `firstRow` on. */
  write(firstRow: number, mesh: InstancedMesh, material: MeshStandardMaterial): void {
    const { values } = this;
    const { color, roughness, metalness } = material;
    const surface = [color.r, color.g, color.b, roughness, metalness];
    const matrices = mesh.instanceMatrix.array;
    for (let instance = 0; instance < mesh.count; instance++) {
      const target = (firstRow + instance) * VALUES_PER_ROW;
      // Three.js stores the columns of a matrix one after another. Its last row is always 0, 0, 0, 1.
      for (let i = 0; i < 12; i++) {
        values[target + i] = matrices[instance * 16 + (i % 4) * 4 + Math.floor(i / 4)] ?? 0;
      }
      values.set(surface, target + 12);
    }
    this.texture.value.needsUpdate = true;
  }

  /** Makes a material take the matrix from this table, and also the surface if it is lit. */
  connect<T extends Material>(material: T): T {
    const lit = material instanceof MeshStandardMaterial;
    // Three.js places its own batches with this matrix. Only reading it is different here.
    material.defines = { ...material.defines, USE_BATCHING: '' };
    material.onBeforeCompile = (shader) => {
      shader.uniforms['instanceTable'] = this.texture;
      shader.vertexShader = replaceIncludes(shader.vertexShader, {
        batching_pars_vertex: READ_ROW + (lit ? SURFACE : ''),
        batching_vertex: READ_MATRIX + (lit ? READ_SURFACE : ''),
      });
      if (!lit) return;
      shader.fragmentShader = replaceIncludes(shader.fragmentShader, {
        color_pars_fragment: SURFACE,
        color_fragment: 'diffuseColor.rgb = vInstanceColorRoughness.rgb;',
        roughnessmap_fragment: 'float roughnessFactor = vInstanceColorRoughness.a;',
        metalnessmap_fragment: 'float metalnessFactor = vInstanceMetalness;',
      });
    };
    // The code is the same for every table, so all of them share one program.
    material.customProgramCacheKey = () => 'instance table';
    return material;
  }

  dispose(): void {
    this.texture.value.dispose();
  }
}

function createTexture(values: Float32Array): DataTexture {
  return new DataTexture(values, COLUMNS, values.length / VALUES_PER_ROW, RGBAFormat, FloatType);
}

function replaceIncludes(shader: string, code: Readonly<Record<string, string>>): string {
  return Object.entries(code).reduce((result, [name, replacement]) => {
    const include = `#include <${name}>`;
    // An update of Three.js could otherwise change the picture without any message.
    if (!result.includes(include)) throw new Error(`Three.js does not use ${name} any more`);
    return result.replace(include, replacement);
  }, shader);
}
