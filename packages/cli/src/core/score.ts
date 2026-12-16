import { ScanResult } from './types';

type Summary = ScanResult['summary'];

/**
 * Health score (0–100, higher is better) from a violation summary, plus the
 * score reachable if ~70% of violations are fixed. Single source of truth for
 * `scan`, `tokens` and any live/watch consumer.
 */
export function calculateHealthScore(result: { summary: Summary }): { current: number; potential: number } {
  const { errors, warnings, infos } = result.summary;

  const raw = (errors * 10) + (warnings * 2) + (infos * 0.5);
  const risk = Math.min(Math.round(Math.log(raw + 1) * 15), 100);
  const current = Math.max(0, 100 - risk);

  // Potential assumes ~70% of violations are fixable
  const fixableRaw = (errors * 10) + (warnings * 1.5) + (infos * 0.3);
  const potentialRisk = Math.min(Math.round(Math.log(fixableRaw * 0.3 + 1) * 15), 100);
  const potential = Math.max(current, Math.max(0, 100 - potentialRisk));

  return { current, potential };
}

export function getHealthLabel(score: number): string {
  if (score >= 90) return 'Excellent';
  if (score >= 70) return 'Good';
  if (score >= 40) return 'Needs work';
  if (score >= 20) return 'Poor';
  return 'Critical';
}
