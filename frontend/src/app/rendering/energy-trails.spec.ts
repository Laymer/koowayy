import { BufferGeometry, Group, LineSegments, Points } from 'three';
import { EnergyTrails } from './energy-trails';

describe('EnergyTrails', () => {
  it('animates along valid routes, ignores duplicate and invalid segments and releases both buffers', () => {
    const group = new Group();
    const edge = [
      [0, 0, 0],
      [16, 0, 0],
    ];
    const trails = new EnergyTrails(group, {
      paths: [
        null,
        [],
        [[], []],
        [
          [0, 0, 0],
          [0, 0, 0],
        ],
        edge,
        edge,
      ],
    });
    const [lines, dots] = group.children;
    if (!(lines instanceof LineSegments) || !(dots instanceof Points))
      throw new Error('Missing flow layers');
    expect(lines.visible).toBe(false);
    const lineDispose = vi.spyOn(lines.geometry, 'dispose');
    const dotsDispose = vi.spyOn(dots.geometry, 'dispose');
    trails.setPower(1);
    expect(lines.visible).toBe(true);
    expect(trails.update(100, false)).toBe(false);
    const position = (dots.geometry as BufferGeometry).getAttribute('position');
    expect(position.count).toBe(2);
    expect(position.getX(0)).toBe(4);
    expect(trails.update(200, true)).toBe(true);
    expect(position.getX(0)).toBeCloseTo(5.4);
    trails.setPower(0);
    expect(trails.update(300, true)).toBe(false);
    expect(dots.visible).toBe(false);
    trails.dispose();
    expect(lineDispose).toHaveBeenCalledOnce();
    expect(dotsDispose).toHaveBeenCalledOnce();
    expect(group.children).toHaveLength(0);
  });
  it('does not request redraws for an empty route set', () => {
    const trails = new EnergyTrails(new Group(), null);
    trails.setPower(1);
    expect(trails.update(10, true)).toBe(false);
    trails.dispose();
  });
});
