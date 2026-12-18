import { describe, it, expect, afterEach, afterAll } from 'vitest';
import { scanDocument, scanElement, fixPrompt, groupDrifts, describeElement, driftSignature, OVERLAY_ATTR, placesBeyond, type Drift } from './scan.js';
import { tokensFromConfig } from './tokens.js';
import { createUaDefaults } from './ua-defaults.js';

const tokens = tokensFromConfig({
  '#2563eb': 'colors.primary',
  '#ffffff': 'colors.white',
  '8px': 'spacing.sm',
  '16px': 'spacing.md',
  '24px': 'spacing.lg',
  '14px': 'typography.sm',
  '4px': 'radius.sm',
});

function mount(html: string): HTMLElement {
  const host = document.createElement('div');
  host.innerHTML = html;
  document.body.appendChild(host);
  return host;
}
const ua = createUaDefaults();
const issues = (el: Element) => scanElement(el, tokens, window, ua);
const props = (el: Element) => issues(el).map((i) => i.property);

afterEach(() => (document.body.innerHTML = ''));
afterAll(() => ua.dispose());

describe('scanElement', () => {
  it('accepts values that are exactly tokens', () => {
    const host = mount(`<p style="color:#2563eb;background-color:#fff;padding:16px;margin-top:24px;border-radius:4px;font-size:14px">x</p>`);
    expect(issues(host.firstElementChild!)).toEqual([]);
  });

  it('flags an off-token colour with the nearest token', () => {
    const host = mount(`<p style="color:#2563ec">x</p>`);
    const [issue] = issues(host.firstElementChild!);
    expect(issue).toMatchObject({ property: 'color', value: '#2563ec', nearest: { name: 'colors.primary', value: '#2563eb' } });
  });

  it('still suggests the nearest token for a colour that is nowhere near one', () => {
    const host = mount(`<p style="color:#ff00ff">x</p>`);
    expect(issues(host.firstElementChild!)[0]).toMatchObject({ property: 'color', value: '#ff00ff', nearest: { name: 'colors.primary', value: '#2563eb' } }); // #ff00ff is 240 from the blue, 255 from white
  });

  it('flags off-scale spacing and suggests the closest step', () => {
    const host = mount(`<div style="padding-left:17px">x</div>`);
    expect(issues(host.firstElementChild!)).toEqual([
      { property: 'padding-left', value: '17px', nearest: { name: 'spacing.md', value: '16px' } },
    ]);
  });

  it('flags radius and font-size', () => {
    const host = mount(`<div style="border-radius:5px;font-size:15px">x</div>`);
    expect(props(host.firstElementChild!).sort()).toEqual(['border-radius', 'font-size'].sort());
  });

  it('reports one border-radius for a uniform radius, and per corner only when the corners differ', () => {
    const uniform = mount(`<div style="border-radius:5px">x</div>`);
    expect(issues(uniform.firstElementChild!)).toEqual([
      { property: 'border-radius', value: '5px', nearest: { name: 'radius.sm', value: '4px' } },
    ]);
    const mixed = mount(`<div style="border-radius:5px 5px 9px 9px">x</div>`);
    expect(props(mixed.firstElementChild!).sort()).toEqual(['border-bottom-right-radius', 'border-top-left-radius']);
  });

  it('matches a negative margin by its size and keeps the sign in the suggestion', () => {
    const host = mount(`<div style="margin-top:-9px">x</div>`);
    expect(issues(host.firstElementChild!)).toEqual([
      { property: 'margin-top', value: '-9px', nearest: { name: 'spacing.sm', value: '-8px' } },
    ]);
    expect(issues(mount(`<div style="margin-top:-8px">x</div>`).firstElementChild!)).toEqual([]); // exactly a token, pulled the other way
  });

  it('takes a negative token as written, and still mirrors the positive ones', () => {
    const signed = tokensFromConfig({ '-4px': 'spacing.pull', '8px': 'spacing.sm' });
    const scan = (style: string) => scanElement(mount(`<div style="${style}">x</div>`).firstElementChild!, signed, window, ua);
    expect(scan('margin-top:-4px')).toEqual([]); // exactly the negative token (not "mirrored" to +4)
    expect(scan('margin-top:-8px')).toEqual([]); // the positive token pulled the other way
    expect(scan('margin-top:-7px')).toEqual([{ property: 'margin-top', value: '-7px', nearest: { name: 'spacing.sm', value: '-8px' } }]);
  });

  it('ignores zero, auto, transparent and unrelated values', () => {
    const host = mount(`<div style="padding:0;margin-top:auto;background-color:transparent">x</div>`);
    expect(issues(host.firstElementChild!)).toEqual([]);
  });

  it('does not report horizontal margins (auto margins resolve to layout-dependent px)', () => {
    const host = mount(`<div style="margin-left:13px;margin-right:13px">x</div>`);
    expect(issues(host.firstElementChild!)).toEqual([]);
    const v = mount(`<div style="margin-top:13px">x</div>`);
    expect(props(v.firstElementChild!)).toEqual(['margin-top']);
  });

  it('reports border colour only when there is a visible border', () => {
    const none = mount(`<div style="border-color:#ff0000">x</div>`);
    expect(props(none.firstElementChild!)).not.toContain('border-color');
    const some = mount(`<div style="border:1px solid #ff0000">x</div>`);
    expect(props(some.firstElementChild!)).toContain('border-color');
  });

  it('reports a font-size/colour once, on the element that sets it, not on every descendant', () => {
    const host = mount(`<div style="font-size:15px;color:#ff00ff"><span>child</span></div>`);
    const parent = host.firstElementChild!;
    expect(props(parent)).toEqual(expect.arrayContaining(['font-size', 'color']));
    // jsdom may or may not inherit; either way the child must not repeat the parent's value
    expect(props(parent.firstElementChild!)).not.toContain('font-size');
    expect(props(parent.firstElementChild!)).not.toContain('color');
  });
});

