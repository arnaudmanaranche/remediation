import type { CSSProperties, ReactNode } from 'react';

// Every colour, spacing, radius and font-size value in this file is either exactly a design token
// ("ok") or deliberately drifts ("drift"), so you can see what the overlay flags. Comments mark
// which is which. Layout values the overlay does not check (maxWidth, minHeight…) are marked "layout".

const page: CSSProperties = {
  fontFamily: 'system-ui, sans-serif',
  color: '#27272a', // ok: colors.gray800
  background: '#f4f4f5', // ok: colors.gray100
  minHeight: '100vh', // layout
  padding: 32, // ok: spacing.xl
  boxSizing: 'border-box',
};

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section
      style={{
        background: '#ffffff', // ok
        border: '1px solid #e4e4e7', // ok: colors.gray200
        borderRadius: 8, // ok: radius.md
        padding: 24, // ok: spacing.lg
        marginBottom: 24, // ok: spacing.lg
        maxWidth: 520, // layout: not a token property
      }}
    >
      <h2
        style={{
          margin: 0,
          marginBottom: 16, // ok: spacing.md
          fontSize: 24, // ok: typography.lg
        }}
      >
        {title}
      </h2>
      {children}
    </section>
  );
}

/** Uses tokens correctly. */
function PrimaryButton({ children }: { children: ReactNode }) {
  return (
    <button
      style={{
        background: '#2563eb', // ok: colors.primary
        color: '#ffffff', // ok
        border: 'none',
        borderRadius: 4, // ok: radius.sm
        padding: '8px 16px', // ok: spacing.sm / spacing.md
        fontSize: 14, // ok: typography.sm
        cursor: 'pointer',
      }}
    >
      {children}
    </button>
  );
}

/** One digit off the primary colour, and a spacing step that does not exist. */
function BuyButton({ children }: { children: ReactNode }) {
  return (
    <button
      className="buy"
      style={{
        background: '#2563ec', // drift: one digit off colors.primary (#2563eb)
        color: '#ffffff',
        border: 'none',
        borderRadius: 6, // drift: between radius.sm (4) and radius.md (8)
        padding: '10px 20px', // drift: not on the spacing scale
        fontSize: 14, // ok: typography.sm
        cursor: 'pointer',
      }}
    >
      {children}
    </button>
  );
}

/** A completely invented colour. */
function Badge({ children }: { children: ReactNode }) {
  return (
    <span
      style={{
        display: 'inline-block',
        background: '#ff7a00', // drift: not in the palette at all
        color: '#ffffff',
        borderRadius: 4, // ok: radius.sm
        padding: '4px 8px', // ok: spacing.xs / spacing.sm
        fontSize: 13, // drift: typography.sm is 14
      }}
    >
      {children}
    </span>
  );
}

export function Basics() {
  return (
    <main style={page}>
      <Card title="On token">
        <p style={{ marginTop: 0 }}>This card and its button use only design tokens.</p>
        <PrimaryButton>Save</PrimaryButton>
      </Card>

      {/* A long page, to check that the overlay's numbers stay glued to their elements while scrolling. */}
      <div style={{ height: 1000 }} aria-hidden="true" />

      <Card title="Far below the fold">
        <p style={{ marginTop: 0, color: '#6b7280' /* drift: gray500 is #71717a */ }}>Scroll fast: its number should not trail behind.</p>
      </Card>

      <Card title="Drifting">
        <p style={{ marginTop: 0, color: '#6b7280' /* drift: gray500 is #71717a */ }}>
          Open the overlay panel (bottom right) to see what is off and what it should be.
        </p>
        <div style={{ display: 'flex', gap: 12 /* drift: no 12px spacing token */, alignItems: 'center' }}>
          <BuyButton>Buy now</BuyButton>
          <Badge>New</Badge>
        </div>
      </Card>

      {/* A scrollable box inside the page: the overlay cannot rely on the document scrolling for these. */}
      <Card title="Scrollable list">
        <ul id="demo-list" style={{ margin: 0, padding: 0, listStyle: 'none', height: 160, overflow: 'auto', border: '1px solid #e4e4e7' }}>
          {Array.from({ length: 10 }, (_, i) => (
            <li key={i} style={{ height: 40, marginTop: i % 2 ? 13 /* drift: no 13px token */ : 8, paddingLeft: 16 }}>
              Item {i + 1}
            </li>
          ))}
        </ul>
      </Card>
    </main>
  );
}
