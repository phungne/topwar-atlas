import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';

import type { IImagePreviewDialogProps } from './ImagePreviewDialog.types';

export const ImagePreviewDialog = ({
  alt,
  closeLabel,
  downloadLabel,
  filename,
  open,
  previewTitle,
  src,
  onClose,
}: IImagePreviewDialogProps) => (
  <Dialog
    fullWidth
    aria-labelledby="emoji-preview-title"
    className="emoji-preview-dialog"
    maxWidth="md"
    open={open}
    onClose={onClose}
  >
    <DialogTitle id="emoji-preview-title">{previewTitle}</DialogTitle>
    <DialogContent className="emoji-preview-content">
      <img alt={alt} className="emoji-preview-image" src={src} />
    </DialogContent>
    <DialogActions className="emoji-preview-actions">
      <Button color="inherit" onClick={onClose}>
        {closeLabel}
      </Button>
      <Button component="a" download={filename} href={src} variant="contained">
        {downloadLabel}
      </Button>
    </DialogActions>
  </Dialog>
);
