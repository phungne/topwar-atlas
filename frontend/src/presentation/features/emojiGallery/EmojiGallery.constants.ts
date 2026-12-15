export const EMOJI_ASSETS = Array.from({ length: 11 }, (_, index) => {
  const filename = `${index + 1}.png`;

  return {
    filename,
    number: index + 1,
    src: `/assets/836/${filename}`,
  };
});
