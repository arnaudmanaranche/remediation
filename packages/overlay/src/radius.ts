/**
 * Grow a computed corner radius by `by` px so an outline drawn `by` px outside an element stays
 * concentric with its corner. A corner's radius may be elliptical (`6px 12px`: horizontal then
 * vertical), so every component grows; percentages become `calc(<pct> + <by>px)`.
 */
export function growRadius(value: string, by: number): string {
  const parts = value.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '0';
  return parts
    .map((part) => {
      const px = /^(\d*\.?\d+)px$/.exec(part);
      if (px) return `${parseFloat(px[1]) + by}px`;
      if (/^\d*\.?\d+%$/.test(part)) return `calc(${part} + ${by}px)`;
      return part; // an unexpected keyword or function: leave it alone
    })
    .join(' ');
}
