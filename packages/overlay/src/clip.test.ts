import { describe, it, expect, afterEach } from 'vitest';
import { visibleBoxes, pinnedFlags, occludedFlags } from './clip.js';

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
  it('gives no box to an element that is not painted, but keeps one for a visible child of a hidden parent', () => {
    const host = mount('<div id="p" style="visibility:hidden"><div id="h"></div><div id="v" style="visibility:visible"></div></div>');
    const [h, v] = [host.querySelector('#h')!, host.querySelector('#v')!];
    place(host.querySelector('#p')!, { left: 0, top: 0, width: 50, height: 50 });
    place(h, { left: 0, top: 0, width: 20, height: 20 });
    place(v, { left: 0, top: 20, width: 20, height: 20 });
    expect(visibleBoxes([h, v])).toEqual([null, { left: 0, top: 20, width: 20, height: 20 }]);
  });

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
    // x is 150x100 at (0,20). Each ancestor trims a different edge, so skipping either one changes the result:
    place(outer, { left: 0, top: 0, width: 100, height: 100 }, { w: 100, h: 100 }); // trims the right (to 100) and bottom (to 100)
    place(inner, { left: 30, top: 0, width: 200, height: 60 }, { w: 200, h: 60 }); // trims the left (to 30) and bottom (to 60)
    place(x, { left: 0, top: 20, width: 150, height: 100 });
    // left 30 (inner), right 100 (outer), bottom 60 (inner, tighter than outer's 100)
    expect(visibleBoxes([x])[0]).toEqual({ left: 30, top: 20, width: 70, height: 40 });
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

  it('gives no box to something fully transparent, itself or through an ancestor, but keeps a partly transparent one', () => {
    const host = mount(`
      <div id="gone" style="opacity:0"><i id="inside"></i></div>
      <div id="faded" style="opacity:0.4"><i id="shown"></i></div>
      <div id="own"></div>`);
    host.querySelector<HTMLElement>('#own')!.style.opacity = '0';
    const [inside, shown, own] = ['#inside', '#shown', '#own'].map((s) => host.querySelector(s)!);
    for (const el of [inside, shown, own]) place(el, { left: 0, top: 0, width: 10, height: 10 });
    expect(visibleBoxes([inside, shown, own])).toEqual([null, { left: 0, top: 0, width: 10, height: 10 }, null]);
  });

  it('clips to a paint-contained ancestor even though it is not an overflow box', () => {
    const outside = (style: string) => {
      const host = mount(`<div id="box" style="${style}"><div id="item"></div></div>`);
      place(host.querySelector('#box')!, { left: 0, top: 100, width: 100, height: 100 }, { w: 100, h: 100 });
      const item = host.querySelector('#item')!;
      place(item, { left: 0, top: 500, width: 20, height: 20 }); // well below the box
      return visibleBoxes([item])[0];
    };
    expect(outside('')).not.toBeNull(); // an ordinary box does not clip what spills out of it
    document.body.innerHTML = '';
    expect(outside('contain:paint')).toBeNull();
    document.body.innerHTML = '';
    expect(outside('contain:content')).toBeNull(); // content = layout paint style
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

  describe('an absolute wrapper inside a static clipping ancestor', () => {
    it('is not clipped by it when its containing block is further up (the browser does not clip it either)', () => {
      // Verified in Chrome: a static overflow:hidden parent does not clip an absolutely positioned
      // descendant whose containing block is above it, nor anything inside that descendant.
      const host = mount(`
        <div id="cb" style="position:relative">
          <div id="clip" style="overflow:hidden">
            <div id="wrapper" style="position:absolute"><i id="target"></i></div>
          </div>
        </div>`);
      const [clip, target] = ['#clip', '#target'].map((s) => host.querySelector(s)!);
      place(clip, { left: 0, top: 0, width: 100, height: 100 }, { w: 100, h: 100 });
      place(target, { left: 20, top: 150, width: 30, height: 30 }); // below the clip's bottom edge
      expect(visibleBoxes([target])[0]).toEqual({ left: 20, top: 150, width: 30, height: 30 });
    });
  });

  describe('what can ever be on screen', () => {
    const define = (target: object, prop: string, value: number) => Object.defineProperty(target, prop, { value, configurable: true });
    const layout = (pageW: number, pageH: number, scrollY = 0) => {
      define(document.documentElement, 'scrollWidth', pageW);
      define(document.documentElement, 'scrollHeight', pageH);
      define(window, 'innerWidth', 1000);
      define(window, 'innerHeight', 600);
      define(window, 'scrollX', 0);
      define(window, 'scrollY', scrollY);
    };
    afterEach(() => {
      for (const prop of ['scrollWidth', 'scrollHeight']) delete (document.documentElement as unknown as Record<string, unknown>)[prop];
      for (const prop of ['scrollX', 'scrollY']) delete (window as unknown as Record<string, unknown>)[prop];
      define(window, 'innerWidth', 1024);
      define(window, 'innerHeight', 768);
    });
    const at = (box: Box, style = '') => {
      const host = mount(`<div id="a" style="${style}"></div>`);
      const a = host.querySelector('#a')!;
      place(a, box);
      return a;
    };
    type Box = { left: number; top: number; width: number; height: number };

    it('keeps content below the fold, which scrolling reveals', () => {
      layout(1000, 3000);
      const a = at({ left: 10, top: 2500, width: 100, height: 40 });
      expect(visibleBoxes([a])[0]).toEqual({ left: 10, top: 2500, width: 100, height: 40 });
    });

    it('drops an off-canvas element that can never be scrolled into view, and trims one hanging off the page edge', () => {
      layout(1000, 3000);
      expect(visibleBoxes([at({ left: -500, top: 100, width: 300, height: 40 })])[0]).toBeNull(); // drawer parked off the left
      document.body.innerHTML = '';
      expect(visibleBoxes([at({ left: -50, top: 100, width: 150, height: 40 })])[0]).toEqual({ left: 0, top: 100, width: 100, height: 40 });
      document.body.innerHTML = '';
      expect(visibleBoxes([at({ left: 10, top: 5000, width: 100, height: 40 })])[0]).toBeNull(); // past the end of the page
    });

    it('measures the page from where it is scrolled to', () => {
      layout(1000, 3000, 500); // scrolled 500px: the page top is at -500 in viewport coordinates
      expect(visibleBoxes([at({ left: 10, top: -400, width: 100, height: 40 })])[0]).not.toBeNull(); // 100px into the page
      document.body.innerHTML = '';
      expect(visibleBoxes([at({ left: 10, top: -700, width: 100, height: 40 })])[0]).toBeNull(); // above the page
    });

    it('limits a fixed element to the window instead', () => {
      layout(1000, 3000);
      expect(visibleBoxes([at({ left: 10, top: 2500, width: 100, height: 40 }, 'position:fixed')])[0]).toBeNull(); // not in the window
      document.body.innerHTML = '';
      expect(visibleBoxes([at({ left: 950, top: 10, width: 100, height: 40 }, 'position:fixed')])[0]).toEqual({ left: 950, top: 10, width: 50, height: 40 });
    });
  });
});