describe('scanDocument', () => {
  it('returns drifting elements only, with labels', () => {
    mount(`<div><button class="cta primary" style="padding:17px">ok</button><p style="padding:16px">fine</p></div>`);
    const drifts = scanDocument(tokens);
    expect(drifts).toHaveLength(1);
    expect(drifts[0].label).toBe('button.cta');
    expect(drifts[0].issues.length).toBe(4); // padding top/right/bottom/left
  });

  it('skips the overlay itself and svg internals', () => {
    mount(`<div ${OVERLAY_ATTR}=""><i style="padding:17px"></i></div><svg><path style="padding:17px"/></svg>`);
    expect(scanDocument(tokens)).toEqual([]);
  });
});

describe('describeElement / fixPrompt', () => {
  it('labels by tag and first class', () => {
    const host = mount(`<section class="hero big"></section><b></b>`);
    expect(describeElement(host.children[0])).toBe('section.hero');
    expect(describeElement(host.children[1])).toBe('b');
  });

  it('builds an agent prompt naming the component and the replacements', () => {
    const host = mount(`<div style="padding-left:17px">x</div>`);
    const element = host.firstElementChild!;
    const prompt = fixPrompt(groupDrifts([{ element, label: 'div', component: 'Card', issues: issues(element) }])[0]);
    expect(prompt).toContain('`Card` component');
    expect(prompt).toContain('`padding-left`: `17px` is not a design token; use `spacing.md` (16px)');
  });
});

describe('browser defaults are not drift', () => {
  it('ignores native margins, heading sizes, link colour and button padding', () => {
    const host = mount(`<h2>t</h2><p>p</p><a href="#">l</a><ul><li>i</li></ul><button>b</button>`);
    for (const el of Array.from(host.children)) expect(issues(el), el.tagName).toEqual([]);
  });

  it('still flags an author override of a default', () => {
    const host = mount(`<p style="margin-bottom:13px">p</p>`);
    expect(props(host.firstElementChild!)).toEqual(['margin-bottom']);
  });
});

