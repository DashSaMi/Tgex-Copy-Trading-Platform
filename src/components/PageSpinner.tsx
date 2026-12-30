import React from 'react';

interface PageSpinnerProps {
  className?: string;
  label?: string;
}

export const PageSpinner: React.FC<PageSpinnerProps> = ({
  className = 'min-h-[60vh]',
  label = 'Loading'
}) => (
  <div
    className={`flex items-center justify-center ${className}`}
    dir="ltr"
    role="status"
    aria-label={label}
  >
    <div className="h-9 w-9 rounded-full border-2 border-blue-500/30 border-t-cyan-400 animate-spin" />
  </div>
);
