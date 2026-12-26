import { TestBed } from '@angular/core/testing';
import { WebglSupport } from './webgl-support';

describe('WebglSupport', () => {
  const loseContext = vi.fn();

  function check(getContext: () => unknown): boolean | null {
    const create = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
    create.mockImplementation(getContext as () => null);
    const support = TestBed.inject(WebglSupport);
    support.check();
    support.check();
    expect(create).toHaveBeenCalledOnce();
    return support.available();
  }

  function context(lost: boolean) {
    return { isContextLost: () => lost, getExtension: () => ({ loseContext }) };
  }

  afterEach(() => {
    vi.restoreAllMocks();
    loseContext.mockClear();
  });

  it('tries once and releases the context', () => {
    expect(check(() => context(false))).toBe(true);
    expect(loseContext).toHaveBeenCalledOnce();
  });

  it.each([
    { reason: 'the browser returns no context', getContext: () => null },
    { reason: 'the context is already lost', getContext: () => context(true) },
    {
      reason: 'creating a context fails',
      getContext: () => {
        throw new Error('blocked');
      },
    },
  ])('reports no support when $reason', ({ getContext }) => {
    expect(check(getContext)).toBe(false);
  });

  it('needs no context of its own after a 3D view was created', () => {
    const create = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
    const support = TestBed.inject(WebglSupport);
    expect(support.available()).toBeNull();
    support.confirm();
    support.check();
    expect(support.available()).toBe(true);
    expect(create).not.toHaveBeenCalled();
  });
});
