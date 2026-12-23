import { useMemo } from 'react';

// Фильтр по виду спорта. Варианты берутся из самих соревнований — с количеством
export default function SportFilter({ events, value, onChange }) {
  const options = useMemo(() => {
    const map = new Map();
    for (const e of events) {
      if (!e.sportId) continue;
      const item = map.get(e.sportId) || { id: String(e.sportId), name: e.sport, count: 0 };
      item.count++;
      map.set(e.sportId, item);
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  }, [events]);

  // Один вид спорта — фильтровать нечего
  if (options.length < 2) return null;

  const chip = (id, label, count) => (
    <button
      key={id || 'all'}
      onClick={() => onChange(id)}
      className={`px-3 py-1.5 text-sm font-medium rounded-full border transition-colors ${
        value === id ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
      }`}
    >
      {label} <span className={value === id ? 'text-blue-100' : 'text-gray-400'}>{count}</span>
    </button>
  );

  return (
    <div className="flex flex-wrap gap-2 mb-6">
      {chip('', 'Все', events.length)}
      {options.map(o => chip(o.id, o.name, o.count))}
    </div>
  );
}
