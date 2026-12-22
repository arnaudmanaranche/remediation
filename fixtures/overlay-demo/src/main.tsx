import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Remediation } from 'remediation-overlay';
import { Basics } from './Basics';
import { Dashboard } from './Dashboard';
import { tokenSet } from './tokens';

// `?appearance=dark|light` forces an appearance (default: follow the system).
// `?page=basics` shows the small playground; the default is the realistic dashboard.
const params = new URLSearchParams(location.search);
const requested = params.get('appearance');
const appearance = requested === 'dark' || requested === 'light' ? requested : 'auto';
const Page = params.get('page') === 'basics' ? Basics : Dashboard;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Page />
    <Remediation tokens={tokenSet} appearance={appearance} defaultOpen />
  </StrictMode>
);
