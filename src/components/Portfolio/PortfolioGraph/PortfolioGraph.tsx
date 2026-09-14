import React, { memo, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  TooltipProps,
  XAxis,
  YAxis,
} from 'recharts';
import { Payload } from 'recharts/types/component/DefaultTooltipContent';

import { useSharedContext } from '../../../contexts/SharedContext';
import { formatNumber } from '../../../utils/formatNumber';


import './PortfolioGraph.css';

interface PortfolioGraphProps {
  address: string;
  colorValue: string;
  setColorValue: (color: string) => void;
  isPopup: boolean;
  onPercentageChange: (value: number) => void;
  chartData: ScaledDataPoint[];
  portChartLoading: any;
  chartDays: any;
  setChartDays: any;
  isBlurred: boolean;
  accountAgeDays?: number | null;
}

export interface ScaledDataPoint {
  time: string;
  value: number;
}

export interface GraphHoverReadout {
  valueText: string | null;
  timeText: string;
  x: number;
  minX: number;
  maxX: number;
}

const DOT_LABEL_GAP = 10;

const createHoverReadoutStore = () => {
  let readout: GraphHoverReadout | null = null;
  const listeners = new Set<() => void>();
  return {
    getSnapshot: () => readout,
    publish: (next: GraphHoverReadout | null) => {
      if (
        next === readout ||
        (!!next &&
          !!readout &&
          next.valueText === readout.valueText &&
          next.timeText === readout.timeText &&
          next.x === readout.x)
      ) return;
      readout = next;
      listeners.forEach((listener) => listener());
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
};

const hoverReadoutStores = {
  main: createHoverReadoutStore(),
  popup: createHoverReadoutStore(),
};

type HoverReadoutStore = ReturnType<typeof createHoverReadoutStore>;

export const GraphHoverReadoutView: React.FC<{ store: HoverReadoutStore }> = ({ store }) => {
  const readout = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    () => null,
  );
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !readout) return;
    const wrapper = el.parentElement;
    if (!wrapper) return;

    const half = el.offsetWidth / 2;
    const minLeft = readout.minX + half;
    const maxLeft = readout.maxX - half;
    const left =
      maxLeft < minLeft ? readout.x : Math.min(Math.max(readout.x, minLeft), maxLeft);
    el.style.left = `${left}px`;

    const dot = wrapper.querySelector('.recharts-active-dot');
    if (!dot) return;
    const wrapperBox = wrapper.getBoundingClientRect();
    const dotBox = dot.getBoundingClientRect();
    const dotY = dotBox.y + dotBox.height / 2 - wrapperBox.y;
    const height = el.offsetHeight;
    const above = dotY - height - DOT_LABEL_GAP;
    const top = above < 0 ? dotY + DOT_LABEL_GAP : above;
    el.style.top = `${Math.min(top, wrapperBox.height - height)}px`;
  });

  if (!readout) return null;
  return (
    <span ref={ref} className="graph-hover-readout" style={{ left: `${readout.x}px` }}>
      {readout.valueText && <span className="graph-hover-value">{readout.valueText}</span>}
      <span className="graph-hover-time">{readout.timeText}</span>
    </span>
  );
};

interface CustomTooltipProps extends TooltipProps<number, string> {
  chartDays: number;
  isBlurred: boolean;
}

const formatTooltipTime = (label: string, chartDays: number): string => {
  const [date, hour] = String(label).split(' ');
  if (chartDays === 1) return `${hour}:00`;
  if (chartDays <= 14) return `${date} ${hour}:00`;
  return date;
};

const CustomTooltip: React.FC<CustomTooltipProps> = ({
  active,
  payload,
  label,
  chartDays,
  isBlurred,
}) => {
  if (!active || !payload || !payload.length) return null;

  const formattedTime = formatTooltipTime(label, chartDays);

  return (
    <div
      style={{
        background: 'none',
        border: 'none',
      }}
    >
      {!isBlurred && <p
        style={{
          color: '#ffffff80',
          fontSize: '12px',
          fontWeight: '300',
          margin: 0,
        }}
      >
        $
        {typeof payload[0]?.value === 'number'
          ? formatNumber(payload[0].value)
          : '0'}
      </p>}
      <p
        style={{
          color: '#ffffff80',
          fontSize: '12px',
          fontWeight: '300',
          margin: '0 0 -2px 0',
        }}
      >
        {formattedTime}
      </p>
    </div>
  );
};

