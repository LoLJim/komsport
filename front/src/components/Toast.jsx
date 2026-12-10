import { useEffect } from 'react';

export default function Toast({ message, type = 'success', onClose }) {
  // Автоматическое закрытие через 3 секунды
  useEffect(() => {
    const timer = setTimeout(() => {
      onClose();
    }, 3000);
    return () => clearTimeout(timer);
  }, [onClose]);

  // Цвета в зависимости от типа
  const bgColor = type === 'success' ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200';
  const textColor = type === 'success' ? 'text-green-800' : 'text-red-800';
  const icon = type === 'success' ? '✅' : '❌';

  return (
    <div className={`fixed bottom-6 right-6 z-[100] flex items-center gap-3 px-4 py-3 border rounded-xl shadow-lg ${bgColor} transition-all animate-slide-in`}>
      <span className="text-xl">{icon}</span>
      <p className={`text-sm font-medium ${textColor}`}>{message}</p>
      <button onClick={onClose} className="ml-4 text-gray-400 hover:text-gray-600">✕</button>
    </div>
  );
}