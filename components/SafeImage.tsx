'use client';

import { useState } from 'react';
import { User, Landmark } from 'lucide-react';

interface SafeImageProps {
  src?: string;
  alt: string;
  fallbackLabel?: string;
  kind?: 'candidate' | 'election';
  className?: string;
  fallbackClassName?: string;
}

export function SafeImage({
  src,
  alt,
  fallbackLabel,
  kind = 'candidate',
  className = 'w-full h-full object-cover',
  fallbackClassName,
}: SafeImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const failed = Boolean(src && failedSrc === src);

  if (!src || failed) {
    const initials = (fallbackLabel || alt || '?')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase() || '')
      .join('');

    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#DBEAFE] border-b border-[#E2E8F0] text-[#475569] select-none ${
          fallbackClassName
            ? fallbackClassName
            : `${kind === 'election' ? 'w-full min-h-[140px] ' : ''}${className}`
        }`}
        aria-label={alt}
      >
        {kind === 'candidate' ? (
          initials ? (
            <span className="w-16 h-16 rounded-full bg-[#FFFFFF] ring-2 ring-[#3B82F6] flex items-center justify-center text-xl font-bold tracking-tight text-[#1D4ED8] font-mono-num">
              {initials}
            </span>
          ) : (
            <User className="w-10 h-10 text-[#3B82F6]" />
          )
        ) : (
          <Landmark className="w-10 h-10 text-[#3B82F6]" />
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailedSrc(src)}
      className={className}
    />
  );
}