describe('semi-transparent colours', () => {
  it('reports a token colour used with transparency, which is not the token', () => {
    const host = mount(`<div style="background-color:rgba(37, 99, 235, 0.5)">x</div>`);
    expect(props(host.firstElementChild!)).toContain('background-color');
  });
});

describe('a token set without colours', () => {
  it('says nothing about colours instead of flagging every one', () => {
    const noColors = tokensFromConfig({ '16px': 'spacing.md' });
    const host = mount(`<div style="background-color:#ff00ff;color:#00ff00;border:1px solid #123456">x</div>`);
    expect(scanElement(host.firstElementChild!, noColors).map((i) => i.property)).toEqual([]);
  });
});

describe('borders on each side', () => {
  it('reports an off-token colour on a side other than the top', () => {
    const host = mount(`<div style="border-left:2px solid #ff00ff">x</div>`);
    expect(issues(host.firstElementChild!).map((i) => [i.property, i.value])).toEqual([['border-color', '#ff00ff']]);
  });

  it('reports one border-color when every visible side shares a colour, per side when they differ', () => {
    const same = mount(`<div style="border:1px solid #ff00ff">x</div>`);
    expect(props(same.firstElementChild!).filter((p) => p.startsWith('border'))).toEqual(['border-color']);
    const mixed = mount(`<div style="border-top:1px solid #ff00ff;border-bottom:1px solid #00ffff">x</div>`);
    expect(props(mixed.firstElementChild!).filter((p) => p.startsWith('border'))).toEqual(['border-top-color', 'border-bottom-color']);
  });

  it('ignores a border colour on a side that has no visible border', () => {
    const host = mount(`<div style="border-top:1px solid #ffffff;border-left-color:#ff00ff">x</div>`);
    expect(props(host.firstElementChild!)).not.toContain('border-left-color');
  });
});

describe('page-level styles', () => {
  it('scans <html> and <body>, so an off-token page background is reported', () => {
    document.body.style.backgroundColor = '#ff00ff';
    try {
      const drifts = scanDocument(tokens);
      expect(drifts.find((d) => d.element === document.body)?.issues.map((i) => i.property)).toEqual(['background-color']);
    } finally {
      document.body.style.backgroundColor = '';
    }
  });

  it('does not report the browser defaults of <body> (its 8px margin)', () => {
    const drifts = scanDocument(tokens);
    expect(drifts.find((d) => d.element === document.body)).toBeUndefined();
  });
});

describe('component names from the React fiber', () => {
  const nameOf = (type: unknown): string | undefined => {
    const host = mount(`<p style="padding:17px">x</p>`);
    const el = host.firstElementChild as unknown as Record<string, unknown>;
    el.__reactFiber$test = { type: 'p', return: { type, return: null } };
    return scanDocument(tokens).find((d) => d.element === (el as unknown as Element))?.component;
  };
  function Plain() {}
  function renderFn() {}

  it('reads a function component name', () => {
    expect(nameOf(Plain)).toBe('Plain');
  });

  it('reads the name of a forwardRef wrapper from its render function', () => {
    expect(nameOf({ $$typeof: Symbol.for('react.forward_ref'), render: renderFn })).toBe('renderFn');
  });

  it('reads the name of a memo wrapper from the component it wraps, including forwardRef inside memo', () => {
    expect(nameOf({ $$typeof: Symbol.for('react.memo'), type: Plain })).toBe('Plain');
    expect(nameOf({ $$typeof: Symbol.for('react.memo'), type: { $$typeof: Symbol.for('react.forward_ref'), render: renderFn } })).toBe('renderFn');
  });

  it('prefers a displayName', () => {
    expect(nameOf({ $$typeof: Symbol.for('react.forward_ref'), render: renderFn, displayName: 'Fancy' })).toBe('Fancy');
  });
});

