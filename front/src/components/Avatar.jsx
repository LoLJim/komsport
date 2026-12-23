const SIZES = {
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-16 h-16 text-lg',
  xl: 'w-24 h-24 text-2xl',
};

// Фото пользователя или инициалы, если фото нет
export default function Avatar({ src, name = '', size = 'md', rounded = 'full', className = '' }) {
  const initials = name.split(' ').filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  const shape = `${SIZES[size] || SIZES.md} ${rounded === 'lg' ? 'rounded-lg' : 'rounded-full'} shrink-0 ${className}`;

  return src ? (
    <img src={src} alt={name} className={`${shape} object-cover border border-gray-200`} />
  ) : (
    <div className={`${shape} flex items-center justify-center font-bold text-blue-600 bg-blue-100`}>
      {initials || '👤'}
    </div>
  );
}
