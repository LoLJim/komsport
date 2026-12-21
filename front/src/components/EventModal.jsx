import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { registerForTournament } from '../api';
import { formatDate, getEventStatusColor, getRegistrationClosedReason } from '../utils/eventUtils';

export default function EventModal({ event, onClose }) {
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState(null); // Для уведомлений
  const [isRegistered, setIsRegistered] = useState(false); // Заявка подана в этой сессии модалки

  // Блокировка скролла фона
  useEffect(() => {
    if (event) {
      document.body.style.overflow = 'hidden';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [event]);

  // Закрытие по клавише Escape
  useEffect(() => {
    const handleKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  if (!event) return null;

  // Причина, по которой нельзя подать заявку (null — можно)
  const closedReason = getRegistrationClosedReason(event);

  // ФУНКЦИЯ ЗАПИСИ НА ТУРНИР
  const handleRegister = async () => {
    setLoading(true);
    setMessage(null);

    try {
      // Пользователь определяется по сессии на сервере
      await registerForTournament(event.id);
      setIsRegistered(true);
      setMessage({ type: 'success', text: 'Заявка подана! Статус заявки появится в личном кабинете.' });
    } catch (err) {
      if (err.status === 401) {
        setMessage({ type: 'auth' }); // Гость — предлагаем войти
      } else {
        setMessage({ type: 'error', text: err.message });
      }
    } finally {
      setLoading(false);
    }
  };

  const infoItems = [
    { label: 'Вид спорта', value: event.sport || 'Не указан' },
    { label: 'Тип соревнования', value: event.type || 'Не указан' },
    { label: 'Дата и время', value: `${formatDate(event.startDate)}${event.time ? `, ${event.time}` : ''}` },
    { label: 'Место проведения', value: event.location || 'Не указано' },
    { label: event.isTeam ? 'Записалось команд' : 'Записалось участников', value: `${event.registered ?? 0} / ${event.maxParticipants || '∞'}` },
    { label: 'Прием заявок до', value: event.deadline ? formatDate(event.deadline) : 'Не ограничен' },
    { label: 'Возраст', value: event.ageLimit || 'Без ограничений' },
    { label: 'Инклюзивность', value: event.inclusive ? 'Есть зачет для участников с инвалидностью' : 'Нет отдельного зачета' },
  ];

  return (
    <div 
      className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div 
        className="bg-white rounded-2xl w-full max-w-2xl shadow-xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ВЕРХНЯЯ ЧАСТЬ (Заголовок) */}
        <div className="p-6 border-b border-gray-100 shrink-0">
          <div className="flex items-center gap-2">
            <span className={`px-2.5 py-1 rounded-md text-xs font-medium ${getEventStatusColor(event.status)}`}>
              {event.status}
            </span>
            <span className="px-2.5 py-1 rounded-md text-xs font-medium bg-gray-100 text-gray-600">
              {event.format}
            </span>
          </div>
          <h2 className="text-2xl font-bold text-gray-900 mt-3">{event.title}</h2>
          {event.description && <p className="text-sm text-gray-500 mt-2">{event.description}</p>}
        </div>

        {/* СРЕДНЯЯ ЧАСТЬ (Характеристики) */}
        <div className="p-6 overflow-y-auto flex-1">
          <div className="grid grid-cols-2 gap-x-6 gap-y-6">
            {infoItems.map(item => (
              <div key={item.label}>
                <p className="text-sm text-gray-400 mb-1">{item.label}</p>
                <p className="font-semibold text-gray-900">{item.value}</p>
              </div>
            ))}
          </div>

          {/* КАТЕГОРИИ ЗАЧЕТА */}
          {event.categories?.length > 0 && (
            <div className="mt-6">
              <p className="text-sm text-gray-400 mb-2">Категории зачета</p>
              <div className="flex flex-wrap gap-2">
                {event.categories.map(name => (
                  <span key={name} className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 rounded-md">{name}</span>
                ))}
              </div>
            </div>
          )}

          {/* БЛОК УВЕДОМЛЕНИЙ */}
          {message?.type === 'auth' && (
            <div className="mt-6 p-3 text-sm rounded-lg border bg-blue-50 text-blue-700 border-blue-200">
              Чтобы подать заявку, <Link to="/login" className="font-medium underline">войдите</Link> или{' '}
              <Link to="/register" className="font-medium underline">зарегистрируйтесь</Link>.
            </div>
          )}
          {message && message.type !== 'auth' && (
            <div className={`mt-6 p-3 text-sm rounded-lg border ${
              message.type === 'success' 
                ? 'bg-green-50 text-green-700 border-green-200' 
                : 'bg-red-50 text-red-600 border-red-200'
            }`}>
              {message.text}
            </div>
          )}
        </div>

        {/* НИЖНЯЯ ЧАСТЬ (Кнопки) */}
        <div className="p-6 border-t border-gray-100 bg-gray-50 flex items-center justify-end gap-3 shrink-0">
          {/* Если заявку подать нельзя — объясняем почему вместо кнопки */}
          {closedReason && <p className="mr-auto text-sm text-gray-500">{closedReason}</p>}

          <button 
            onClick={onClose}
            className="px-5 py-2.5 font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
          >
            Закрыть
          </button>
          
          {!closedReason && (
            <button 
              onClick={handleRegister}
              disabled={loading || isRegistered}
              className={`px-5 py-2.5 font-medium text-white rounded-lg shadow-sm transition-colors ${
                loading || isRegistered ? 'bg-blue-400 cursor-not-allowed' : 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              {loading ? 'Отправка...' : isRegistered ? 'Заявка подана' : 'Подать заявку'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
