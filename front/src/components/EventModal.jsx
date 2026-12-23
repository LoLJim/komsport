import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  getMe, getMyApplications, getMyTeams,
  registerForTournament, withdrawFromTournament,
  registerTeamForTournament, withdrawTeamFromTournament
} from '../api';
import { formatDate, getEventStatusColor, getRegistrationClosedReason, getApplicationStatusColor } from '../utils/eventUtils';

export default function EventModal({ event, onClose, onChanged }) {
  const [user, setUser] = useState(undefined); // undefined — загрузка, null — гость
  const [myApplication, setMyApplication] = useState(null); // личная заявка на это соревнование
  const [teamApplications, setTeamApplications] = useState([]); // заявки моих команд на это соревнование
  const [myTeams, setMyTeams] = useState([]);
  const [selectedTeamId, setSelectedTeamId] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState(null); // Для уведомлений

  const eventId = event?.id;

  // Кто открыл модалку и какие у него заявки
  const loadUserState = useCallback(async () => {
    if (!eventId) return;
    try {
      const me = await getMe();
      const [apps, teams] = await Promise.all([getMyApplications(), getMyTeams()]);
      setUser(me);
      setMyApplication(apps.participant.find(a => a.tournamentId === eventId) || null);
      setTeamApplications(apps.teams.filter(a => a.tournamentId === eventId));
      setMyTeams(teams);
    } catch {
      setUser(null); // гость или сессия истекла
    }
  }, [eventId]);

  useEffect(() => { loadUserState(); }, [loadUserState]);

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
  const canWithdraw = event.status === 'Регистрация';

  // Выполняет действие, показывает результат и обновляет данные
  const runAction = async (action) => {
    setLoading(true);
    setMessage(null);
    try {
      const data = await action();
      setMessage({ type: 'success', text: data?.message || 'Готово' });
      setSelectedTeamId('');
      await loadUserState();
      if (onChanged) onChanged();
    } catch (err) {
      setMessage({ type: 'error', text: err.message, code: err.code });
    } finally {
      setLoading(false);
    }
  };

  // Команды, которые еще не подавали заявку и подходят по виду спорта
  const appliedTeamIds = teamApplications.map(a => a.teamId);
  const availableTeams = myTeams.filter(t =>
    !appliedTeamIds.includes(t.id) && (!t.sportId || !event.sportId || t.sportId === event.sportId)
  );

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

  const primaryButton = (text, onClick, disabled = false) => (
    <button
      onClick={onClick}
      disabled={loading || disabled}
      className={`px-5 py-2.5 font-medium text-white rounded-lg shadow-sm transition-colors ${
        loading || disabled ? 'bg-blue-400 cursor-not-allowed' : 'bg-blue-600 hover:bg-blue-700'
      }`}
    >
      {loading ? 'Отправка...' : text}
    </button>
  );

  const withdrawButton = (onClick) => (
    <button onClick={onClick} disabled={loading} className="text-sm font-medium text-red-600 hover:underline disabled:text-gray-400">
      Отозвать заявку
    </button>
  );

  const statusBadge = (status) => (
    <span className={`px-2.5 py-1 rounded-md text-xs font-medium ${getApplicationStatusColor(status)}`}>{status}</span>
  );

  // Блок действий в зависимости от пользователя и формата соревнования
  const renderActions = () => {
    if (user === undefined) return <p className="text-sm text-gray-400">Загрузка...</p>;

    if (user === null) {
      return (
        <div className="p-3 text-sm rounded-lg border bg-blue-50 text-blue-700 border-blue-200">
          Чтобы подать заявку, <Link to="/login" className="font-medium underline">войдите</Link> или{' '}
          <Link to="/register" className="font-medium underline">зарегистрируйтесь</Link>.
        </div>
      );
    }

    // --- Индивидуальное соревнование ---
    if (!event.isTeam) {
      if (user.Роль !== 'Участник') {
        return <p className="text-sm text-gray-500">Личную заявку подают участники.</p>;
      }
      if (myApplication) {
        return (
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm text-gray-600">Ваша заявка:</span>
            {statusBadge(myApplication.status)}
            {myApplication.categoryName && <span className="text-sm text-gray-600">Категория: {myApplication.categoryName}</span>}
            {canWithdraw && withdrawButton(() => runAction(() => withdrawFromTournament(event.id)))}
          </div>
        );
      }
      if (closedReason) return <p className="text-sm text-gray-500">{closedReason}</p>;
      return primaryButton('Подать заявку', () => runAction(() => registerForTournament(event.id)));
    }

    // --- Командное соревнование ---
    if (myTeams.length === 0) {
      return <p className="text-sm text-gray-500">Заявку на командное соревнование подает тренер или капитан команды.</p>;
    }

    return (
      <div className="space-y-4">
        {teamApplications.length > 0 && (
          <div className="space-y-2">
            {teamApplications.map(a => (
              <div key={a.teamId} className="flex flex-wrap items-center gap-3">
                <span className="text-sm font-medium text-gray-900">{a.teamName}</span>
                {statusBadge(a.status)}
                {canWithdraw && withdrawButton(() => runAction(() => withdrawTeamFromTournament(event.id, a.teamId)))}
              </div>
            ))}
          </div>
        )}

        {closedReason ? (
          <p className="text-sm text-gray-500">{closedReason}</p>
        ) : availableTeams.length > 0 ? (
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={selectedTeamId}
              onChange={(e) => setSelectedTeamId(e.target.value)}
              className="px-3 py-2.5 border border-gray-300 rounded-lg bg-white text-sm"
            >
              <option value="">Выберите команду...</option>
              {availableTeams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            {primaryButton('Подать заявку команды',
              () => runAction(() => registerTeamForTournament(event.id, Number(selectedTeamId))),
              !selectedTeamId)}
          </div>
        ) : (
          <p className="text-sm text-gray-500">
            {teamApplications.length > 0
              ? 'Все ваши команды уже подали заявки.'
              : 'У вас нет команд по этому виду спорта.'}
          </p>
        )}
      </div>
    );
  };

  return (
    <div 
      className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div 
        className="bg-white rounded-2xl w-full max-w-2xl shadow-xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >

        {event.image && (
          <img src={event.image} alt={event.title} className="w-full max-h-56 object-cover shrink-0" />
        )}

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

          {/* ЗАЯВКА */}
          <div className="mt-6 pt-6 border-t border-gray-100">
            <p className="text-sm text-gray-400 mb-3">Заявка на участие</p>
            {renderActions()}
          </div>

          {/* БЛОК УВЕДОМЛЕНИЙ */}
          {message && (
            <div className={`mt-4 p-3 text-sm rounded-lg border ${
              message.type === 'success' 
                ? 'bg-green-50 text-green-700 border-green-200' 
                : 'bg-red-50 text-red-600 border-red-200'
            }`}>
              {message.text}
              {message.code === 'PROFILE_INCOMPLETE' && (
                <> <Link to="/profile" className="font-medium underline">Перейти в профиль</Link></>
              )}
            </div>
          )}
        </div>

        {/* НИЖНЯЯ ЧАСТЬ (Кнопки) */}
        <div className="p-6 border-t border-gray-100 bg-gray-50 flex justify-end shrink-0">
          <button 
            onClick={onClose}
            className="px-5 py-2.5 font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
          >
            Закрыть
          </button>
        </div>
      </div>
    </div>
  );
}
