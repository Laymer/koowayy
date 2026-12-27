import { TestBed } from '@angular/core/testing';
import { SiteSelector } from './site-selector';

describe('SiteSelector', () => {
  it('offers both sites and reflects the active tree after each switch', () => {
    const fixture = TestBed.createComponent(SiteSelector);
    const host = fixture.nativeElement as HTMLElement;
    const selected = vi.fn();
    fixture.componentInstance.selected.subscribe(selected);
    fixture.componentRef.setInput('active', 'plant');
    fixture.detectChanges();
    expect(host.getAttribute('role')).toBe('group');
    expect(host.getAttribute('aria-label')).toBe('Assembly site');
    const buttons = Array.from(host.querySelectorAll('button'));
    expect(buttons.map((button) => button.textContent.trim())).toEqual(['Mátra', 'Harbor City']);
    const active = () => buttons.map((button) => button.getAttribute('aria-pressed'));
    expect(active()).toEqual(['true', 'false']);
    buttons[1]?.click();
    expect(selected).toHaveBeenLastCalledWith('city');
    fixture.componentRef.setInput('active', 'city');
    fixture.detectChanges();
    expect(active()).toEqual(['false', 'true']);
    buttons[0]?.click();
    expect(selected).toHaveBeenLastCalledWith('plant');
  });
});
