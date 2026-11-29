import React, { useState } from 'react';

interface DoctorAvatarProps {
  name: string;
  avatarUrl?: string | null;
  departmentCode?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

const SIZE_CLASSES = {
  sm: 'w-10 h-10 text-xs',
  md: 'w-14 h-14 text-sm',
  lg: 'w-20 h-20 text-lg',
  xl: 'w-28 h-28 text-2xl',
};

export const DoctorAvatar: React.FC<DoctorAvatarProps> = ({
  name,
  avatarUrl,
  size = 'md',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  const initials = name
    .replace(/^Dr\.?\s*/i, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');

  if (avatarUrl && !imgFailed) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${SIZE_CLASSES[size]} rounded-xl object-cover border border-slate-200 shrink-0 bg-slate-100`}
      />
    );
  }

  return (
    <div
      aria-label={name}
      className={`${SIZE_CLASSES[size]} rounded-xl border border-teal-200 bg-gradient-to-br from-teal-50 to-sky-50 text-teal-800 font-display font-semibold flex items-center justify-center shrink-0 tracking-tight`}
    >
      {initials || 'MD'}
    </div>
  );
};
