import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import CardMedia from '@mui/material/CardMedia';

import type { IEmojiCardProps } from './EmojiCard.types';

export const EmojiCard = ({
  alt,
  filename,
  previewLabel,
  src,
  onSelect,
}: IEmojiCardProps) => (
  <Card className="emoji-gallery-card" component="article" elevation={0}>
    <CardActionArea
      aria-label={previewLabel}
      className="emoji-gallery-card-action"
      onClick={onSelect}
    >
      <CardMedia
        alt={alt}
        className="emoji-gallery-card-image"
        component="img"
        image={src}
      />
      <span className="emoji-gallery-card-label">{filename}</span>
    </CardActionArea>
  </Card>
);
