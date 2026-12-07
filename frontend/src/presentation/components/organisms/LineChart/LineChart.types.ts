export interface IChartSeries {
  id: string;
  label: string;
  color: string;
  data: Array<BASE.TNullableNumber>;
  connectPoints?: boolean;
}

export interface ILineChartProps {
  title: string;
  description: string;
  dates: Date[];
  series: IChartSeries[];
  formatDate: (value: Date) => string;
  formatTick: (value: Date) => string;
  formatMoney: (value: number) => string;
  unavailable: string;
  attribution: string;
  chartError: string;
  dataTable: string;
  dateLabel: string;
  estimateLabel: string;
}
