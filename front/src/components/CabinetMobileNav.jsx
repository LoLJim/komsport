import { useState } from 'react';

// Меню кабинета для телефонов: на экранах шире md используется боковая панель
export default function CabinetMobileNav({ items, activeId, onSelect, onLogout }) {
  const [open, setOpen] = useState(false);
  const active = items.find(i => i.id === activeId);

  const select = (id) => {
    onSelect(id);
    setOpen(false);
  };

  return (
    <div className="md:hidden mb-6">
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between px-4 py-3 bg-white border border-gray-200 rounded-xl shadow-sm"
        aria-expanded={open}
      >
        <span className="flex items-center gap-2 font-medium text-gray-900">
          <span>{active?.icon || '☰'}</span> {active?.label || 'Меню'}
        </span>
        <span className="text-gray-400">{open ? '▲' : '▼'}</span>
      </button>

      {open && (
        <nav className="mt-2 p-2 bg-white border border-gray-200 rounded-xl shadow-sm space-y-1">
          {items.map(item => (
            <button
              key={item.id}
              onClick={() => select(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                item.id === activeId ? 'bg-blue-50 text-blue-700' : 'text-gray-600 hover:bg-gray-50'
              }`}
            >
              <span>{item.icon}</span> {item.label}
            </button>
          ))}
          {onLogout && (
            <button onClick={onLogout} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-gray-600 hover:bg-gray-50 border-t border-gray-100">
              <span>↩</span> Выйти
            </button>
          )}
        </nav>
      )}
    </div>
  );
}
