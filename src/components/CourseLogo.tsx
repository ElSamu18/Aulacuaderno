import React, { useState } from 'react';

interface CourseLogoProps {
  src?: string;
  alt: string;
  className?: string;
}

export const CourseLogo: React.FC<CourseLogoProps> = ({
  src,
  alt,
  className = 'w-12 h-12 rounded-xl object-contain border border-slate-200 bg-white p-1 shrink-0',
}) => {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (!src || failedSrc === src) {
    return null;
  }

  return (
    <img
      src={src}
      alt={alt}
      crossOrigin="anonymous"
      referrerPolicy="no-referrer"
      onError={() => setFailedSrc(src)}
      className={className}
    />
  );
};
