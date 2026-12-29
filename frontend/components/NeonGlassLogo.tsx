'use client';

import React from 'react';
import Image from 'next/image';

interface NeonGlassLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

/**
 * DevFlow mark: white D flow loop on transparent.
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
    <Image
      src="/logo.svg"
      alt="DevFlow Logo"
      width={1024}
      height={1024}
      priority
      className={`${dimension} object-contain ${className}`}
    />
  );
}