describe('driftSignature', () => {
  it('is stable for an unchanged page', () => {
    mount(`<p style="padding:17px">x</p>`);
    expect(driftSignature(scanDocument(tokens))).toBe(driftSignature(scanDocument(tokens)));
  });

  it('changes when the same drift moves to a replaced element', () => {
    const host = mount(`<p style="padding:17px">x</p>`);
    const before = driftSignature(scanDocument(tokens));
    host.innerHTML = `<p style="padding:17px">x</p>`; // new element, identical drift
    expect(driftSignature(scanDocument(tokens))).not.toBe(before);
  });

  it('changes when the suggested token changes', () => {
    mount(`<p style="padding:17px">x</p>`);
    const a = driftSignature(scanDocument(tokensFromConfig({ '16px': 'spacing.md' })));
    const b = driftSignature(scanDocument(tokensFromConfig({ '18px': 'spacing.alt' })));
    expect(a).not.toBe(b);
  });
});

describe('native form controls', () => {
  it.each(['checkbox', 'radio'])('does not report the browser-default margin of an unstyled %s input', (type) => {
    const host = mount(`<input type="${type}">`);
    expect(props(host.firstElementChild!)).not.toContain('margin-top');
    expect(props(host.firstElementChild!)).not.toContain('margin-bottom');
  });

  it('still reports an author margin on a checkbox', () => {
    const host = mount(`<input type="checkbox" style="margin-top:13px">`);
    expect(props(host.firstElementChild!)).toContain('margin-top');
  });
});

describe('UA defaults per input type', () => {
  it('builds the pristine element with the same type, and caches each type separately', () => {
    const defaults = createUaDefaults(document);
    defaults.get('div', 16); // creates the hidden frame
    const frames = document.querySelectorAll<HTMLIFrameElement>(`iframe[${OVERLAY_ATTR}]`);
    const frame = frames[frames.length - 1]; // the one this instance just created
    const built: string[] = [];
    const real = frame.contentDocument!.createElement.bind(frame.contentDocument!);
    frame.contentDocument!.createElement = ((name: string) => {
      const el = real(name);
      built.push(name);
      return el;
    }) as typeof document.createElement;

    const text = defaults.get('input', 16);
    const checkbox = defaults.get('input', 16, 'checkbox');
    defaults.get('input', 16, 'checkbox'); // cached
    expect(built).toEqual(['input', 'input']); // text once, checkbox once
    expect(checkbox).not.toBe(text);
    defaults.dispose();
  });
});

describe('translucent tokens', () => {
  it('does not flag a colour that is exactly a translucent token, and does flag a different alpha', () => {
    const translucent = tokensFromConfig({ 'rgba(0, 0, 0, 0.1)': 'colors.shadow' });
    const host = mount('<div style="background-color:rgba(0, 0, 0, 0.1)">x</div><div style="background-color:rgba(0, 0, 0, 0.5)">y</div>');
    const [same, other] = Array.from(host.children);
    expect(scanElement(same, translucent, window, ua)).toEqual([]);
    const issue = scanElement(other, translucent, window, ua)[0];
    expect(issue.nearest?.name).toBe('colors.shadow'); // suggests the translucent token, not plain black
    expect(issue.nearest?.value).toBe('rgba(0, 0, 0, 0.1)');
  });
});

