import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { DefinitionPreview, DefinitionPreviewOptions } from '../../rendering/definition-preview';
import { GeometryPreview } from './geometry-preview';

type Create = (container: HTMLElement, options: DefinitionPreviewOptions) => DefinitionPreview;

describe('GeometryPreview', () => {
  afterEach(() => vi.restoreAllMocks());

  it('cancels a model download when its page is closed', async () => {
    let options: DefinitionPreviewOptions | undefined;
    const seam = GeometryPreview.prototype as unknown as { create: Create };
    vi.spyOn(seam, 'create').mockImplementation((_container, given) => {
      options = given;
      const preview = { clear: vi.fn(), setMaterial: vi.fn(), destroy: vi.fn() };
      return preview as unknown as DefinitionPreview;
    });
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(GeometryPreview);
    fixture.componentRef.setInput('definition', null);
    fixture.detectChanges();
    const model = options?.model('/api/v1/models/impeller');
    const request = TestBed.inject(HttpTestingController).expectOne('/api/v1/models/impeller');

    fixture.destroy();
    expect(request.cancelled).toBe(true);
    await expect(model).rejects.toThrow();
  });
});
