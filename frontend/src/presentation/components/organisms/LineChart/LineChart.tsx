import type { IChartApi, Time, UTCTimestamp } from 'lightweight-charts';
import { ColorType, createChart, LineSeries } from 'lightweight-charts';
import { useEffect, useRef } from 'react';

import type { ILineChartProps } from './LineChart.types';

const formatChartTime = (time: Time, formatDate: (value: Date) => string) => {
  if (typeof time === 'number') {
    return formatDate(new Date(time * 1000));
  }

  if (typeof time === 'string') {
    return formatDate(new Date(`${time}T00:00:00Z`));
  }

  return formatDate(new Date(Date.UTC(time.year, time.month - 1, time.day)));
};

const buildSegments = (
  dates: Date[],
  data: Array<BASE.TNullableNumber>,
  connectPoints: boolean,
) => {
  const segments: Array<Array<{ time: UTCTimestamp; value: number }>> = [];
  let segment: Array<{ time: UTCTimestamp; value: number }> = [];

  for (const [index, value] of data.entries()) {
    const date = dates[index];

    if (value == null || !date) {
      if (segment.length) {
        segments.push(segment);
        segment = [];
      }

      continue;
    }

    const time = (date.getTime() / 1000) as UTCTimestamp;

    if (!connectPoints) {
      segments.push([{ time, value }]);
      continue;
    }

    const previous = segment.at(-1);

    if (previous && Number(previous.time) >= Number(time)) {
      segments.push(segment);
      segment = [];
    }

    segment.push({ time, value });
  }

  if (segment.length) {
    segments.push(segment);
  }

  return segments;
};

export const LineChart = ({
  title,
  description,
  dates,
  series,
  formatDate,
  formatTick,
  formatMoney,
  unavailable,
  attribution,
  chartError,
  dataTable,
  dateLabel,
  estimateLabel,
}: ILineChartProps) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const container = containerRef.current;

    if (!container) {
      return;
    }

    let chart: IChartApi | null = null;
    let resizeObserver: ResizeObserver | null = null;

    if (errorRef.current) {
      errorRef.current.hidden = true;
    }

    try {
      chart = createChart(container, {
        width: Math.max(container.clientWidth, 1),
        height: 360,
        layout: {
          background: { type: ColorType.Solid, color: '#ffffff' },
          textColor: '#334155',
        },
        grid: {
          vertLines: { color: '#e2e8f0' },
          horzLines: { color: '#e2e8f0' },
        },
        localization: {
          priceFormatter: formatMoney,
          timeFormatter: (time: Time) => formatChartTime(time, formatDate),
        },
        timeScale: {
          timeVisible: true,
          secondsVisible: false,
          tickMarkFormatter: (time: Time) => formatChartTime(time, formatTick),
          tickMarkMaxCharacterLength: 5,
          lockVisibleTimeRangeOnResize: true,
        },
      });

      for (const entry of series) {
        for (const segment of buildSegments(
          dates,
          entry.data,
          entry.connectPoints ?? true,
        )) {
          const line = chart.addSeries(LineSeries, {
            color: entry.color,
            lineWidth: 2,
            lineVisible: segment.length > 1,
            pointMarkersVisible: true,
            pointMarkersRadius: 4,
            priceLineVisible: false,
            lastValueVisible: false,
          });

          line.setData(segment);
        }
      }

      chart.timeScale().fitContent();
      resizeObserver = new ResizeObserver((entries) => {
        const width = entries[0]?.contentRect.width;

        if (width && Number.isFinite(width)) {
          chart?.applyOptions({ width });
        }
      });
      resizeObserver.observe(container);
    } catch {
      if (errorRef.current) {
        errorRef.current.hidden = false;
      }
    }

    return () => {
      resizeObserver?.disconnect();
      chart?.remove();
    };
  }, [dates, formatDate, formatMoney, formatTick, series]);

  return (
    <figure className="min-w-0">
      <div
        ref={containerRef}
        aria-label={`${title}. ${description}`}
        className="h-[360px] min-w-0 w-full"
        role="img"
      />
      <p
        ref={errorRef}
        hidden
        className="mt-2 text-sm text-red-700"
        role="alert"
      >
        {chartError}
      </p>
      <ul aria-label={title} className="mt-3 flex flex-wrap gap-4 text-sm">
        {series.map((entry) => (
          <li key={entry.id} className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="inline-block h-3 w-3 rounded-full"
              style={{ backgroundColor: entry.color }}
            />
            {entry.label}
          </li>
        ))}
      </ul>
      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-medium underline">
          {dataTable}
        </summary>
        <div className="mt-2 max-h-80 overflow-auto">
          <table className="w-full min-w-[24rem] border-collapse text-left text-sm">
            <caption className="sr-only">
              {title}. {description}
            </caption>
            <thead>
              <tr>
                <th className="p-2" scope="col">
                  {title}
                </th>
                <th className="p-2" scope="col">
                  {dateLabel}
                </th>
                <th className="p-2" scope="col">
                  {estimateLabel}
                </th>
              </tr>
            </thead>
            <tbody>
              {series.flatMap((entry) =>
                dates.map((date, index) => {
                  const value = entry.data[index];

                  return (
                    <tr key={`${entry.id}-${date.toISOString()}-${index}`}>
                      <th className="p-2" scope="row">
                        {entry.label}
                      </th>
                      <td className="p-2">{formatDate(date)}</td>
                      <td className="p-2">
                        {value == null ? unavailable : formatMoney(value)}
                      </td>
                    </tr>
                  );
                }),
              )}
            </tbody>
          </table>
        </div>
      </details>
      <p className="mt-3 text-xs text-slate-600">
        {attribution}{' '}
        <a
          className="underline"
          href="https://www.tradingview.com/"
          rel="noreferrer"
        >
          TradingView
        </a>
      </p>
    </figure>
  );
};