describe('groupDrifts', () => {
  const drift = (html: string, component?: string): Drift => {
    const host = mount(html);
    const element = host.firstElementChild!;
    return { element, label: describeElement(element), component, issues: issues(element) };
  };

  it('merges elements with identical issues into one finding and counts who is affected', () => {
    const groups = groupDrifts([
      drift('<li class="item" style="padding-left:17px"></li>', 'Row'),
      drift('<p style="color:#ff00ff"></p>', 'Card'),
      drift('<li class="item" style="padding-left:17px"></li>', 'Row'),
      drift('<li class="item" style="padding-left:17px"></li>', 'Other'),
    ]);
    expect(groups).toHaveLength(2); // ordered by first appearance
    expect(groups[0].drifts).toHaveLength(3);
    expect(groups[0].affected).toEqual([{ name: 'Row', count: 2 }, { name: 'Other', count: 1 }]);
    expect(groups[1].drifts).toHaveLength(1);
  });

  it('does not merge when a value differs or there is an extra issue', () => {
    const groups = groupDrifts([
      drift('<div style="padding-left:17px"></div>'),
      drift('<div style="padding-left:19px"></div>'), // different value
      drift('<div style="padding-left:17px;color:#ff00ff"></div>'), // extra issue
    ]);
    expect(groups).toHaveLength(3);
  });

  it('does not merge findings whose property and value match but whose nearest token differs', () => {
    // The same drifted value can point at different fixes (e.g. a different token set per theme), and a
    // group gets ONE fix prompt, so they must stay apart. Only `nearest.name` differs here.
    const [first] = [drift('<div style="padding-left:17px"></div>')];
    const [issue] = first.issues;
    expect(issue.nearest).toBeDefined();
    const withNearest = (name: string): Drift => {
      const element = mount('<div style="padding-left:17px"></div>').firstElementChild!;
      return { element, label: describeElement(element), issues: [{ ...issue, nearest: { ...issue.nearest!, name } }] };
    };
    expect(groupDrifts([withNearest('spacing.md'), withNearest('spacing.lg')])).toHaveLength(2);
    expect(groupDrifts([withNearest('spacing.md'), withNearest('spacing.md')])).toHaveLength(1); // same nearest still merges
  });

  it('labels members by element when there is no component, and writes one prompt for the whole group', () => {
    const [group] = groupDrifts([
      drift('<li class="item" style="padding-left:17px"></li>'),
      drift('<li class="item" style="padding-left:17px"></li>'),
    ]);
    expect(group.affected).toEqual([{ name: 'li.item', count: 2 }]);
    const prompt = fixPrompt(group);
    expect(prompt).toContain('2 places: `li.item` ×2');
    expect(prompt).toContain('Apply the same change to each of them');
    expect(prompt).toContain('`padding-left`: `17px` is not a design token; use `spacing.md` (16px)');
  });

  it('says "and N more" in places, not in distinct names, in the prompt', () => {
    // Seven names with two elements each: six are listed, one name is hidden, but it stands for two places.
    const members = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].flatMap((c) =>
      // distinct elements per component, so the group is described by component names, not by element labels
      Array.from({ length: 2 }, () => drift(`<li class="a-${c}" style="padding-left:17px"></li>`, c))
    );
    const [group] = groupDrifts(members);
    expect(group.drifts).toHaveLength(14);
    expect(group.affected).toHaveLength(7);
    expect(placesBeyond(group.affected, 6)).toBe(2);
    const prompt = fixPrompt(group);
    expect(prompt).toContain('14 places:');
    expect(prompt).toContain(', and 2 more'); // one hidden name = two places, not "1 more"
    expect(prompt).not.toContain(', and 1 more');
  });

  it('says how many components the prompt leaves out when it names only the first three', () => {
    const same = ['A', 'B', 'C', 'D', 'E'].map((c) => drift('<li class="a" style="padding-left:17px"></li>', c));
    const [group] = groupDrifts(same);
    expect(fixPrompt(group)).toContain('in `A`, `B`, `C`, and 2 more components');
    const [four] = groupDrifts(same.slice(0, 4));
    expect(fixPrompt(four)).toContain('in `A`, `B`, `C`, and 1 more component.');
    const [three] = groupDrifts(same.slice(0, 3));
    expect(fixPrompt(three)).not.toContain('more component'); // nothing left out, nothing to say
  });
});

describe('groupDrifts with many members', () => {
  it('counts a large finding quickly and keeps the order: most frequent first, ties in first-seen order', () => {
    const el = () => document.createElement('i');
    const issues = [{ property: 'padding-left', value: '17px', nearest: null } as never];
    const drifts = Array.from({ length: 40000 }, (_, i) => ({ element: el(), label: `li.n${i % 20000}`, component: `C${i % 4}`, issues }) as never);
    const started = performance.now();
    const [group] = groupDrifts(drifts);
    expect(performance.now() - started).toBeLessThan(500);
    expect(group.affected.map((a) => a.name)).toEqual(['C0', 'C1', 'C2', 'C3']); // all 20000, ties: first seen
    expect(group.labels).toHaveLength(20000);
    expect(group.labels[0]).toEqual({ name: 'li.n0', count: 2 });
  });
});
