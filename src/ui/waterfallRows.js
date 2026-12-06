// The rows a waterfall draws, as plain data: the opening total, each step with its change and the running total
// after it, then the closing total. Shared by the chart and the table screen readers get in its place.
export function waterfallRows(bridge, startLabel = 'Start', endLabel = 'End') {
  const rows = [{ label: startLabel, kind: 'total', change: null, total: bridge.start }];
  let total = bridge.start;
  for (const step of bridge.steps) {
    total += step.delta;
    rows.push({ label: step.label, kind: Math.abs(step.delta) < 1e-9 ? 'flat' : step.delta > 0 ? 'up' : 'down', change: step.delta, total });
  }
  rows.push({ label: endLabel, kind: 'end', change: null, total: bridge.end });
  return rows;
}