interface TooltipReaderProps extends TooltipProps<number, string> {
  chartDays: number;
  isBlurred: boolean;
  store: HoverReadoutStore;
}

const TooltipReader: React.FC<TooltipReaderProps> = ({
  active,
  payload,
  label,
  chartDays,
  isBlurred,
  coordinate,
  viewBox,
  store,
}) => {
  const value =
    active && payload && payload.length && typeof payload[0]?.value === 'number'
      ? payload[0].value
      : null;
  const timeText = value === null ? '' : formatTooltipTime(label, chartDays);
  const valueText = value === null || isBlurred ? null : `$${formatNumber(value)}`;
  const x = typeof coordinate?.x === 'number' ? coordinate.x : 0;
  const boxLeft = typeof viewBox?.x === 'number' ? viewBox.x : 0;
  const boxWidth = typeof viewBox?.width === 'number' ? viewBox.width : 0;

  useLayoutEffect(() => {
    store.publish(
      value === null
        ? null
        : { valueText, timeText, x, minX: boxLeft, maxX: boxLeft + boxWidth },
    );
  }, [value, valueText, timeText, x, boxLeft, boxWidth, store]);

  useEffect(() => () => store.publish(null), [store]);

  return null;
};

const PortfolioGraph: React.FC<PortfolioGraphProps> = memo(
  ({
    address,
    colorValue,
    setColorValue,
    isPopup,
    onPercentageChange,
    chartData,
    portChartLoading,
    chartDays,
    setChartDays,
    isBlurred,
    accountAgeDays = null,
  }) => {
    const { setHigh, setLow, setDays, setTimeRange } = useSharedContext();
    const rangeLocked = (days: number) =>
      accountAgeDays != null && days > 1 && accountAgeDays < days;
    const lockedTitle = (days: number) => {
      const age = Math.max(0, Math.floor(Number(accountAgeDays ?? 0)));
      const plural = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;
      return `${plural(days)} required. You've had ${age < 1 ? 'less than a day' : plural(age)}`;
    };
    const gradientId = `colorValue-${isPopup ? 'popup' : 'main'}`;
    const hoverReadoutStore = hoverReadoutStores[isPopup ? 'popup' : 'main'];
    const pinReadout = true;

    const formatXAxisTick = (timeStr: string): string => {
      const [date, hour] = timeStr.split(' ');
      const [, month, day] = date.split('-');

      if (chartDays === 1) return `${hour}:00`;
      if (chartDays < 7) return `${month}/${day} ${hour}:00`;
      return `${month}/${day}`;
    };

    const calculateXAxisInterval = (totalPoints = chartData.length): number => {
      if (chartDays === 1) {
        return Math.max(0, Math.ceil(totalPoints / 24) - 1);
      }

      switch (chartDays) {
        case 7:
          return Math.floor(7 * 1736 / window.innerWidth);
        case 14:
          return Math.floor(7 * 1736 / window.innerWidth);
        case 30:
          return Math.floor(4 * 1736 / window.innerWidth);
        default:
          return Math.floor(7 * 1736 / window.innerWidth);
      }
    };

    const timeButtonsRef = useRef<(HTMLButtonElement | null)[]>([]);
    const indicatorRef = useRef<HTMLDivElement>(null);

    const updateIndicator = () => {
      const activeButton = timeButtonsRef.current.find((btn) =>
        btn?.classList.contains('active'),
      );
      if (activeButton && indicatorRef.current) {
        indicatorRef.current.style.width = `${activeButton.offsetWidth - 2}px`;
        indicatorRef.current.style.left = `${activeButton.offsetLeft + 1}px`;
      }
    };

    useEffect(() => {
      updateIndicator();
      window.addEventListener('resize', updateIndicator);
      return () => window.removeEventListener('resize', updateIndicator);
    }, [chartDays, portChartLoading]);

    useEffect(() => {
      if (chartData?.length > 0) {
        const firstValue = chartData[0].value;
        const lastValue = chartData[chartData.length - 1].value;
        const change =
          firstValue !== 0 ? ((lastValue - firstValue) / firstValue) * 100 : ((lastValue - 1) / 1) * 100;
        onPercentageChange?.(change);
        setColorValue?.(change >= 0 ? 'rgb(67, 254, 154)' : 'rgb(235, 112, 112)');
        // high/low are a trailing 24h window regardless of the visible range,
        // matching their "24h High / 24h Low" labels on the stats panel
        const cutoff = Date.now() - 24 * 60 * 60 * 1000;
        const dayPoints = chartData.filter((d: any) => {
          const [datePart, hourPart] = String(d.time || '').split(' ');
          // labels are local time, so parse without a zone suffix
          const ts = Date.parse(`${datePart}T${(hourPart || '00').padStart(2, '0')}:00:00`);
          return isNaN(ts) ? true : ts >= cutoff;
        });
        const windowPoints = dayPoints.length > 0 ? dayPoints : chartData;
        setHigh(Math.max(...windowPoints.map((d) => d.value)) || 0);
        setLow(Math.min(...windowPoints.map((d) => d.value)) || 0);
      }
    }, [chartData]);

    if (!address || !chartData.length) {
      const startDate = new Date();
      const stepHours =
        chartDays === 1 ? 1 : chartDays === 7 ? 3 : chartDays === 14 ? 6 : 15;
      let dateRange: any[] = [];
      const totalSteps = Math.ceil((chartDays * 24) / stepHours);

      for (let i = totalSteps - 1; i >= 0; i--) {
        const date = new Date(
          startDate.getTime() - i * stepHours * 60 * 60 * 1000,
        );
        dateRange.push({
          time: `${date.toISOString().split('T')[0]} ${date.toISOString().split('T')[1].substring(0, 2)}`,
          value: 0,
        });
      }
      const emptyData = dateRange;
      return (
        <div className="portfolio-graph-container">
          <div className="chart-days-dropdown">
            {[
              { value: 1, label: '24H' },
              { value: 7, label: '7D' },
              { value: 14, label: '14D' },
              { value: 30, label: '30D' },
            ].map((option, index) => (
              <button
                key={option.value}
                ref={(el) => (timeButtonsRef.current[index] = el)}
                className={`time-period-button ${chartDays === option.value ? 'active' : ''} ${rangeLocked(option.value) ? 'locked' : ''}`}
                aria-disabled={rangeLocked(option.value)}
                data-tooltip={rangeLocked(option.value) ? lockedTitle(option.value) : undefined}
                onClick={() => {
                  if (rangeLocked(option.value)) return;
                  setChartDays(option.value);
                  setDays(option.value);
                  setTimeRange(option.label);
                }}
              >
                {option.label}
              </button>
            ))}
            <div ref={indicatorRef} className="time-period-sliding-indicator" />
          </div>
          <EmptyGraph
            data={emptyData}
            gradientId={gradientId}
            isPopup={isPopup}
            formatXAxisTick={formatXAxisTick}
            calculateXAxisInterval={calculateXAxisInterval}
          />
        </div>
      );
    }
    return (
      <div className="portfolio-graph-container">
        <div className="chart-days-dropdown" style={isPopup ? { top: '-25px' } : {}}>
          {[
            { value: 1, label: '24H' },
            { value: 7, label: '7D' },
            { value: 14, label: '14D' },
            { value: 30, label: '30D' },
          ].map((option, index) => (
            <button
              key={option.value}
              ref={(el) => (timeButtonsRef.current[index] = el)}
              className={`time-period-button ${chartDays === option.value ? 'active' : ''} ${rangeLocked(option.value) ? 'locked' : ''}`}
              aria-disabled={rangeLocked(option.value)}
              data-tooltip={rangeLocked(option.value) ? lockedTitle(option.value) : undefined}
              onClick={() => {
                if (rangeLocked(option.value)) return;
                setChartDays(option.value);
                setDays(option.value);
                setTimeRange(option.label);
              }}
            >
              {option.label}
            </button>
          ))}
          <div ref={indicatorRef} className="time-period-sliding-indicator" />
        </div>
        <div className="graph-wrapper">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={chartData} onMouseLeave={() => hoverReadoutStore.publish(null)}>
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={colorValue} stopOpacity={0.3} />
                  <stop offset="100%" stopColor={colorValue} stopOpacity={0} />
                </linearGradient>
              </defs>
              {!isPopup && (
                <rect
                  x="2%"
                  y="-5%"
                  width="93%"
                  height="93%"
                  fill="none"
                  className="grid-background"
                />
              )}
              <CartesianGrid
                stroke="transparent"
                strokeDasharray="0"
                horizontal={false}
                vertical={false}
              />
              <XAxis
                dataKey="time"
                axisLine={false}
                tickLine={false}
                interval={calculateXAxisInterval()}
                tickFormatter={formatXAxisTick}
                style={{
                  fontSize: '11px',
                  fill: '#636e72',
                  display: isPopup ? 'none' : 'block',
                }}
                padding={{ left: 10 }}
              />
              <YAxis
                domain={['auto', 'auto']}
                axisLine={false}
                tickLine={false}
                tickFormatter={(value) => `$${formatNumber(value)}`}
                style={{ fontSize: '11px', fill: '#636e72' }}
                orientation="right"
                width={isPopup ? 20 : undefined}
                tick={isPopup ? false : true}
              />

              <Tooltip
                cursor={{ stroke: '#ffffff20', strokeWidth: 1 }}
                wrapperStyle={pinReadout ? { display: 'none' } : undefined}
                content={({ active, payload, label, coordinate, viewBox }) =>
                  pinReadout ? (
                    <TooltipReader
                      active={active}
                      payload={payload as Payload<number, string>[]}
                      label={label}
                      chartDays={chartDays}
                      isBlurred={isBlurred}
                      coordinate={coordinate}
                      viewBox={viewBox}
                      store={hoverReadoutStore}
                    />
                  ) : (
                    <CustomTooltip
                      active={active}
                      payload={payload as Payload<number, string>[]}
                      label={label}
                      chartDays={chartDays}
                      isBlurred={isBlurred}
                    />
                  )
                }
              />
              <Area
                type="monotone"
                dataKey="value"
                stroke="none"
                fill={`url(#${gradientId})`}
                animationDuration={1000}
              />
              <Line
                type="monotone"
                dataKey="value"
                stroke={colorValue}
                strokeWidth={2}
                dot={{ r: 0 }}
                activeDot={{
                  r: 4,
                  stroke: colorValue,
                  strokeWidth: 2,
                  fill: '#16171c',
                }}
                animationDuration={1000}
              />
            </ComposedChart>
          </ResponsiveContainer>
          {pinReadout && <GraphHoverReadoutView store={hoverReadoutStore} />}
        </div>
        {isBlurred && !isPopup && <div className="graph-blurred"></div>}
      </div>
    );
  },
);

