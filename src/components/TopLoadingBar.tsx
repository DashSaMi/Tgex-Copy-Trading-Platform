import React, { useEffect, useRef, useState } from 'react';

interface TopLoadingBarProps {
  /**
   * When true the bar is animating; when it flips back to false the bar
   * completes to 100% and fades out. The bar is fully transparent — no
   * backdrop, no background layer, just the bar itself over the page.
   */
  active: boolean;
}

/**
 * Fixed, background-less page-loading bar pinned to the very top of the
 * viewport. Because it paints nothing but the thin gradient line, the page
 * underneath stays fully visible while it animates (e.g. on refresh).
 */
export const TopLoadingBar: React.FC<TopLoadingBarProps> = ({ active }) => {
  const [progress, setProgress] = useState(0);
  const [visible, setVisible] = useState(false);
  const tickRef = useRef<number | null>(null);
  const outRef = useRef<number | null>(null);

  useEffect(() => {
    if (tickRef.current) window.clearInterval(tickRef.current);
    if (outRef.current) window.clearTimeout(outRef.current);

    if (active) {
      setVisible(true);
      setProgress((p) => (p === 0 || p >= 100 ? 10 : p));
      tickRef.current = window.setInterval(() => {
        setProgress((p) => (p >= 90 ? p : p + Math.max(0.7, (90 - p) * 0.08)));
      }, 160);
    } else if (visible) {
      setProgress(100);
      outRef.current = window.setTimeout(() => {
        setVisible(false);
        setProgress(0);
      }, 300);
    }

    return () => {
      if (tickRef.current) window.clearInterval(tickRef.current);
      if (outRef.current) window.clearTimeout(outRef.current);
    };
  }, [active, visible]);

  if (!visible) return null;

  return (
    <div
      className="pointer-events-none fixed inset-x-0 top-0 z-[9999] h-[3px]"
      dir="ltr"
      role="progressbar"
      aria-hidden="true"
    >
      <div
        className="h-full bg-gradient-to-r from-blue-500 via-cyan-400 to-blue-400 shadow-[0_0_12px_rgba(34,211,238,0.8)] transition-[width,opacity] duration-200 ease-out"
        style={{ width: `${progress}%` }}
      />
    </div>
  );
};
