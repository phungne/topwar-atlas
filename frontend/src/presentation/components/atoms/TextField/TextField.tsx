import InputAdornment from '@mui/material/InputAdornment';
import MuiTextField from '@mui/material/TextField';

import type { ITextFieldProps } from './TextField.types';

export const TextField = ({
  accessibleLabel,
  maxLength,
  startAdornment,
  step,
  ...props
}: ITextFieldProps) => (
  <MuiTextField
    {...props}
    size="small"
    slotProps={{
      htmlInput: { 'aria-label': accessibleLabel, maxLength, step },
      ...(startAdornment && {
        input: {
          startAdornment: (
            <InputAdornment position="start">{startAdornment}</InputAdornment>
          ),
        },
      }),
    }}
  />
);
