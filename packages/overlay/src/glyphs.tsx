import type { ReactElement } from 'react';

/** Small stroke glyphs standing in for SF Symbols (no font/asset dependency). Decorative: aria-hidden. */
const paths: Record<string, ReactElement> = {
  warning: (
    <>
      <path d="M8 1.7l6.5 11.4a.95.95 0 0 1-.83 1.4H2.33a.95.95 0 0 1-.83-1.4z" fill="currentColor" />
      <path d="M8 6.2v3.3M8 11.7v.1" stroke="#fff" strokeWidth="1.5" strokeLinecap="round" fill="none" />
    </>
  ),
  check: (
    <>
      <circle cx="8" cy="8" r="7" fill="currentColor" />
      <path d="M4.9 8.2l2.1 2.1 4.1-4.3" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </>
  ),
  tick: <path d="M3.5 8.3l3 3 6-6.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />,
  xmark: <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" fill="none" />,
  copy: (
    <>
      <rect x="5.6" y="5.6" width="8" height="8" rx="1.9" stroke="currentColor" strokeWidth="1.4" fill="none" />
      <path d="M10.4 3.6a1.9 1.9 0 0 0-1.9-1.9H3.9A1.9 1.9 0 0 0 2 3.6v4.6a1.9 1.9 0 0 0 1.9 1.9" stroke="currentColor" strokeWidth="1.4" fill="none" strokeLinecap="round" />
    </>
  ),
  arrow: <path d="M3 8h9.2M8.6 4.4L12.2 8l-3.6 3.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />,
};

export function Glyph({ name, size = 14 }: { name: keyof typeof paths; size?: number }): ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      {paths[name]}
    </svg>
  );
}
