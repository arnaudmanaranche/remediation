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

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

function Modal({ onClose }: { onClose: () => void }) {
  const titleId = useId();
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
      <div ref={dialogRef} className="dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} onClick={(e) => e.stopPropagation()} onKeyDown={onKeyDown}>
        <h2 id={titleId}>Refund order A-1042?</h2>
        <p style={{ margin: 0, color: '#71717a' }}>This returns $1,240.00 to Ada Lovelace. It can't be undone.</p>
        <div className="row">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn danger" onClick={onClose}>Refund</button>
        </div>
      </div>
    </div>
  );
}

export function Dashboard() {
  const [tab, setTab] = useState('orders');
  const [menu, setMenu] = useState(false);
  const [modal, setModal] = useState(false);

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
              <button className="btn" onClick={() => setMenu((m) => !m)}>More ▾</button>
              <button className="btn primary" onClick={() => setModal(true)}>Refund…</button>
              {menu && (
                <div className="menu" role="menu">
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
            <div className="tabs" role="tablist">
              {['orders', 'refunds', 'payouts'].map((t) => (
                <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>
                  {t[0].toUpperCase() + t.slice(1)}
                </button>
              ))}
            </div>
            <div className="scroll">
              <table>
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
