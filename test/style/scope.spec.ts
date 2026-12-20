import { compile } from 'sass';
import { describe, expect, it } from 'vitest';

describe('tour stylesheet scope', () => {
  it('does not style matching elements outside the tour overlay', () => {
    const style = document.createElement('style');
    style.textContent = compile('src/style/style.scss').css;
    const fixture = document.createElement('div');
    fixture.innerHTML = `
      <div id="outside-vjt-tooltip" data-hidden="true"></div>
      <div class="vjt-modal-overlay">
        <div id="inside-vjt-tooltip" data-hidden="true"></div>
      </div>
    `;
    document.head.append(style);
    document.body.append(fixture);

    try {
      const outside = fixture.querySelector('#outside-vjt-tooltip')!;
      const inside = fixture.querySelector('#inside-vjt-tooltip')!;
      expect(getComputedStyle(outside).visibility).not.toBe('hidden');
      expect(getComputedStyle(outside).position).not.toBe('absolute');
      expect(getComputedStyle(inside).visibility).toBe('hidden');
      expect(getComputedStyle(inside).position).toBe('absolute');
    } finally {
      fixture.remove();
      style.remove();
    }
  });
});
