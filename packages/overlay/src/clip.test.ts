import { describe, it, expect, afterEach } from 'vitest';
import { visibleBoxes } from './clip.js';

// jsdom has no layout, so give elements their geometry by hand.
function place(el: Element, box: { left: number; top: number; width: number; height: number }, client?: { w: number; h: number }) {
  el.getBoundingClientRect = () =>
    ({ ...box, x: box.left, y: box.top, right: box.left + box.width, bottom: box.top + box.height, toJSON: () => ({}) }) as DOMRect;
  if (client) {
    Object.defineProperty(el, 'clientWidth', { value: client.w, configurable: true });
    Object.defineProperty(el, 'clientHeight', { value: client.h, configurable: true });
    Object.defineProperty(el, 'clientLeft', { value: 0, configurable: true });
    Object.defineProperty(el, 'clientTop', { value: 0, configurable: true });
  }
}

function mount(html: string): HTMLElement {
  const host = document.createElement('div');
  host.innerHTML = html;
  document.body.appendChild(host);
  return host;
}

afterEach(() => (document.body.innerHTML = ''));

/** A 100x100 scroll box at (0,100); returns it and a child placed relative to it. */
function scrollBox(childStyle = '') {
  const host = mount(`<div id="box" style="overflow:auto"><div id="item" style="${childStyle}"></div></div>`);
  const box = host.querySelector('#box')!;
  const item = host.querySelector('#item')!;
  place(box, { left: 0, top: 100, width: 100, height: 100 }, { w: 100, h: 100 });
  return { host, box, item };
}

describe('visibleBoxes', () => {
  it('returns the element’s own box when nothing clips it', () => {
    const host = mount('<div id="a"></div>');
    const a = host.querySelector('#a')!;
    place(a, { left: 10, top: 20, width: 30, height: 40 });
    expect(visibleBoxes([a])).toEqual([{ left: 10, top: 20, width: 30, height: 40 }]);
  });

  it('drops an element with no size', () => {
    const host = mount('<div id="a"></div>');
    const a = host.querySelector('#a')!;
    place(a, { left: 0, top: 0, width: 0, height: 0 });
    expect(visibleBoxes([a])).toEqual([null]);
  });

  it('keeps an item inside a scroll box, trims one half out of it, and drops one scrolled out entirely', () => {
    const { item } = scrollBox();
    place(item, { left: 0, top: 120, width: 100, height: 40 });
    expect(visibleBoxes([item])[0]).toEqual({ left: 0, top: 120, width: 100, height: 40 });

    place(item, { left: 0, top: 180, width: 100, height: 40 }); // 20px visible, 20px below the box
    expect(visibleBoxes([item])[0]).toEqual({ left: 0, top: 180, width: 100, height: 20 });

    place(item, { left: 0, top: 60, width: 100, height: 30 }); // scrolled out above
    expect(visibleBoxes([item])[0]).toBeNull();
    place(item, { left: 0, top: 260, width: 100, height: 30 }); // scrolled out below
    expect(visibleBoxes([item])[0]).toBeNull();
  });

  it('intersects every clipping ancestor', () => {
    const host = mount('<div id="outer" style="overflow:hidden"><div id="inner" style="overflow:auto"><i id="x"></i></div></div>');
    const [outer, inner, x] = ['#outer', '#inner', '#x'].map((s) => host.querySelector(s)!);
    place(outer, { left: 0, top: 0, width: 100, height: 100 }, { w: 100, h: 100 });
    place(inner, { left: 0, top: 50, width: 100, height: 200 }, { w: 100, h: 200 }); // sticks out the bottom of outer
    place(x, { left: 0, top: 90, width: 100, height: 100 });
    expect(visibleBoxes([x])[0]).toEqual({ left: 0, top: 90, width: 100, height: 10 });
  });

  it('is not clipped by ancestors when position:fixed', () => {
    const { item } = scrollBox('position:fixed');
    place(item, { left: 0, top: 500, width: 20, height: 20 });
    expect(visibleBoxes([item])[0]).toEqual({ left: 0, top: 500, width: 20, height: 20 });
  });

  it('absolute: ignores a non-positioned scroll box, but is clipped once the box is its containing block', () => {
    const free = scrollBox('position:absolute');
    place(free.item, { left: 0, top: 500, width: 20, height: 20 });
    expect(visibleBoxes([free.item])[0]).not.toBeNull(); // box is static: not its containing block

    document.body.innerHTML = '';
    const held = scrollBox('position:absolute');
    (held.box as HTMLElement).style.position = 'relative';
    place(held.item, { left: 0, top: 500, width: 20, height: 20 });
    expect(visibleBoxes([held.item])[0]).toBeNull();
  });

  it('ignores overflow on inline ancestors (their client size is 0)', () => {
    const host = mount('<span id="s" style="overflow:hidden;display:inline"><b id="x"></b></span>');
    const [s, x] = ['#s', '#x'].map((q) => host.querySelector(q)!);
    place(s, { left: 0, top: 0, width: 50, height: 10 }, { w: 0, h: 0 });
    place(x, { left: 5, top: 5, width: 10, height: 10 });
    expect(visibleBoxes([x])[0]).toEqual({ left: 5, top: 5, width: 10, height: 10 });
  });

  describe('containing blocks that are not positioned', () => {
    // A scroll box 100x100 at (0,100) wrapping `item`, which is placed well outside it.
    const boxWith = (boxStyle: string, itemStyle: string) => {
      const host = mount(`<div id="box" style="overflow:hidden;${boxStyle}"><div id="item" style="${itemStyle}"></div></div>`);
      const box = host.querySelector('#box')!;
      const item = host.querySelector('#item')!;
      place(box, { left: 0, top: 100, width: 100, height: 100 }, { w: 100, h: 100 });
      place(item, { left: 0, top: 500, width: 20, height: 20 });
      return item;
    };

    it('fixed: is clipped by a transformed ancestor, which is its containing block, but not by an ordinary one', () => {
      expect(visibleBoxes([boxWith('', 'position:fixed')])[0]).not.toBeNull();
      document.body.innerHTML = '';
      expect(visibleBoxes([boxWith('transform:translateZ(0)', 'position:fixed')])[0]).toBeNull();
    });

    it.each([
      ['transform', 'transform:translateZ(0)'],
      ['perspective', 'perspective:100px'],
      ['filter', 'filter:blur(0)'],
    ])('absolute: a %s ancestor is its containing block even when static, so it clips', (_name, boxStyle) => {
      expect(visibleBoxes([boxWith(boxStyle, 'position:absolute')])[0]).toBeNull();
    });
  });
});
