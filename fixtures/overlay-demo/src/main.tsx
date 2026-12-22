import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Remediation } from 'remediation-overlay';
import { App } from './App';
import { tokenSet } from './tokens';

// `?appearance=dark|light` forces an appearance (default: follow the system).
const requested = new URLSearchParams(location.search).get('appearance');
const appearance = requested === 'dark' || requested === 'light' ? requested : 'auto';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <Remediation tokens={tokenSet} appearance={appearance} defaultOpen />
  </StrictMode>
);
