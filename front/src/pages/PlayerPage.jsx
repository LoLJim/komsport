import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { getPlayerDetails } from '../api';
import Avatar from '../components/Avatar';
import { uploadUrl } from '../utils/uploadUtils';


export default function PlayerPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [player, setPlayer] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const fetchPlayer = async () => {
      try {
        const data = await getPlayerDetails(id);
        setPlayer(data);
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };
    fetchPlayer();
  }, [id]);

  const getStatusColor = (status) => {
    if (status === 'Завершен') return 'bg-gray-100 text-gray-600';
    if (status === 'Идет') return 'bg-orange-50 text-orange-600';
    return 'bg-blue-50 text-blue-600';
  };

  if (loading) return <div className="flex items-center justify-center min-h-screen text-gray-500">Загрузка профиля...</div>;
  if (error || !player) return <div className="text-center py-20 text-red-500">Ошибка: {error || 'Игрок не найден'}</div>;

  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4 font-sans">
      <div className="max-w-4xl mx-auto">
        
        <button onClick={() => navigate(-1)} className="text-sm text-blue-600 hover:underline mb-6 inline-flex items-center gap-1">
          ← Вернуться назад
        </button>

        {/* Шапка профиля игрока */}
        <div className="bg-white border border-gray-200 rounded-2xl p-6 shadow-sm mb-6 flex flex-col md:flex-row items-start md:items-center gap-6">
          <Avatar src={uploadUrl(player.photo)} name={player.name} size="xl" rounded="lg" />
          <div className="flex-1">
            <div className="flex items-center gap-3 mb-2">
              <h1 className="text-2xl font-bold text-gray-900">{player.name}</h1>
              <span className="px-2.5 py-1 text-xs font-medium text-blue-600 bg-blue-50 rounded-md">
                {player.role}
              </span>
            </div>
            
            <div className="grid grid-cols-2 md:grid-cols-4 gap-x-4 gap-y-4 text-sm mt-4">
              <div>
                <span className="text-gray-400 block mb-0.5">Возраст</span>
                <span className="font-medium text-gray-900">{player.age || 'Не указан'}</span>
              </div>
              <div>
                <span className="text-gray-400 block mb-0.5">Пол</span>
                <span className="font-medium text-gray-900">{player.gender}</span>
              </div>
              <div>
                <span className="text-gray-400 block mb-0.5">Рост</span>
                <span className="font-medium text-gray-900">{player.height ? `${player.height} см` : 'Не указан'}</span>
              </div>
              <div>
                <span className="text-gray-400 block mb-0.5">Вес</span>
                <span className="font-medium text-gray-900">{player.weight ? `${player.weight} кг` : 'Не указан'}</span>
              </div>
              <div>
                <span className="text-gray-400 block mb-0.5">Ранг</span>
                <span className="font-medium text-gray-900">{player.rank}</span>
              </div>
              <div className="col-span-2">
                <span className="text-gray-400 block mb-0.5">Команда</span>
                <span className="font-medium text-gray-900">
                  {player.team ? (
                    <span 
                      onClick={() => navigate(`/team/${player.teamId}`)} 
                      className="text-blue-600 hover:underline cursor-pointer"
                    >
                      {player.team}
                    </span>
                  ) : 'Не указана'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Статистика */}
        <div className="bg-white border border-gray-200 rounded-2xl p-6 shadow-sm mb-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Личная статистика</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {player.stats.map((stat, idx) => (
              <div key={idx} className="bg-gray-50 p-5 rounded-xl border border-gray-100 flex flex-col justify-center">
                <p className="text-sm text-gray-500 mb-2">{stat.label}</p>
                <p className="text-3xl font-bold text-blue-600">{stat.value}</p>
              </div>
            ))}
          </div>
        </div>

        {/* История турниров */}
        <div className="bg-white border border-gray-200 rounded-2xl p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-gray-900 mb-1">История турниров</h2>
          <p className="text-sm text-gray-500 mb-4">Турниры, в которых игрок принимал участие</p>
          
          {player.tournamentsHistory.length === 0 ? (
            <div className="text-center py-6 bg-gray-50 rounded-lg border border-dashed border-gray-300">
              <p className="text-gray-500 text-sm">Игрок пока не участвовал в турнирах.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-gray-200 text-sm text-gray-500">
                    <th className="pb-3 font-medium">Дата</th>
                    <th className="pb-3 font-medium">Турнир</th>
                    <th className="pb-3 font-medium">Результат</th>
                    <th className="pb-3 font-medium text-right">Статус</th>
                  </tr>
                </thead>
                <tbody>
                  {player.tournamentsHistory.map((tour) => (
                    <tr key={tour.id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50">
                      <td className="py-4 text-sm text-gray-500">{tour.date}</td>
                      <td className="py-4 font-medium text-gray-900">{tour.title}</td>
                      <td className="py-4 text-sm text-gray-600">{tour.place}</td>
                      <td className="py-4 text-right">
                        <span className={`px-2.5 py-1 rounded-md text-xs font-medium ${getStatusColor(tour.status)}`}>
                          {tour.status}
                        </span>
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