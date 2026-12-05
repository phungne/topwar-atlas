import { LineChart as MuiLineChart } from '@mui/x-charts/LineChart';

import type { ILineChartProps } from './LineChart.types';

export const LineChart = ({
  title,
  description,
  dates,
  series,
  formatDate,
  formatMoney,
  unavailable,
}: ILineChartProps) => (
  <MuiLineChart
    skipAnimation
    desc={description}
    height={360}
    margin={{ left: 82, right: 12, top: 20, bottom: 24 }}
    series={series.map((entry) => ({
      id: entry.id,
      label: entry.label,
      color: entry.color,
      showMark: dates.length < 13,
      connectNulls: false,
      data: entry.data,
      valueFormatter: (value) =>
        value === null ? unavailable : formatMoney(value),
    }))}
    title={title}
    xAxis={[{ scaleType: 'time', data: dates, valueFormatter: formatDate }]}
    yAxis={[{ valueFormatter: formatMoney }]}
  />
);
