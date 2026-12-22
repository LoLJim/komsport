import {useState, useEffect } from 'react';
import {Link, useParams, useNavigate } from 'react-router-dom';
import { getMe, getTeamDetails } from '../api'; // <-- Импорт API
import { formatDate } from '../utils/eventUtils';


export default function TeamPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [isAdmin, setIsAdmin] = useState(false);
  const [teamDetails, setTeamDetails] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const fetchData = async () => {
      try {
        // 1. Проверяем роль (для кнопок редактирования)
        try {
          const me = await getMe();
          setIsAdmin(me.Роль === 'Администратор');
        } catch (e) {
          setIsAdmin(false);
        }

        // 2. Загружаем данные команды
        const data = await getTeamDetails(id);
        setTeamDetails(data);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [id]);

  const getResultColor = (result) => {
    if (result === 'Победа') return 'bg-green-100 text-green-700';
    if (result === 'Ничья') return 'bg-gray-100 text-gray-700';
    return 'bg-red-100 text-red-700';
  };

  if (loading) return <div className="flex items-center justify-center min-h-screen text-gray-500">Загрузка команды...</div>;
  if (error || !teamDetails) return <div className="text-center py-20 text-red-500">Ошибка: {error || 'Команда не найдена'}</div>;

  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4 font-sans">
      <div className="max-w-4xl mx-auto">
        
        <button onClick={() => navigate(-1)} className="text-sm text-blue-600 hover:underline mb-6 inline-flex items-center gap-1">
          ← Вернуться назад
        </button>

        {/* Шапка команды */}
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4 bg-white p-6 rounded-2xl border border-gray-200 shadow-sm">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 bg-gray-900 text-white rounded-xl flex items-center justify-center text-2xl font-bold">
              🛡️
            </div>
            <div>
              <h1 className="text-2xl font-bold text-gray-900">{teamDetails.name}</h1>
              <p className="text-sm text-gray-500">{teamDetails.subtitle}</p>
            </div>
          </div>
          
          {isAdmin && (
            <div className="flex gap-3">
              <button className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700">Подать заявку</button>
              <button className="px-4 py-2 text-sm font-medium text-white bg-green-600 rounded-lg hover:bg-green-700">Добавить игрока</button>
            </div>
          )}
        </div>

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
              <p className="text-sm text-gray-500">Заявленные игроки на текущий сезон</p>
            </div>
            <span className="bg-gray-100 text-gray-600 text-xs px-3 py-1 rounded-full font-medium">
              {teamDetails.players.length} игроков
            </span>
          </div>
          
          {teamDetails.players.length === 0 ? (
            <p className="text-gray-500 text-sm py-4">В команде пока нет игроков.</p>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-200 text-sm text-gray-500">
                  <th className="pb-3 font-medium w-1/2">Игрок</th>
                  <th className="pb-3 font-medium text-center">№</th>
                  <th className="pb-3 font-medium">Позиция</th>
                  {isAdmin && <th className="pb-3 font-medium text-right">Действия</th>}
                </tr>
              </thead>
              <tbody>
                {teamDetails.players.map((p) => (
                  <tr key={p.id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50">
                    <td className="py-3 flex items-center gap-3">
                      <div className="w-10 h-10 bg-gray-200 text-gray-600 rounded-full flex items-center justify-center font-bold text-sm">
                        {p.avatar}
                      </div>
                      <Link to={`/player/${p.id}`} className="font-medium text-blue-600 hover:underline">
                          {p.name}
                      </Link>
                    </td>
                    <td className="py-3 text-center text-sm text-gray-900 font-bold">{p.number}</td>
                    <td className="py-3 text-sm text-gray-500">{p.role}</td>
                    {isAdmin && (
                      <td className="py-3 text-right">
                        <button className="text-blue-500 hover:text-blue-700 mr-3">✏️</button>
                        <button className="text-red-500 hover:text-red-700">🗑️</button>
                      </td>
                    )}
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