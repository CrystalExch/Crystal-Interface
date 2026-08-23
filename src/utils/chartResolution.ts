// chart keys are built as `${symbol}MON${resolution}` where resolution is the
// tradingview style code — `1`, `5`, `15`, `60`, `240`, `1D`, `15S` — and NOT
// the interval label the user picked (`5m`, `1h`, `1d`).
//
// live trade handlers used to look that suffix up in a table keyed by interval
// labels, so only the seconds intervals ever matched and every minute, hour and
// day chart silently fell back to 60 second buckets. on an hourly chart that
// means each trade appended a fresh one minute bar onto an hourly series, which
// corrupts the chart and stays corrupt until the next refetch or a page reload.
export const chartResolutionSeconds = (chartKey: string | undefined | null): number => {
  const sel = String(chartKey ?? '').split('MON').pop() || '';
  if (/^\d+S$/i.test(sel)) return parseInt(sel, 10) || 60;
  if (/^\d+$/.test(sel)) return (parseInt(sel, 10) || 1) * 60;
  if (/^\d*D$/i.test(sel)) return (parseInt(sel, 10) || 1) * 86400;
  if (/^\d*W$/i.test(sel)) return (parseInt(sel, 10) || 1) * 604800;
  return 60;
};