describe('pinnedFlags', () => {
  it('flags fixed and sticky elements and anything inside them, not ordinary ones', () => {
    const host = mount(`
      <div id="plain"><i id="a"></i></div>
      <header id="bar" style="position:sticky"><i id="b"></i></header>
      <div id="toast" style="position:fixed"></div>
      <div style="position:relative"><i id="c"></i></div>`);
    const q = (s: string) => host.querySelector(s)!;
    expect(pinnedFlags([q('#a'), q('#b'), q('#bar'), q('#toast'), q('#c')])).toEqual([false, true, true, true, false]);
  });
});

describe('pinnedFlags and fixed containing blocks', () => {
  it('does not pin a fixed element whose ancestor is transformed, filtered, or paint-contained: it scrolls with that ancestor', () => {
    const host = mount(`
      <div style="transform:translateZ(0)"><i id="t" style="position:fixed"></i></div>
      <div style="filter:blur(0px)"><section><i id="f" style="position:fixed"></i></section></div>
      <div style="contain:paint"><i id="c" style="position:fixed"></i></div>
      <div style="will-change:transform"><i id="w" style="position:fixed"></i></div>
      <div style="translate:10px 0"><i id="tr" style="position:fixed"></i></div>
      <div style="rotate:5deg"><i id="ro" style="position:fixed"></i></div>
      <div style="scale:1.1"><i id="sc" style="position:fixed"></i></div>
      <div style="container-type:size"><i id="cq" style="position:fixed"></i></div>
      <div><i id="plain" style="position:fixed"></i></div>`);
    const q = (s: string) => host.querySelector(s)!;
    expect(pinnedFlags(['#t', '#f', '#c', '#w', '#tr', '#ro', '#sc', '#cq', '#plain'].map(q))).toEqual([
      false, false, false, false, false, false, false, false, true,
    ]);
  });

  it('does not treat will-change: transform-origin (or another lookalike name) as a containing block', () => {
    const host = mount(`
      <div style="will-change:transform-origin"><i id="a" style="position:fixed"></i></div>
      <div style="will-change:opacity, transform"><i id="b" style="position:fixed"></i></div>`);
    expect(pinnedFlags(['#a', '#b'].map((s) => host.querySelector(s)!))).toEqual([true, false]);
  });

  it('still pins what is inside a truly fixed bar even when the bar has its own transform', () => {
    const host = mount('<header style="position:fixed;transform:translateZ(0)"><i id="in"></i></header>');
    expect(pinnedFlags([host.querySelector('#in')!])).toEqual([true]);
  });
});

