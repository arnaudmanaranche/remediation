import { cloneElement, useEffect, useId, useRef, useState, type ReactElement } from 'react';
import './dashboard.css';

const orders = [
  { id: 'A-1042', customer: 'Ada Lovelace', status: 'paid', amount: '$1,240.00', date: 'Dec 14' },
  { id: 'A-1041', customer: 'Alan Turing', status: 'pending', amount: '$320.50', date: 'Dec 14' },
  { id: 'A-1040', customer: 'Grace Hopper', status: 'paid', amount: '$89.00', date: 'Dec 13' },
  { id: 'A-1039', customer: 'Linus Torvalds', status: 'failed', amount: '$2,100.00', date: 'Dec 13' },
  { id: 'A-1038', customer: 'Margaret Hamilton', status: 'paid', amount: '$560.25', date: 'Dec 12' },
  { id: 'A-1037', customer: 'Dennis Ritchie', status: 'pending', amount: '$74.90', date: 'Dec 12' },
  { id: 'A-1036', customer: 'Barbara Liskov', status: 'paid', amount: '$918.00', date: 'Dec 11' },
  { id: 'A-1035', customer: 'Ken Thompson', status: 'paid', amount: '$43.10', date: 'Dec 11' },
] as const;

const refunds = [
  { id: 'R-310', order: 'A-1039', customer: 'Linus Torvalds', reason: 'Duplicate charge', amount: '$2,100.00', date: 'Dec 13' },
  { id: 'R-309', order: 'A-1031', customer: 'Radia Perlman', reason: 'Item not received', amount: '$129.00', date: 'Dec 12' },
  { id: 'R-308', order: 'A-1026', customer: 'Donald Knuth', reason: 'Changed my mind', amount: '$48.40', date: 'Dec 10' },
] as const;

const payouts = [
  { id: 'P-88', status: 'pending', amount: '$12,480.00', arrives: 'Dec 17' },
  { id: 'P-87', status: 'paid', amount: '$9,310.20', arrives: 'Dec 12' },
  { id: 'P-86', status: 'paid', amount: '$11,052.75', arrives: 'Dec 5' },
  { id: 'P-85', status: 'failed', amount: '$7,904.00', arrives: 'Nov 28' },
] as const;

function Kpi({ label, value, delta, down }: { label: string; value: string; delta: string; down?: boolean }) {
  return (
    <div className={`kpi${down ? ' down' : ''}`}>
      <div className="label">{label}</div>
      <div className="value">{value}</div>
      <div className="delta">{delta}</div>
    </div>
  );
}

function Badge({ status }: { status: string }) {
  return <span className={`badge ${status}`}>{status}</span>;
}

