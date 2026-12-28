import { BufferGeometry, Vector2 } from 'three';
import { DetailLevel } from '../geometry-provider';
import { attachment, quarterSteps, roundedRectangle } from './equipment-parts';
import { axisAttachment, fromMillimetres, Generator } from './generator';
import { readParameters, requireThat } from './parameters';
import { Outline, prism } from './prism';
import { box, combine, Y_TO_X } from './solids';

/** Height of one rack unit according to EIA-310. */
const UNIT_MM = 44.45;
const SIDES = [-1, 1] as const;

type Corner = readonly [number, number, number];

/** Box between two opposite corners in any order, which allows mirrored parts. */
function block([x0, y0, z0]: Corner, [x1, y1, z1]: Corner): BufferGeometry {
  return box(
    [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)],
    [Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)],
  );
}

/** Top plate with an opening for cables towards the rear. */
function rackRoof(
  halfDepth: number,
  halfWidth: number,
  post: number,
  [bottom, top]: readonly [number, number],
  level: DetailLevel,
): BufferGeometry {
  const outline: Outline = {
    points: [
      new Vector2(-halfDepth, -halfWidth),
      new Vector2(halfDepth, -halfWidth),
      new Vector2(halfDepth, halfWidth),
      new Vector2(-halfDepth, halfWidth),
    ],
  };
  const depth = 0.6 * (halfDepth - post);
  const width = 1.4 * (halfWidth - post);
  const center = new Vector2(0.5 * (halfDepth - post), 0);
  const opening =
    level <= 2
      ? {
          points: outline.points.map(
            ({ x, y }) =>
              new Vector2(center.x + (Math.sign(x) * depth) / 2, (Math.sign(y) * width) / 2),
          ),
        }
      : roundedRectangle(depth, width, 0.15 * Math.min(depth, width), quarterSteps(level), center);
  return prism(outline, [opening], bottom, top);
}

/** Open cabinet frame, seen from the front towards +X. Units stack between its mounting rails. */
export const rackFrame: Generator = (parameters, level) => {
  const p = readParameters(parameters, [
    'widthMm',
    'depthMm',
    'heightMm',
    'postWidthMm',
    'railSpacingMm',
    'railWidthMm',
    'railInsetMm',
    'unitCount',
  ]);
  const { heightMm: height, postWidthMm: post, railWidthMm: rail } = p;
  const front = p.depthMm / 2;
  const side = p.widthMm / 2;
  const firstUnit = (height - p.unitCount * UNIT_MM) / 2;
  requireThat(2 * post < p.depthMm, 'the front posts touch the rear posts');
  requireThat(rail < p.railSpacingMm, 'the rails overlap');
  requireThat(p.railSpacingMm + rail <= p.widthMm - 2 * post, 'the rails touch the posts');
  requireThat(2 * (p.railInsetMm + rail) <= p.depthMm, 'the front rails touch the rear rails');
  requireThat(firstUnit >= post, 'the units are higher than the opening');

  const top = height - post;
  const posts = SIDES.flatMap((x) =>
    SIDES.map((z) =>
      block([x * front, post, z * side], [x * (front - post), top, z * (side - post)]),
    ),
  );
  // One square hole per unit appears at inspection detail.
  const hole = 0.6 * rail;
  const holes = Array.from(
    { length: level >= 4 ? p.unitCount : 0 },
    (_, i) => firstUnit + (i + 0.5) * UNIT_MM,
  );
  const railFace = front - p.railInsetMm;
  const rails = SIDES.flatMap((x) =>
    SIDES.flatMap((z) => {
      const center = (z * p.railSpacingMm) / 2;
      const bar = (from: number, to: number, bottom: number, end: number) =>
        block([x * railFace, bottom, center + from], [x * (railFace - rail), end, center + to]);
      if (holes.length === 0) return [bar(-rail / 2, rail / 2, post, top)];
      return [
        bar(-rail / 2, -hole / 2, post, top),
        bar(hole / 2, rail / 2, post, top),
        ...[...holes, top + hole / 2].map((y, i) =>
          bar(-hole / 2, hole / 2, i === 0 ? post : (holes[i - 1] ?? 0) + hole / 2, y - hole / 2),
        ),
      ];
    }),
  );
  const braces =
    level <= 2
      ? []
      : SIDES.flatMap((z) =>
          [1 / 3, 2 / 3].map((share) =>
            block(
              [post - front, share * height - post / 2, z * side],
              [front - post, share * height + post / 2, z * (side - post / 2)],
            ),
          ),
        );
  return {
    geometry: fromMillimetres(
      combine([
        box([-front, 0, -side], [front, post, side]),
        rackRoof(front, side, post, [top, height], level),
        ...posts,
        ...rails,
        ...braces,
      ]),
    ),
    attachments: [
      axisAttachment('bottom', 0, false),
      axisAttachment('top', height, true),
      attachment('mount', [-railFace, firstUnit, 0], [-1, 0, 0]),
    ],
  };
};

