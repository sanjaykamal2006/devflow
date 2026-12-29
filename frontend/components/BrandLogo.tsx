import React from 'react';
import Image from 'next/image';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showText?: boolean;
  className?: string;
}

export function BrandLogo({ size = 'md', showText = true, className = '' }: BrandLogoProps) {
  // Square 1024x1024 mark: white D flow loop, transparent
  const sizeConfig = {
    sm: {
      width: 24,
      height: 24,
      imgClass: 'h-7 w-auto',
      textClass: 'text-base',
    },
    md: {
      width: 32,
      height: 32,
      imgClass: 'h-9 sm:h-10 w-auto',
      textClass: 'text-xl',
    },
    lg: {
      width: 64,
      height: 64,
      imgClass: 'h-12 w-auto',
      textClass: 'text-xl',
    },
    xl: {
      width: 96,
      height: 96,
      imgClass: 'h-16 sm:h-20 w-auto',
      textClass: 'text-3xl',
    },
  };

  const current = sizeConfig[size] || sizeConfig.md;

  return (
    <div className={`inline-flex items-center gap-3.5 select-none group ${className}`}>
      {/* DevFlow logo mark */}
      <div className="relative flex items-center justify-center shrink-0">
        <Image
          src="/logo.svg"
          alt="DevFlow Logo"
          width={current.width}
          height={current.height}
          priority
          className={`${current.imgClass} object-contain`}
        />
      </div>

      {showText && (
        <span className={`${current.textClass} font-semibold tracking-tight text-white font-sans flex items-center gap-3`}>
          <span>DevFlow</span>
        </span>
      )}
    </div>
  );
}
