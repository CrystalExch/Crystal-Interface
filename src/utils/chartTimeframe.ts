const STORAGE_KEY = 'crystal_chart_timeframe';

export const CHART_RESOLUTIONS = ['1', '5', '15', '60', '240', '1D'];

export const DEFAULT_CHART_RESOLUTION = '5';

export const isSupportedChartResolution = (value: string | null | undefined): boolean =>
  !!value && CHART_RESOLUTIONS.includes(value);

export const readChartResolution = (): string => {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return isSupportedChartResolution(saved) ? (saved as string) : DEFAULT_CHART_RESOLUTION;
  } catch {
    return DEFAULT_CHART_RESOLUTION;
  }
};

export const writeChartResolution = (interval: string) => {
  try {
    if (isSupportedChartResolution(interval)) {
      localStorage.setItem(STORAGE_KEY, interval);
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {}
};