/** Front plate with an ear on each side. A slot that is open outwards receives the screw. */
function ears(
  { half, height, thickness }: Record<'half' | 'height' | 'thickness', number>,
  slot: Record<'inner' | 'bottom' | 'top', number>,
  level: DetailLevel,
): BufferGeometry {
  if (level <= 3) return box([-thickness, 0, -half], [0, height, half]);
  // Y_TO_X turns +X to −Y, and outlines are drawn towards −Z.
  const outline = [
    [0, -half],
    [slot.bottom, -half],
    [slot.bottom, -slot.inner],
    [slot.top, -slot.inner],
    [slot.top, -half],
    [height, -half],
    [height, half],
    [slot.top, half],
    [slot.top, slot.inner],
    [slot.bottom, slot.inner],
    [slot.bottom, half],
    [0, half],
  ].map(([y = 0, z = 0]) => new Vector2(-y, -z));
  return prism({ points: outline }, [], -thickness, 0).applyMatrix4(Y_TO_X);
}

/**
 * Rack-mounted unit with a grid of bays in its front. The rear of its ears lies in the plane X = 0,
 * the front points to −X and the power supplies are at the rear.
 */
export const serverChassis: Generator = (parameters, level) => {
  const p = readParameters(parameters, [
    'widthMm',
    'bodyWidthMm',
    'heightMm',
    'depthMm',
    'bezelDepthMm',
    'earThicknessMm',
    'slotSpacingMm',
    'slotHeightMm',
    'slotOffsetMm',
    'bayColumnCount',
    'bayRowCount',
  ]);
  const { heightMm: height, depthMm: depth, bezelDepthMm: bezel, earThicknessMm: ear } = p;
  const body = p.bodyWidthMm / 2;
  const slot = {
    inner: (p.slotSpacingMm - p.slotHeightMm) / 2,
    bottom: p.slotOffsetMm - p.slotHeightMm / 2,
    top: p.slotOffsetMm + p.slotHeightMm / 2,
  };
  requireThat(ear < bezel, 'the ears are thicker than the bezel is deep');
  requireThat(slot.inner > body, 'the slots cross the body');
  requireThat(p.slotSpacingMm < p.widthMm, 'the slots lie outside the ears');
  requireThat(slot.bottom > 0 && slot.top < height, 'the slots cross the edge of the ears');

  const plate = ears({ half: p.widthMm / 2, height, thickness: ear }, slot, level);
  const finish = (solids: readonly BufferGeometry[]) => ({
    geometry: fromMillimetres(combine([plate, ...solids])),
    attachments: [attachment('mount', [0, 0, 0], [1, 0, 0])],
  });
  if (level <= 2) return finish([box([-bezel, 0, -body], [depth, height, body])]);

  // The bays stand on a recessed deck between two cheeks, which reach furthest to the front.
  const deck = -0.4 * bezel;
  const bayFront = -0.8 * bezel;
  const rear = 0.97 * depth;
  const cheek = 0.93 * body;
  const cellWidth = (1.96 * cheek) / p.bayColumnCount;
  const cellHeight = (0.92 * height) / p.bayRowCount;
  const bays = Array.from({ length: p.bayColumnCount * p.bayRowCount }, (_, i) => {
    const z = ((i % p.bayColumnCount) + 0.5) * cellWidth - 0.98 * cheek;
    const y = 0.04 * height + (Math.floor(i / p.bayColumnCount) + 0.5) * cellHeight;
    const across = (from: number, to: number) =>
      [z + from * cellWidth, z + to * cellWidth] as const;
    const [left, right] = across(-0.45, 0.45);
    const drawer = box(
      [bayFront, y - 0.43 * cellHeight, left],
      [deck, y + 0.43 * cellHeight, right],
    );
    if (level <= 3) return [drawer];
    const [start, end] = across(-0.34, -0.24);
    return [
      drawer,
      box([-0.95 * bezel, y - 0.3 * cellHeight, start], [bayFront, y + 0.3 * cellHeight, end]),
    ];
  });
  const supplies = [0.1, 0.52].map((share) =>
    box([rear, 0.08 * height, share * body], [depth, 0.92 * height, (share + 0.38) * body]),
  );
  // Fins between the cooling slots beside the power supplies.
  const fins = Array.from({ length: level >= 4 ? 12 : 0 }, (_, i) => {
    const z = (-0.92 + 0.08 * i) * body;
    return box([rear, 0.12 * height, z], [0.99 * depth, 0.88 * height, z + 0.03 * body]);
  });
  return finish([
    box([deck, 0, -body], [rear, height, body]),
    ...SIDES.map((z) => block([-bezel, 0, z * body], [deck, height, z * cheek])),
    ...bays.flat(),
    ...supplies,
    ...fins,
  ]);
};

