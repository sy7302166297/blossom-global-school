import { useEffect, useState } from 'react';
import { cn } from '@/lib/cn';
import { getInitialsFromName } from '@/lib/avatars';

interface AvatarProps {
  src?: string | null;
  name: string;
  initials?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
  toneClass?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'h-5 w-5 text-[9px]',
  sm: 'h-8 w-8 text-xs',
  md: 'h-9 w-9 text-xs',
  lg: 'h-14 w-14 text-lg',
  xl: 'h-20 w-20 text-2xl',
};

export function Avatar({
  src,
  name,
  initials,
  size = 'md',
  className,
  toneClass = 'bg-navy-800 text-white',
}: AvatarProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const displayInitials = initials || getInitialsFromName(name);
  const showImage = Boolean(src && src.trim().length > 0 && !failed);

  return (
    <div
      className={cn(
        'relative flex shrink-0 items-center justify-center overflow-hidden rounded-full font-bold',
        SIZE_CLASSES[size],
        !showImage && toneClass,
        className
      )}
    >
      {showImage ? (
        <img
          src={src!}
          alt={name}
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span>{displayInitials}</span>
      )}
    </div>
  );
}
