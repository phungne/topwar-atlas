import type { IDataTableProps } from './DataTable.types';

export const DataTable = <T,>({
  rows,
  headers,
  renderRow,
  getRowKey,
  getRowClassName,
  label,
  maxHeight = 560,
}: IDataTableProps<T>) => {
  const columns = {
    gridTemplateColumns: `repeat(${headers.length}, minmax(8.5rem, 1fr))`,
  };

  return (
    <div
      aria-label={label}
      className="dashboard-table-scroll"
      role="region"
      style={{ maxHeight }}
      tabIndex={0}
    >
      <table
        className="dashboard-table dashboard-grid-table"
        style={{ minWidth: `${headers.length * 8.5}rem` }}
      >
        <thead className="sticky top-0 z-10">
          <tr style={columns}>
            {headers.map((header) => (
              <th key={header} scope="col">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={getRowKey(row)}
              className={getRowClassName?.(row)}
              style={columns}
            >
              {renderRow(row)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
