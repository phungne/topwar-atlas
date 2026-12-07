import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LineChart } from '../LineChart';
import type { ILineChartProps } from '../LineChart.types';

const chartMocks = vi.hoisted(() => {
  const setData = vi.fn();
  const addSeries = vi.fn(() => ({ setData }));
  const applyOptions = vi.fn();
  const fitContent = vi.fn();
  const remove = vi.fn();
  const chart = {
    addSeries,
    applyOptions,
    remove,
    timeScale: () => ({ applyOptions, fitContent }),
  };
  const createChart = vi.fn<
    (
      container: HTMLElement,
      options: {
        localization: { timeFormatter: (time: number) => string };
        timeScale: { tickMarkFormatter: (time: number) => string };
      },
    ) => typeof chart
  >(() => chart);

  return {
    addSeries,
    applyOptions,
    createChart,
    fitContent,
    remove,
    setData,
  };
});

vi.mock('lightweight-charts', () => ({
  ColorType: { Solid: 'solid' },
  LineSeries: 'line',
  createChart: chartMocks.createChart,
}));

const firstDate = new Date('2026-12-05T20:00:00Z');
const secondDate = new Date('2026-12-06T20:00:00Z');
const thirdDate = new Date('2026-12-07T20:00:00Z');
const alphaSeries = {
  id: 'alpha',
  label: 'Alpha',
  color: '#057979',
  data: [10500, null, 11000],
};
const props: ILineChartProps = {
  title: 'Price history',
  description: 'Seven days · USD',
  dates: [firstDate, secondDate, thirdDate],
  series: [
    alphaSeries,
    {
      id: 'beta',
      label: 'Beta',
      color: '#bd480f',
      data: [12000, 12500, 13000],
    },
  ],
  formatDate: (date) => date.toISOString(),
  formatTick: (date: Date) => `${date.getUTCDate()}/${date.getUTCMonth() + 1}`,
  formatMoney: (value) => `${value} VND`,
  unavailable: 'Unavailable',
  attribution:
    'TradingView Lightweight Charts™ Copyright (c) 2025 TradingView, Inc.',
  chartError: 'The chart could not be displayed.',
  dataTable: 'View chart data',
  dateLabel: 'Date',
  estimateLabel: 'Estimated VND',
};

let observerInstances: Array<{
  callback: ResizeObserverCallback;
  disconnect: ReturnType<typeof vi.fn>;
}> = [];

