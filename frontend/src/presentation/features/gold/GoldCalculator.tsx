import { useEffect, useRef } from 'react';

export const GoldCalculator = ({ title }: { title: string }) => {
  const observer = useRef<ResizeObserver | undefined>(undefined);

  useEffect(() => () => observer.current?.disconnect(), []);

  return (
    <iframe
      className="dashboard-gold-frame"
      src="/gold.html?embedded=1"
      title={title}
      onLoad={({ currentTarget: frame }) => {
        observer.current?.disconnect();
        const content = frame.contentDocument?.querySelector('main');

        if (!content) {
          return;
        }

        const resize = () => {
          frame.style.height = `${Math.ceil(content.getBoundingClientRect().height)}px`;
        };

        observer.current = new ResizeObserver(resize);
        observer.current.observe(content);
        resize();
      }}
    />
  );
};
