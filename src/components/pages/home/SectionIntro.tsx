import React from 'react';
import { motion, useReducedMotion } from 'motion/react';

interface SectionIntroProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
}

/**
 * Scroll-triggered intro transition shared by all homepage sections.
 * Fades and lifts the section content into place the first time the section
 * enters the viewport; renders statically when reduced motion is preferred.
 */
export const SectionIntro: React.FC<SectionIntroProps> = ({
  children,
  className,
  delay = 0,
}) => {
  const prefersReducedMotion = useReducedMotion();

  if (prefersReducedMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 34 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.08 }}
      transition={{ duration: 0.65, delay, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
};
