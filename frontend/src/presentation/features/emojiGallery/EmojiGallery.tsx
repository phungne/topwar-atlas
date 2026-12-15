import { useState } from 'react';

import { EmojiCard } from '../../components/molecules/EmojiCard/EmojiCard';
import { ImagePreviewDialog } from '../../components/molecules/ImagePreviewDialog/ImagePreviewDialog';
import { EMOJI_ASSETS } from './EmojiGallery.constants';

export const EmojiGallery = () => {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const selectedAsset =
    selectedIndex === null ? undefined : EMOJI_ASSETS[selectedIndex];

  const closePreview = () => {
    setSelectedIndex(null);
  };

  return (
    <main className="emoji-gallery-page">
      <header className="emoji-gallery-header">
        <p className="emoji-gallery-eyebrow">836 collection</p>
        <h1>Emoji gallery</h1>
        <p>Choose an image to preview it and download the original PNG.</p>
      </header>

      <section aria-label="836 emoji collection" className="emoji-gallery-grid">
        {EMOJI_ASSETS.map((asset, index) => (
          <EmojiCard
            key={asset.filename}
            alt={asset.alt}
            filename={asset.filename}
            src={asset.src}
            onSelect={() => {
              setSelectedIndex(index);
            }}
          />
        ))}
      </section>

      {selectedAsset ? (
        <ImagePreviewDialog
          open
          alt={selectedAsset.alt}
          filename={selectedAsset.filename}
          src={selectedAsset.src}
          onClose={closePreview}
        />
      ) : null}
    </main>
  );
};
