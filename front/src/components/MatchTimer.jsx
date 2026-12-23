import { useEffect, useState } from 'react';

// 5400 -> "90:00"
const formatTimer = (total) =>
  `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;

// Таймер матча. Время приходит с сервера (seconds на момент syncedAt),
// дальше отсчитывается в браузере — без запросов каждую секунду
export default function MatchTimer({ seconds, running, syncedAt, onAction, disabled }) {
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [running]);

  const total = seconds + (running ? Math.max(0, Math.floor((now - syncedAt) / 1000)) : 0);
  const buttonClass = 'flex-1 py-2 text-sm font-medium rounded-lg disabled:opacity-50 disabled:cursor-not-allowed';

  return (
    <div>
      <div className={`text-3xl font-bold text-center py-3 rounded-lg border tabular-nums ${
        running ? 'bg-orange-50 text-orange-600 border-orange-200' : 'bg-gray-50 text-gray-700 border-gray-200'
      }`}>
        {formatTimer(total)}
        {running && <span className="ml-2 inline-block w-2 h-2 rounded-full bg-orange-500 animate-pulse align-middle" />}
      </div>
      <div className="mt-2 flex gap-2">
        {running ? (
          <button onClick={() => onAction('pause')} disabled={disabled} className={`${buttonClass} text-white bg-orange-500 hover:bg-orange-600`}>Пауза</button>
        ) : (
          <button onClick={() => onAction('start')} disabled={disabled} className={`${buttonClass} text-white bg-green-600 hover:bg-green-700`}>
            {total > 0 ? 'Продолжить' : 'Старт'}
          </button>
        )}
        <button onClick={() => onAction('reset')} disabled={disabled || running || total === 0} className={`${buttonClass} text-gray-700 bg-gray-100 hover:bg-gray-200`}>Сброс</button>
      </div>
    </div>
  );
}
