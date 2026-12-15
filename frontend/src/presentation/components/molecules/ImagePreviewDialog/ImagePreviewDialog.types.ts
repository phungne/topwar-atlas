export interface IImagePreviewDialogProps {
  alt: string;
  closeLabel: string;
  downloadLabel: string;
  filename: string;
  open: boolean;
  previewTitle: string;
  src: string;
  onClose: () => void;
}