function Field({ label, help, error, wide, children }: { label: string; help?: string; error?: boolean; wide?: boolean; children: ReactElement<Record<string, unknown>> }) {
  const id = useId();
  return (
    <div className={`field${error ? ' error' : ''}${wide ? ' wide' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {/* the control gets the id the label points at, and is tied to its help/error text */}
      {cloneElement(children, { id, 'aria-describedby': help ? `${id}-help` : undefined, 'aria-invalid': error || undefined })}
      {help && <div className="help" id={`${id}-help`}>{help}</div>}
    </div>
  );
}

function Bars() {
  const data = [40, 64, 52, 88, 70, 96, 58];
  return (
    <>
      <svg width="100%" height="120" viewBox="0 0 280 120" role="img" aria-label="Revenue by day">
        {data.map((h, i) => (
          <rect key={i} x={i * 40 + 8} y={120 - h} width="24" height={h} rx="4" fill={i === 5 ? '#2563eb' : '#e4e4e7'} />
        ))}
      </svg>
      <div className="legend">
        <span><i className="dot" style={{ background: '#2563eb' }} /> Best day</span>
        <span><i className="dot" style={{ background: '#e4e4e7' }} /> Other days</span>
      </div>
    </>
  );
}

const TABS = ['orders', 'refunds', 'payouts'] as const;
const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

function Modal({ onClose }: { onClose: () => void }) {
  const titleId = useId();
  const descId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  // Same dialog pattern a real app needs: focus moves in, Tab stays in, Escape closes, focus goes back.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    dialogRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus(); // the safe choice (Cancel), not the destructive one
    return () => opener?.focus();
  }, []);
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== 'Tab') return;
    const items = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };
  return (
    <div className="backdrop" onClick={onClose}>
      <div ref={dialogRef} className="dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={descId} onClick={(e) => e.stopPropagation()} onKeyDown={onKeyDown}>
        <h2 id={titleId}>Refund order A-1042?</h2>
        <p id={descId} style={{ margin: 0, color: '#71717a' }}>This returns $1,240.00 to Ada Lovelace. It can't be undone.</p>
        <div className="row">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn danger" onClick={onClose}>Refund</button>
        </div>
      </div>
    </div>
  );
}

export function Dashboard() {
  const [tab, setTab] = useState<(typeof TABS)[number]>('orders');
  // Tabs are one tab stop; the arrow keys (and Home/End) move between them and select as they go.
  const onTabKey = (event: React.KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? TABS.length - 1 : step === undefined ? -1 : (TABS.indexOf(tab) + step + TABS.length) % TABS.length;
    if (next < 0) return;
    event.preventDefault();
    setTab(TABS[next]);
    document.getElementById(`tab-${TABS[next]}`)?.focus();
  };
  const [menu, setMenu] = useState(false);
  const [modal, setModal] = useState(false);
  const menuId = useId();

  return (
    <div className="dash">
      <header className="topbar">
        <span className="logo">Northwind</span>
        <nav className="nav">
          <a className="active" href="#">Overview</a>
          <a href="#">Orders</a>
          <a href="#">Customers</a>
          <a href="#">Reports</a>
        </nav>
        <input className="search" placeholder="Search orders…" aria-label="Search" />
        <div className="avatar">AL</div>
      </header>

      <div className="layout">
        <aside className="sidebar">
          <h3>Workspace</h3>
          <a className="active" href="#">Dashboard</a>
          <a href="#">Orders</a>
          <a href="#">Products</a>
          <a href="#">Customers</a>
          <a href="#">Analytics</a>
          <a href="#">Settings</a>
        </aside>

        <main>
          <div className="head">
            <div>
              <div className="crumbs">Home / Overview</div>
              <h1>Overview</h1>
            </div>
            <div className="actions">
              <button className="btn ghost">Export</button>
              {/* A disclosure, not an ARIA menu: plain links, no arrow-key navigation to promise. */}
              <button className="btn" aria-expanded={menu} aria-controls={menu ? menuId : undefined} onClick={() => setMenu((m) => !m)}>More ▾</button>
              <button className="btn primary" onClick={() => setModal(true)}>Refund…</button>
              {menu && (
                <div className="menu" id={menuId}>
                  <a href="#">Download CSV</a>
                  <a href="#">Schedule report</a>
                  <a href="#">Share link</a>
                </div>
              )}
            </div>
          </div>

          <div className="alert" role="status">
            <strong>Heads up</strong> One payout is delayed by your bank.
          </div>

          <div className="kpis">
            <Kpi label="Revenue" value="$48,210" delta="▲ 12.4%" />
            <Kpi label="Orders" value="1,284" delta="▲ 4.1%" />
            <Kpi label="Refunds" value="23" delta="▼ 8.0%" down />
            <Kpi label="Conversion" value="3.2%" delta="▲ 0.6%" />
          </div>

          <section className="card">
            <header>
              <h2>Revenue this week</h2>
              <button className="btn ghost">View report</button>
            </header>
            <div className="body">
              <Bars />
            </div>
          </section>

          <section className="card">
            <div className="tabs" role="tablist" aria-label="Records" onKeyDown={onTabKey}>
              {TABS.map((t) => (
                <button key={t} role="tab" id={`tab-${t}`} aria-selected={tab === t} tabIndex={tab === t ? 0 : -1} aria-controls="records-panel" className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>
                  {t[0].toUpperCase() + t.slice(1)}
                </button>
              ))}
            </div>
            <div className="scroll" role="tabpanel" id="records-panel" aria-labelledby={`tab-${tab}`}>
              <table>
                {tab === 'orders' && (
                  <>
                    <thead>
                      <tr><th>Order</th><th>Customer</th><th>Status</th><th className="num">Amount</th><th>Date</th></tr>
                    </thead>
                    <tbody>
                      {orders.map((o) => (
                        <tr key={o.id}>
                          <td>{o.id}</td>
                          <td>{o.customer}</td>
                          <td><Badge status={o.status} /></td>
                          <td className="num">{o.amount}</td>
                          <td>{o.date}</td>
                        </tr>
                      ))}
                    </tbody>
                  </>
                )}
                {tab === 'refunds' && (
                  <>
                    <thead>
                      <tr><th>Refund</th><th>Order</th><th>Customer</th><th>Reason</th><th className="num">Amount</th><th>Date</th></tr>
                    </thead>
                    <tbody>
                      {refunds.map((r) => (
                        <tr key={r.id}>
                          <td>{r.id}</td>
                          <td>{r.order}</td>
                          <td>{r.customer}</td>
                          <td>{r.reason}</td>
                          <td className="num">{r.amount}</td>
                          <td>{r.date}</td>
                        </tr>
                      ))}
                    </tbody>
                  </>
                )}
                {tab === 'payouts' && (
                  <>
                    <thead>
                      <tr><th>Payout</th><th>Status</th><th className="num">Amount</th><th>Arrives</th></tr>
                    </thead>
                    <tbody>
                      {payouts.map((p) => (
                        <tr key={p.id}>
                          <td>{p.id}</td>
                          <td><Badge status={p.status} /></td>
                          <td className="num">{p.amount}</td>
                          <td>{p.arrives}</td>
                        </tr>
                      ))}
                    </tbody>
                  </>
                )}
              </table>
            </div>
          </section>

          <section className="card">
            <header><h2>Customer details</h2></header>
            <div className="body">
              <div className="form">
                <Field label="Full name"><input defaultValue="Ada Lovelace" /></Field>
                <Field label="Email" error help="Enter a valid email address"><input defaultValue="ada@" /></Field>
                <Field label="Plan">
                  <select defaultValue="pro"><option value="free">Free</option><option value="pro">Pro</option></select>
                </Field>
                <Field label="Country"><input defaultValue="United Kingdom" /></Field>
                <Field label="Notes" wide help="Visible to your team only"><textarea rows={3} defaultValue="Prefers invoices by email." /></Field>
                <label className="check"><input type="checkbox" defaultChecked /> Send receipts</label>
              </div>
            </div>
          </section>
        </main>
      </div>

      <div className="toast" role="status">Saved · 2 minutes ago</div>
      {modal && <Modal onClose={() => setModal(false)} />}
    </div>
  );
}
