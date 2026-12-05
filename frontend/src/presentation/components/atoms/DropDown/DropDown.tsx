import MuiTextField from '@mui/material/TextField';

import type { IDropDownProps } from './DropDown.types';

export const DropDown = ({
  accessibleLabel,
  children,
  onValueChange,
  ...props
}: IDropDownProps) => (
  <MuiTextField
    {...props}
    select
    size="small"
    slotProps={{
      select: { native: true, inputProps: { 'aria-label': accessibleLabel } },
    }}
    onChange={(event) => onValueChange(event.target.value)}
  >
    {children}
  </MuiTextField>
);
