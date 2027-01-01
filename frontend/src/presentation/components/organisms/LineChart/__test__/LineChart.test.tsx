import type * as MuiCharts from '@mui/x-charts/LineChart';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LineChart } from '../LineChart';
import type { ILineChartProps } from '../LineChart.types';

const chart = vi.hoisted(() => vi.fn());

vi.mock('@mui/x-charts/LineChart', async (importOriginal) => {
  const { LineChart: Plot } = await importOriginal<typeof MuiCharts>();

  return {
    LineChart: (options: React.ComponentProps<typeof Plot>) => {
      chart(options);

      return <Plot {...options} width={640} />;
    },
  };
});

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
  chartError: 'The chart could not be displayed.',
  dataTable: 'View chart data',
  dateLabel: 'Date',
  estimateLabel: 'Estimated VND',
};

beforeEach(() => {
  chart.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('LineChart', () => {
  it('uses short axis dates while keeping full dates for tooltips', () => {
    render(<LineChart {...props} />);

    const axis = chart.mock.calls[0]?.[0].xAxis[0];

    expect(axis.valueFormatter(firstDate, { location: 'tick' })).toBe('5/12');
    expect(axis.valueFormatter(firstDate, { location: 'tooltip' })).toBe(
      '2026-12-05T20:00:00.000Z',
    );
  });

  it('shows the complete timeline without zoom or navigation buttons', () => {
    render(<LineChart {...props} />);

    expect(chart.mock.lastCall?.[0].xAxis[0].data).toEqual(props.dates);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('renders package series and leaves a gap at missing observations', () => {
    const { container } = render(<LineChart {...props} />);

    const paths = container.querySelectorAll('.MuiLineChart-line');
    expect(paths).toHaveLength(2);
    expect(paths[0]?.getAttribute('d')?.match(/M/g)).toHaveLength(2);
    expect(paths[1]?.getAttribute('d')?.match(/M/g)).toHaveLength(1);
    expect(container.querySelectorAll('.MuiLineChart-mark')).toHaveLength(5);
    expect(screen.getByRole('img', { name: /Price history/ })).toBeVisible();
  });

  it('preserves duplicate timestamps without a vertical connector', () => {
    const { container } = render(
      <LineChart
        {...props}
        dates={[secondDate, secondDate, thirdDate]}
        series={[{ ...alphaSeries, data: [10500, 10600, 10700] }]}
      />,
    );

    expect(container.querySelectorAll('.MuiLineChart-mark')).toHaveLength(3);
    expect(
      container
        .querySelector('.MuiLineChart-line')
        ?.getAttribute('d')
        ?.match(/M/g),
    ).toHaveLength(2);
  });

  it('shows markers alone when cadence is unknown', () => {
    const { container } = render(
      <LineChart
        {...props}
        series={[
          { ...alphaSeries, data: [10500, 10600, null], connectPoints: false },
        ]}
      />,
    );

    expect(container.querySelector('.MuiLineChart-line')).not.toBeVisible();
    expect(container.querySelectorAll('.MuiLineChart-mark')).toHaveLength(2);
  });

  it('provides an accessible table without a vendor link', () => {
    render(<LineChart {...props} />);

    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('View chart data'));
    expect(screen.getByRole('table')).toBeVisible();
    expect(screen.getByText('Unavailable')).toBeVisible();
    expect(screen.getByRole('cell', { name: '10500 VND' })).toBeVisible();
  });

  it('preserves the data alternative if rendering fails and retries fresh data', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    chart.mockImplementation(() => {
      throw new Error('chart initialization failed');
    });

    const { rerender } = render(<LineChart {...props} />);

    expect(screen.getByRole('alert')).toHaveTextContent(props.chartError);
    expect(screen.getByText(props.dataTable)).toBeVisible();
    chart.mockReset();
    rerender(<LineChart {...props} series={[alphaSeries]} />);
    expect(screen.getByRole('img', { name: /Price history/ })).toBeVisible();
  });
});