const EmptyGraph: React.FC<{
  data: { time: string; value: number }[];
  gradientId: string;
  isPopup: boolean;
  formatXAxisTick: (timeStr: string) => string;
  calculateXAxisInterval: (totalPoints: number) => number;
}> = memo(
  ({ data, gradientId, isPopup, formatXAxisTick, calculateXAxisInterval }) => (
    <div className="graph-wrapper">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="rgb(67, 254, 154)" stopOpacity={0.3} />
              <stop offset="100%" stopColor="rgb(67, 254, 154)" stopOpacity={0} />
            </linearGradient>
          </defs>
          {!isPopup && (
            <rect
              x="2%"
              y="-5%"
              width="90%"
              height="93%"
              fill="none"
              className="grid-background"
            />
          )}
          <CartesianGrid
            stroke="transparent"
            strokeDasharray="0"
            horizontal={false}
            vertical={false}
          />
          <XAxis
            dataKey="time"
            axisLine={false}
            tickLine={false}
            interval={calculateXAxisInterval(data.length)}
            tickFormatter={formatXAxisTick}
            style={{
              fontSize: '10px',
              fill: '#636e72',
              display: isPopup ? 'none' : 'block',
            }}
            padding={{ left: 10 }}
          />
          <YAxis
            domain={[0, 100]}
            axisLine={false}
            tickLine={false}
            tickFormatter={(value) => `$${formatNumber(value)}`}
            style={{ fontSize: '10px', fill: '#636e72' }}
            tickMargin={10}
            orientation="right"
          />

          <Area
            type="monotone"
            dataKey="value"
            stroke="none"
            fill={`url(#${gradientId})`}
            animationDuration={1000}
          />
          <Line
            type="monotone"
            dataKey="value"
            stroke="rgb(67, 254, 154)"
            strokeWidth={2}
            dot={{ r: 0 }}
            activeDot={{
              r: 4,
              stroke: 'rgb(67, 254, 154)',
              strokeWidth: 2,
              fill: '#16171c',
            }}
            animationDuration={1000}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  ),
);

export default PortfolioGraph;