beforeEach(() => {
  vi.clearAllMocks();
  observerInstances = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      private readonly callback: ResizeObserverCallback;
      disconnect = vi.fn();

      constructor(callback: ResizeObserverCallback) {
        this.callback = callback;
        observerInstances.push({
          callback: this.callback,
          disconnect: this.disconnect,
        });
      }

      observe() {}
      unobserve() {}
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('LineChart', () => {
  it('uses short axis dates while preserving detailed dates for the chart', () => {
    render(<LineChart {...props} />);

    const options = chartMocks.createChart.mock.calls[0]?.[1];
    expect(
      options?.timeScale.tickMarkFormatter(firstDate.getTime() / 1000),
    ).toBe('5/12');
    expect(
      options?.localization.timeFormatter(firstDate.getTime() / 1000),
    ).toBe('2026-12-05T20:00:00.000Z');
  });

  it('renders multiple package series and breaks lines at missing observations', () => {
    render(<LineChart {...props} />);

    expect(chartMocks.addSeries).toHaveBeenCalledTimes(3);
    expect(chartMocks.addSeries).toHaveBeenNthCalledWith(
      1,
      'line',
      expect.objectContaining({
        lineVisible: false,
        pointMarkersVisible: true,
      }),
    );
    expect(chartMocks.addSeries).toHaveBeenNthCalledWith(
      3,
      'line',
      expect.objectContaining({ lineVisible: true, pointMarkersVisible: true }),
    );
    expect(chartMocks.setData).toHaveBeenNthCalledWith(1, [
      { time: firstDate.getTime() / 1000, value: 10500 },
    ]);
    expect(chartMocks.setData).toHaveBeenNthCalledWith(2, [
      { time: thirdDate.getTime() / 1000, value: 11000 },
    ]);
    expect(chartMocks.setData).toHaveBeenNthCalledWith(
      3,
      props.dates.map((date, index) => ({
        time: date.getTime() / 1000,
        value: props.series[1]?.data[index],
      })),
    );
    expect(screen.getByRole('img', { name: /Price history/ })).toBeVisible();
    expect(screen.getAllByText('Alpha')).toHaveLength(4);
    expect(screen.getAllByText('Beta')).toHaveLength(4);
  });

  it('preserves duplicate timestamps as visible isolated observations', () => {
    const duplicate = new Date('2026-12-06T20:00:00Z');

    render(
      <LineChart
        {...props}
        dates={[duplicate, duplicate, new Date('2026-12-07T20:00:00Z')]}
        series={[{ ...alphaSeries, data: [10500, 10600, 10700] }]}
      />,
    );

    expect(chartMocks.addSeries).toHaveBeenCalledTimes(2);
    expect(chartMocks.setData).toHaveBeenNthCalledWith(1, [
      { time: duplicate.getTime() / 1000, value: 10500 },
    ]);
    expect(chartMocks.setData).toHaveBeenNthCalledWith(2, [
      { time: duplicate.getTime() / 1000, value: 10600 },
      { time: new Date('2026-12-07T20:00:00Z').getTime() / 1000, value: 10700 },
    ]);
  });

  it('renders observations as isolated points when cadence is unknown', () => {
    render(
      <LineChart
        {...props}
        series={[
          {
            ...alphaSeries,
            data: [10500, 10600, null],
            connectPoints: false,
          },
        ]}
      />,
    );

    expect(chartMocks.addSeries).toHaveBeenCalledTimes(2);
    expect(chartMocks.setData).toHaveBeenNthCalledWith(1, [
      { time: firstDate.getTime() / 1000, value: 10500 },
    ]);
    expect(chartMocks.setData).toHaveBeenNthCalledWith(2, [
      { time: secondDate.getTime() / 1000, value: 10600 },
    ]);
  });

  it('provides an accessible textual alternative and visible attribution', async () => {
    render(<LineChart {...props} />);

    expect(screen.getByRole('link', { name: 'TradingView' })).toHaveAttribute(
      'href',
      'https://www.tradingview.com/',
    );
    expect(screen.getByText(props.attribution)).toBeVisible();
    fireEvent.click(screen.getByText('View chart data'));
    expect(screen.getByRole('table')).toBeVisible();
    expect(screen.getAllByText('Unavailable')).toHaveLength(1);
    expect(screen.getByText('10500 VND')).toBeVisible();
  });

  it('surfaces chart initialization errors without removing the data alternative', () => {
    chartMocks.createChart.mockImplementationOnce(() => {
      throw new Error('chart initialization failed');
    });

    render(<LineChart {...props} />);

    expect(screen.getByRole('alert')).toHaveTextContent(props.chartError);
    expect(screen.getByText(props.dataTable)).toBeVisible();
    expect(screen.getByRole('link', { name: 'TradingView' })).toBeVisible();
  });

  it('cleans up chart and resize observation, and resizes with its container', () => {
    const { unmount } = render(<LineChart {...props} />);

    expect(observerInstances).toHaveLength(1);
    observerInstances[0]?.callback(
      [
        {
          contentRect: { width: 640 },
        } as ResizeObserverEntry,
      ],
      {} as ResizeObserver,
    );
    expect(chartMocks.applyOptions).toHaveBeenCalledWith({ width: 640 });

    unmount();
    expect(observerInstances[0]?.disconnect).toHaveBeenCalledOnce();
    expect(chartMocks.remove).toHaveBeenCalledOnce();
  });
});
