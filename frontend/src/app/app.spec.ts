import { ErrorHandler, Provider } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { App } from './app';
import { appConfig } from './app.config';
import { WEBGL_CAPABILITY } from './core/configuration/webgl-capability.token';
import { UNEXPECTED_ERROR_MESSAGE } from './core/errors/global-error-handler';

const webgl = (supported: boolean): Provider => ({
  provide: WEBGL_CAPABILITY,
  useValue: supported ? { supported, maxTextureSize: 16384, maxSamples: 8 } : { supported },
});

async function render(url: string, supported = true) {
  TestBed.configureTestingModule({ providers: [...appConfig.providers, webgl(supported)] });
  const fixture = TestBed.createComponent(App);
  await TestBed.inject(Router).navigateByUrl(url);
  await fixture.whenStable();
  return { fixture, element: fixture.nativeElement as HTMLElement };
}

describe('App', () => {
  it.each([
    ['/', 'Facilities'],
    ['/plants', 'Facilities'],
    ['/catalogue', 'Catalogue'],
    ['/unknown', 'Page not found'],
  ])('routes %s to the %s page', async (url, heading) => {
    const { element } = await render(url);
    expect(element.querySelector('h1')?.textContent).toBe(heading);
  });

  it('explains missing WebGL 2 support', async () => {
    const { element } = await render('/', false);
    expect(element.querySelector('[role=note]')?.textContent).toContain('WebGL 2 is unavailable');
  });

  it('shows no WebGL notice in a capable browser', async () => {
    const { element } = await render('/');
    expect(element.querySelector('[role=note]')).toBeNull();
  });

  it('presents unhandled errors safely and lets the user dismiss them', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { fixture, element } = await render('/');
    const error = new Error('secret internal detail');

    TestBed.inject(ErrorHandler).handleError(error);
    await fixture.whenStable();

    const alert = element.querySelector('[role=alert]');
    expect(alert?.textContent).toContain(UNEXPECTED_ERROR_MESSAGE);
    expect(alert?.textContent).not.toContain('secret internal detail');
    expect(consoleError).toHaveBeenCalledWith(error);

    alert?.querySelector('button')?.click();
    await fixture.whenStable();
    expect(alert?.textContent).not.toContain(UNEXPECTED_ERROR_MESSAGE);
    consoleError.mockRestore();
  });
});