/** Ladder tray along X. Cables lie on its rungs between two side rails. */
export const cableTray: Generator = (parameters, level) => {
  const p = readParameters(parameters, [
    'widthMm',
    'heightMm',
    'lengthMm',
    'thicknessMm',
    'rungWidthMm',
    'rungHeightMm',
    'rungCount',
  ]);
  const { heightMm: height, lengthMm: length, thicknessMm: thickness, rungHeightMm: rung } = p;
  const side = p.widthMm / 2;
  const inner = side - thickness;
  requireThat(inner > 0, 'the side rails are thicker than the tray is wide');
  requireThat(rung < height, 'the rungs are higher than the side rails');
  requireThat(p.rungCount * p.rungWidthMm < length, 'the rungs leave no openings');

  const across = (from: number, to: number) => box([from, 0, -inner], [to, rung, inner]);
  const pitch = length / p.rungCount;
  // From a distance the rungs merge into a floor.
  const floor =
    level <= 2
      ? [across(0, length)]
      : Array.from({ length: p.rungCount }, (_, i) => {
          const middle = (i + 0.5) * pitch;
          return across(middle - p.rungWidthMm / 2, middle + p.rungWidthMm / 2);
        });
  // The upper edges of the side rails are folded inwards.
  const lip = Math.min(0.2 * height, 0.5 * inner);
  const lips =
    level <= 3
      ? []
      : SIDES.map((z) =>
          block(
            [0, height - Math.min(thickness, (height - rung) / 2), z * inner],
            [length, height, z * (inner - lip)],
          ),
        );
  return {
    geometry: fromMillimetres(
      combine([
        ...SIDES.map((z) => block([0, 0, z * inner], [length, height, z * side])),
        ...floor,
        ...lips,
      ]),
    ),
    attachments: [
      attachment('start', [0, 0, 0], [-1, 0, 0]),
      attachment('end', [length, 0, 0], [1, 0, 0]),
    ],
  };
};
