import { LineChart as MuiLineChart } from '@mui/x-charts/LineChart';
import { CatchBoundary } from '@tanstack/react-router';

import type { ILineChartProps } from './LineChart.types';

export const LineChart = ({
  title,
  description,
  dates,
  series,
  formatDate,
  formatTick,
  formatMoney,
  unavailable,
  chartError,
  dataTable,
  dateLabel,
  estimateLabel,
}: ILineChartProps) => {
  // Leave a break between observations at the same instant, without shifting either marker.
  const slots = dates.flatMap((date, index) => {
    const previous = dates[index - 1];
    const point = { date, index };

    return previous && previous >= date
      ? [{ date, index: null }, point]
      : [point];
  });

  return (
    <figure className="min-w-0">
      <CatchBoundary
        errorComponent={() => (
          <p className="mt-2 text-sm text-red-700" role="alert">
            {chartError}
          </p>
        )}
        getResetKey={() => series}
      >
        <div
          aria-label={`${title}. ${description}`}
          className="h-[360px] min-w-0 w-full"
          role="img"
        >
          <MuiLineChart
            hideLegend
            skipAnimation
            grid={{ horizontal: true }}
            height={360}
            margin={{ left: 0 }}
            series={series.map(({ id, label, color, data }) => ({
              id,
              label,
              color,
              data: slots.map(({ index }) =>
                index === null ? null : (data[index] ?? null),
              ),
              connectNulls: false,
              curve: 'linear',
              showMark: true,
              valueFormatter: (value) =>
                value === null ? unavailable : formatMoney(value),
            }))}
            slotProps={{
              lineHighlight: { r: 3.5 },
              mark: { style: { r: '3px', strokeWidth: 1.5 } },
              line: ({ id }) => ({
                style: {
                  display:
                    series.find((entry) => entry.id === id)?.connectPoints ===
                    false
                      ? 'none'
                      : undefined,
                },
              }),
            }}
            xAxis={[
              {
                scaleType: 'time',
                data: slots.map(({ date }) => date),
                valueFormatter: (date: Date, context) =>
                  context.location === 'tick'
                    ? formatTick(date)
                    : formatDate(date),
              },
            ]}
            yAxis={[{ width: 90, valueFormatter: formatMoney }]}
          />
        </div>
      </CatchBoundary>
      <ul aria-label={title} className="mt-3 flex flex-wrap gap-4 text-sm">
        {series.map((entry) => (
          <li key={entry.id} className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="inline-block h-2 w-2 rounded-full"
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
        <div className="dashboard-table-scroll mt-2 max-h-80">
          <table className="dashboard-table min-w-[24rem]">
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
    </figure>
  );
};
