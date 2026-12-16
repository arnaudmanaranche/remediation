import type { ReactElement } from 'react';
import { isProduction } from './env.js';

export interface RemediationProps {
  /** Base URL of `remediation live --serve`, e.g. http://127.0.0.1:7421 */
  feedUrl?: string;
  /** Access token printed by `remediation live --serve`. */
  token?: string;
}

/**
 * Dev-only drift overlay. Renders nothing in production builds.
 * (Scaffold: behavior lands in follow-up PRs.)
 */
export function Remediation(_props: RemediationProps): ReactElement | null {
  if (isProduction()) return null;
  return <div data-remediation-overlay="" hidden />;
}
