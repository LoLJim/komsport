import { useState, useEffect, useCallback } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { getTeamDetails, requestToJoinTeam, removeTeamMember } from '../api';
import TeamManager from '../components/TeamManager';
import { useToast } from '../context/ToastContext';
import { formatDate } from '../utils/eventUtils';
import { useConfirm } from '../context/ConfirmContext';
import Avatar from '../components/Avatar';
import { uploadUrl } from '../utils/uploadUtils';


export default function TeamPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const confirm = useConfirm();

  const [teamDetails, setTeamDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showManager, setShowManager] = useState(false);

  const load = useCallback(async () => {
    try {
      setTeamDetails(await getTeamDetails(id));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const handleJoin = async () => {
    try {
      const result = await requestToJoinTeam(id);
      showToast(result.message, 'success');
      await load();
    } catch (err) {
      showToast('Ошибка: ' + err.message, 'error');
    }
  };

  const handleLeave = async () => {
    const ok = await confirm({
      title: `Покинуть команду «${teamDetails.name}»?`,
      message: 'Вернуться можно по приглашению или запросу.',
      confirmText: 'Покинуть',
      danger: true
    });
    if (!ok) return;
    try {
      const result = await removeTeamMember(id, teamDetails.viewer.participantId);
      showToast(result.message, 'success');
      await load();
    } catch (err) {
      showToast('Ошибка: ' + err.message, 'error');
    }
  };


  const getResultColor = (result) => {
    if (result === 'Победа') return 'bg-green-100 text-green-700';
    if (result === 'Ничья') return 'bg-gray-100 text-gray-700';
    return 'bg-red-100 text-red-700';
  };

  if (loading) return <div className="flex items-center justify-center min-h-screen text-gray-500">Загрузка команды...</div>;
  if (error || !teamDetails) return <div className="text-center py-20 text-red-500">Ошибка: {error || 'Команда не найдена'}</div>;

  const viewer = teamDetails.viewer || {};

  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4 font-sans">
      <div className="max-w-4xl mx-auto">
        
        <button onClick={() => navigate(-1)} className="text-sm text-blue-600 hover:underline mb-6 inline-flex items-center gap-1">
          ← Вернуться назад
        </button>

        {/* Шапка команды */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4 bg-white p-6 rounded-2xl border border-gray-200 shadow-sm">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 bg-gray-900 text-white rounded-xl flex items-center justify-center text-2xl font-bold">🛡️</div>
            <div>
              <h1 className="text-2xl font-bold text-gray-900">{teamDetails.name}</h1>
              <p className="text-sm text-gray-500">{teamDetails.sport}{teamDetails.description ? ` • ${teamDetails.description}` : ''}</p>
            </div>
          </div>
          
          <div className="flex flex-wrap gap-3">
            {viewer.canManage && (
              <button onClick={() => setShowManager(s => !s)} className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700">
                {showManager ? 'Скрыть управление' : 'Управление командой'}
              </button>
            )}
            {viewer.canRequestJoin && (
              <button onClick={handleJoin} className="px-4 py-2 text-sm font-medium text-white bg-green-600 rounded-lg hover:bg-green-700">Подать запрос на вступление</button>
            )}
            {viewer.pendingType === 'Запрос' && (
              <span className="px-3 py-2 text-sm text-yellow-700 bg-yellow-50 rounded-lg">Запрос отправлен, ждите ответа</span>
            )}
            {viewer.pendingType === 'Приглашение' && (
              <Link to="/profile" className="px-3 py-2 text-sm text-blue-700 bg-blue-50 rounded-lg hover:underline">Вас пригласили — ответьте в профиле</Link>
            )}
            {viewer.isMember && (
              <button onClick={handleLeave} className="px-4 py-2 text-sm font-medium text-red-600 bg-red-50 rounded-lg hover:bg-red-100">Покинуть команду</button>
            )}
          </div>
        </div>

        {showManager && viewer.canManage && (
          <div className="mb-6">
            <TeamManager teamId={id} onChanged={load} />
          </div>
        )}

        {/* Тренерский штаб */}
        {teamDetails.coach && (
          <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm mb-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-4">Тренерский штаб</h2>
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-gray-200 rounded-full flex items-center justify-center font-bold text-gray-600">
                {teamDetails.coach.firstName[0]}{teamDetails.coach.lastName[0]}
              </div>
              <div>
                <p className="font-bold text-gray-900">{teamDetails.coach.firstName} {teamDetails.coach.lastName}</p>
                <p className="text-sm text-gray-500">{teamDetails.coach.rank} • Стаж: {teamDetails.coach.experience}</p>
              </div>
            </div>
          </div>
        )}

        {/* Состав */}
        <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm mb-6">
          <div className="flex justify-between items-center mb-4">
            <div>
              <h2 className="text-lg font-semibold text-gray-900">Состав команды</h2>
              <p className="text-sm text-gray-500">Действующие игроки</p>
            </div>
            <span className="bg-gray-100 text-gray-600 text-xs px-3 py-1 rounded-full font-medium">{teamDetails.players.length} игроков</span>
          </div>
          
          {teamDetails.players.length === 0 ? (
            <p className="text-gray-500 text-sm py-4">В команде пока нет игроков.</p>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-200 text-sm text-gray-500">
                  <th className="pb-3 font-medium w-1/2">Игрок</th>
                  <th className="pb-3 font-medium">Позиция</th>
                  <th className="pb-3 font-medium text-right">В команде с</th>
                </tr>
              </thead>
              <tbody>
                {teamDetails.players.map((p) => (
                  <tr key={p.id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50">
                    <td className="py-3 flex items-center gap-3">
                      <Avatar src={uploadUrl(p.photo)} name={p.name} size="md" />
                      <Link to={`/player/${p.id}`} className="font-medium text-blue-600 hover:underline">{p.name}</Link>
                      {p.isCaptain && <span className="px-1.5 py-0.5 text-[10px] font-bold text-yellow-700 bg-yellow-100 rounded">Капитан</span>}
                    </td>
                    <td className="py-3 text-sm text-gray-500">{p.role}</td>
                    <td className="py-3 text-sm text-gray-500 text-right">{p.joinedAt ? formatDate(p.joinedAt) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* История матчей */}
        <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-gray-900 mb-1">Последние матчи</h2>
          <p className="text-sm text-gray-500 mb-4">История выступлений команды</p>
          
          {teamDetails.history.length === 0 ? (
            <div className="text-center py-6 bg-gray-50 rounded-lg border border-dashed border-gray-300">
              <p className="text-gray-500 text-sm">Пока нет сыгранных матчей.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-gray-200 text-sm text-gray-500">
                    <th className="pb-3 font-medium">Дата</th>
                    <th className="pb-3 font-medium">Турнир</th>
                    <th className="pb-3 font-medium">Соперник</th>
                    <th className="pb-3 font-medium text-center">Счет</th>
                    <th className="pb-3 font-medium text-right">Итог</th>
                  </tr>
                </thead>
                <tbody>
                  {teamDetails.history.map((h) => (
                    <tr key={h.id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50">
                      <td className="py-3 text-sm text-gray-500">{formatDate(h.date)}</td>
                      <td className="py-3 text-sm text-gray-900">{h.tournament}</td>
                      <td className="py-3 text-sm text-gray-900">{h.opponent}</td>
                      <td className="py-3 text-center font-bold text-gray-900">{h.score}</td>
                      <td className="py-3 text-right">
                        <span className={`px-2.5 py-1 rounded-md text-xs font-medium ${getResultColor(h.result)}`}>{h.result}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
