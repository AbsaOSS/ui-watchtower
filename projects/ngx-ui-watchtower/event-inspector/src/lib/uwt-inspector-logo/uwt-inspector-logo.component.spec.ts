import { readFileSync } from 'node:fs';
import { TestBed } from '@angular/core/testing';
import { UwtInspectorLogoComponent } from './uwt-inspector-logo.component';

describe('UwtInspectorLogoComponent', () => {
  /** Each part of a drawing: what it is, and its attributes, but for ids. */
  const parts = (svg: Element) =>
    [
      ...svg.querySelectorAll('stop, linearGradient, radialGradient, [d], [r]')
    ].map((part) => [
      part.tagName,
      ...part
        .getAttributeNames()
        .filter((name) => name !== 'id' && !name.startsWith('_ng'))
        .sort()
        .map((name) => [
          name,
          part.getAttribute(name)?.replace('#uwt-inspector-logo-', '#')
        ])
    ]);

  it("should draw the logo's mark as its file does", () => {
    const file = new DOMParser().parseFromString(
      readFileSync('assets/logo/logo-mark.svg', 'utf8'),
      'image/svg+xml'
    );
    const fixture = TestBed.createComponent(UwtInspectorLogoComponent);
    const drawn = parts(fixture.nativeElement);

    expect(drawn).toEqual(parts(file.documentElement));
    expect(drawn.length).toBeGreaterThan(0);
  });
});
