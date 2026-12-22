import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';

import { ROUTE_PATHS } from '../../../domain/constants/routing';
import { routeTree } from '../../../routeTree.gen';
import { EmojiGallery } from '../emojiGallery/EmojiGallery';

const english = {
  close: 'Close',
  downloadOriginal: 'Download original',
  emojiCollection: '836 collection',
  emojiCollectionLabel: '836 emoji collection',
  emojiGallery: 'Emoji gallery',
  emojiGalleryIntro: 'Choose an image to preview and download.',
  emojiImageAlt: '836 emoji {{number}}',
  emojiPreview: 'Preview {{filename}}',
  emojiPreviewTitle: 'Preview: {{filename}}',
};

const vietnamese = {
  close: 'Đóng',
  downloadOriginal: 'Tải tệp gốc',
  emojiCollection: 'Bộ sưu tập 836',
  emojiCollectionLabel: 'Bộ sưu tập emoji 836',
  emojiGallery: 'Thư viện emoji',
  emojiGalleryIntro: 'Chọn một hình để xem trước và tải xuống.',
  emojiImageAlt: 'Emoji 836 số {{number}}',
  emojiPreview: 'Xem trước {{filename}}',
  emojiPreviewTitle: 'Xem trước: {{filename}}',
};

beforeAll(async () => {
  await i18next.use(initReactI18next).init({
    lng: 'en-US',
    resources: {
      'en-US': { translation: english },
      'vi-VN': { translation: vietnamese },
    },
  });
});

afterEach(async () => {
  await i18next.changeLanguage('en-US');
});

describe('emoji gallery', () => {
  it('renders every asset once in numeric order at the public route', async () => {
    const history = createMemoryHistory({
      initialEntries: [ROUTE_PATHS.EMOJI_GALLERY],
    });
    const router = createRouter({ history, routeTree });

    render(<RouterProvider router={router} />);

    const gallery = await screen.findByRole('region', {
      name: '836 emoji collection',
    });
    const images = within(gallery).getAllByRole('img');

    expect(document.querySelector('.dashboard-shell')).toBeInTheDocument();
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Emoji gallery' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(images).toHaveLength(11);
    expect(images.map((image) => image.getAttribute('src'))).toEqual(
      Array.from({ length: 11 }, (_, index) => `/assets/836/${index + 1}.png`),
    );
  });

  it('previews and downloads the selected original image', async () => {
    const user = userEvent.setup();

    render(<EmojiGallery />);
    await user.click(screen.getByRole('button', { name: 'Preview 10.png' }));

    const dialog = screen.getByRole('dialog', { name: 'Preview: 10.png' });
    expect(
      within(dialog).getByRole('img', { name: '836 emoji 10' }),
    ).toHaveAttribute('src', '/assets/836/10.png');
    expect(
      within(dialog).getByRole('link', { name: 'Download original' }),
    ).toHaveAttribute('download', '10.png');
    expect(
      within(dialog).getByRole('link', { name: 'Download original' }),
    ).toHaveAttribute('href', '/assets/836/10.png');
  });

  it('closes the preview with its close control and Escape', async () => {
    const user = userEvent.setup();

    render(<EmojiGallery />);
    await user.click(screen.getByRole('button', { name: 'Preview 1.png' }));
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Preview 11.png' }));
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Preview 2.png' }));
    const backdrop = document.querySelector('.MuiBackdrop-root');

    expect(backdrop).not.toBeNull();

    if (backdrop) {
      await user.click(backdrop);
    }

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps the collection and preview actions available at 320px', async () => {
    const user = userEvent.setup();

    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: 320,
    });
    window.dispatchEvent(new Event('resize'));
    render(<EmojiGallery />);

    expect(screen.getAllByRole('button', { name: /Preview/u })).toHaveLength(
      11,
    );
    await user.click(screen.getByRole('button', { name: 'Preview 11.png' }));
    const dialog = screen.getByRole('dialog', { name: 'Preview: 11.png' });

    expect(within(dialog).getByRole('button', { name: 'Close' })).toBeVisible();
    expect(
      within(dialog).getByRole('link', { name: 'Download original' }),
    ).toBeVisible();
  });

  it('renders the gallery and preview controls in Vietnamese', async () => {
    const user = userEvent.setup();

    await i18next.changeLanguage('vi-VN');
    render(<EmojiGallery />);

    expect(
      screen.getByRole('heading', { name: 'Thư viện emoji' }),
    ).toBeVisible();
    expect(
      screen.getByRole('region', { name: 'Bộ sưu tập emoji 836' }),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Xem trước 10.png' }));
    const dialog = screen.getByRole('dialog', {
      name: 'Xem trước: 10.png',
    });

    expect(
      within(dialog).getByRole('img', { name: 'Emoji 836 số 10' }),
    ).toBeVisible();
    expect(within(dialog).getByRole('button', { name: 'Đóng' })).toBeVisible();
    expect(
      within(dialog).getByRole('link', { name: 'Tải tệp gốc' }),
    ).toBeVisible();
  });
});
