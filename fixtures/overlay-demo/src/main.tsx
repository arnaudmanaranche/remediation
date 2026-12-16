import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Remediation } from 'remediation-overlay';
import { App } from './App';
import { tokenSet } from './tokens';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <Remediation tokens={tokenSet} defaultOpen />
  </StrictMode>
);
