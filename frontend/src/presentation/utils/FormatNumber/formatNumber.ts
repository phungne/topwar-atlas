export const formatNumber = (
  value: BASE.TNumber,
  formatter: Intl.NumberFormat,
) => {
  if (value === null || value === undefined) {
    return '—';
  }

  return formatter.format(value);
};
