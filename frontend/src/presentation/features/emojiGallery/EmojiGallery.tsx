import { useState } from 'react';

import { EmojiCard } from '../../components/molecules/EmojiCard/EmojiCard';
import { ImagePreviewDialog } from '../../components/molecules/ImagePreviewDialog/ImagePreviewDialog';
import { useLocale } from '../../hooks/UseLocale/useLocale';
import { EMOJI_ASSETS } from './EmojiGallery.constants';

export const EmojiGallery = () => {
  const { t } = useLocale();
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const selectedAsset =
    selectedIndex === null ? undefined : EMOJI_ASSETS[selectedIndex];

  const closePreview = () => {
    setSelectedIndex(null);
  };

  return (
    <main className="emoji-gallery-page">
      <header className="emoji-gallery-header">
        <p className="emoji-gallery-eyebrow">{t('emojiCollection')}</p>
        <h1>{t('emojiGallery')}</h1>
        <p>{t('emojiGalleryIntro')}</p>
      </header>

      <section
        aria-label={t('emojiCollectionLabel')}
        className="emoji-gallery-grid"
      >
        {EMOJI_ASSETS.map((asset, index) => (
          <EmojiCard
            key={asset.filename}
            alt={t('emojiImageAlt', { number: asset.number })}
            filename={asset.filename}
            previewLabel={t('emojiPreview', { filename: asset.filename })}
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
          alt={t('emojiImageAlt', { number: selectedAsset.number })}
          closeLabel={t('close')}
          downloadLabel={t('downloadOriginal')}
          filename={selectedAsset.filename}
          previewTitle={t('emojiPreviewTitle', {
            filename: selectedAsset.filename,
          })}
          src={selectedAsset.src}
          onClose={closePreview}
        />
      ) : null}
    </main>
  );
};
