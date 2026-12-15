export const EMOJI_ASSETS = Array.from({ length: 11 }, (_, index) => {
  const filename = `${index + 1}.png`;

  return {
    alt: `836 emoji ${index + 1}`,
    filename,
    src: `/assets/836/${filename}`,
  };
});
