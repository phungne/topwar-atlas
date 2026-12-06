export interface IChartSeries {
  id: string;
  label: string;
  color: string;
  data: Array<BASE.TNullableNumber>;
}

export interface ILineChartProps {
  title: string;
  description: string;
  dates: Date[];
  series: IChartSeries[];
  formatDate: (value: Date) => string;
  formatMoney: (value: number) => string;
  unavailable: string;
}
