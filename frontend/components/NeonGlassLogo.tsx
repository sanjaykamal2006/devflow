'use client';

import React from 'react';

interface NeonGlassLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

/**
 * Flat DevFlow mark: three stacked plates, back to front.
 * (Name kept for API compatibility; no neon/glass effects.)
 */
export function NeonGlassLogo({ size = 'lg', className = '' }: NeonGlassLogoProps) {
  const dimension = {
    sm: 'w-10 h-10',
    md: 'w-14 h-14',
    lg: 'w-20 h-20',
    xl: 'w-24 h-24',
  }[size];

  return (
    <div className={`flex items-center justify-center ${dimension} ${className}`} aria-hidden="true">
      <svg viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg" className="w-full h-full">
        <path d="M22 42 L38 30 L38 68 L22 80 Z" fill="#27272a" stroke="rgba(255,255,255,0.18)" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M40 32 L56 20 L56 58 L40 70 Z" fill="#52525b" stroke="rgba(255,255,255,0.22)" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M58 22 L74 10 L74 48 L58 60 Z" fill="#fafafa" stroke="rgba(255,255,255,0.4)" strokeWidth="1.2" strokeLinejoin="round" />
      </svg>
    </div>
  );
}