describe('occludedFlags', () => {
  const box = { left: 10, top: 10, width: 20, height: 20 };
  const ignore = '[data-remediation-overlay]';
  afterEach(() => {
    delete (document as { elementsFromPoint?: unknown }).elementsFromPoint;
  });
  const stackAt = (stack: Element[]) => {
    (document as unknown as { elementsFromPoint: (x: number, y: number) => Element[] }).elementsFromPoint = () => stack;
  };

  it('is covered by an unrelated element on top (modal backdrop), not by itself, a descendant or an ancestor', () => {
    const host = mount('<section id="a"><b id="child"></b></section><div id="backdrop"></div>');
    const [a, child, backdrop] = ['#a', '#child', '#backdrop'].map((s) => host.querySelector(s)!);

    stackAt([backdrop, a]);
    expect(occludedFlags([a], [box], ignore)).toEqual([true]);
    stackAt([a]);
    expect(occludedFlags([a], [box], ignore)).toEqual([false]);
    stackAt([child, a]);
    expect(occludedFlags([a], [box], ignore)).toEqual([false]); // descendant on top
    stackAt([host, a]);
    expect(occludedFlags([a], [box], ignore)).toEqual([false]); // ancestor on top (e.g. pointer-events: none)
  });

  it('is not covered by something fully transparent on top, itself or through an ancestor', () => {
    const host = mount('<p id="a"></p><div id="ghost" style="opacity:0"></div><div id="wrap" style="opacity:0"><i id="inner"></i></div><div id="solid"></div>');
    const [a, ghost, inner, solid] = ['#a', '#ghost', '#inner', '#solid'].map((s) => host.querySelector(s)!);
    stackAt([ghost, a]);
    expect(occludedFlags([a], [box], ignore)).toEqual([false]);
    stackAt([inner, a]);
    expect(occludedFlags([a], [box], ignore)).toEqual([false]);
    stackAt([ghost, solid, a]);
    expect(occludedFlags([a], [box], ignore)).toEqual([true]); // a real cover below the ghost still counts
  });

  it('is not covered when it peeks out from behind something: any uncovered probe point counts as visible', () => {
    const host = mount('<p id="a"></p><div id="modal"></div>');
    const [a, modal] = ['#a', '#modal'].map((s) => host.querySelector(s)!);
    // the modal covers everything left of x=25; the element spans x 10..110 and is visible past that
    (document as unknown as { elementsFromPoint: (x: number, y: number) => Element[] }).elementsFromPoint = (x) => (x < 25 ? [modal, a] : [a]);
    expect(occludedFlags([a], [{ left: 10, top: 10, width: 100, height: 30 }], ignore)).toEqual([false]); // centre is uncovered
    // a thin sliver visible only at the far right: centre is covered, the right-hand probes are not
    (document as unknown as { elementsFromPoint: (x: number, y: number) => Element[] }).elementsFromPoint = (x) => (x < 100 ? [modal, a] : [a]);
    expect(occludedFlags([a], [{ left: 10, top: 10, width: 100, height: 30 }], ignore)).toEqual([false]);
    // covered everywhere: occluded
    (document as unknown as { elementsFromPoint: (x: number, y: number) => Element[] }).elementsFromPoint = () => [modal, a];
    expect(occludedFlags([a], [{ left: 10, top: 10, width: 100, height: 30 }], ignore)).toEqual([true]);
  });

  describe('a visible sliver between the probe points', () => {
    const rectOf = (el: Element, left: number, top: number, right: number, bottom: number) => {
      el.getBoundingClientRect = () => ({ x: left, y: top, left, top, right, bottom, width: right - left, height: bottom - top, toJSON: () => ({}) }) as DOMRect;
    };
    // Element spans x 10..110, so the probes fall at x = 20, 60 and 100; two panels cover it, leaving [gapStart, 62).
    const setup = (rightPanelLeft: number) => {
      const host = mount('<p id="a"></p><div id="left"></div><div id="right"></div>');
      const [a, left, right] = ['#a', '#left', '#right'].map((s) => host.querySelector(s)!);
      rectOf(left, 0, 0, 61, 200);
      rectOf(right, rightPanelLeft, 0, 300, 200);
      (document as unknown as { elementsFromPoint: (x: number, y: number) => Element[] }).elementsFromPoint = (x) => (x <= 61 ? [left, a] : [right, a]);
      return a;
    };
    const wide = [{ left: 10, top: 10, width: 100, height: 30 }];

    it('is still visible: the covers\' rectangles leave a gap no probe landed in', () => {
      expect(occludedFlags([setup(65)], wide, ignore)).toEqual([false]); // x 61..65 shows through
    });

    it('is occluded when the covers meet, however many panels it takes', () => {
      expect(occludedFlags([setup(61)], wide, ignore)).toEqual([true]);
    });

    it('relies on the probes alone when a cover\'s rect does not contain the probe it was found at (e.g. a pseudo-element backdrop)', () => {
      const host = mount('<p id="a"></p><div id="modal"></div>');
      const [a, modal] = ['#a', '#modal'].map((s) => host.querySelector(s)!);
      rectOf(modal, 500, 500, 510, 510); // the painted backdrop is not where the element's own box is
      (document as unknown as { elementsFromPoint: (x: number, y: number) => Element[] }).elementsFromPoint = () => [modal, a];
      expect(occludedFlags([a], wide, ignore)).toEqual([true]);
    });
  });

  it('ignores the overlay’s own elements when looking for what is on top', () => {
    const host = mount('<p id="a"></p><div id="ours" data-remediation-overlay=""></div>');
    const [a, ours] = ['#a', '#ours'].map((s) => host.querySelector(s)!);
    stackAt([ours, a]);
    expect(occludedFlags([a], [box], ignore)).toEqual([false]);
  });

  it('tests the on-screen part of an element that straddles the viewport edge', () => {
    const host = mount('<p id="a"></p><div id="other"></div>');
    const [a, other] = ['#a', '#other'].map((s) => host.querySelector(s)!);
    const probed: [number, number][] = [];
    (document as unknown as { elementsFromPoint: (x: number, y: number) => Element[] }).elementsFromPoint = (x, y) => {
      probed.push([x, y]);
      return [other, a];
    };
    // 100px tall box whose top 60px is above the viewport: only its bottom 40px is on screen
    expect(occludedFlags([a], [{ left: 10, top: -60, width: 20, height: 100 }], ignore)).toEqual([true]);
    expect(probed[0]).toEqual([20, 20]); // centre of the on-screen part (y 0..40), tried first
    expect(probed.length).toBe(9); // covered at the centre, so the rest of the 3x3 grid follows
    expect(probed.every(([x, y]) => x >= 10 && x <= 30 && y >= 0 && y <= 40)).toBe(true); // never off-screen
  });

  it('cannot tell for an element entirely off-screen, for no box, or without elementsFromPoint', () => {
    const host = mount('<p id="a"></p><div id="other"></div>');
    const [a, other] = ['#a', '#other'].map((s) => host.querySelector(s)!);
    stackAt([other]);
    expect(occludedFlags([a], [{ left: -500, top: 10, width: 20, height: 20 }], ignore)).toEqual([false]);
    expect(occludedFlags([a], [{ left: 10, top: 5000, width: 20, height: 20 }], ignore)).toEqual([false]);
    expect(occludedFlags([a], [null], ignore)).toEqual([false]);
    delete (document as { elementsFromPoint?: unknown }).elementsFromPoint;
    expect(occludedFlags([a], [box], ignore)).toEqual([false]);
  });
});
