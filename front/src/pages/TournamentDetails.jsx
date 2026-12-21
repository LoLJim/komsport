import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { getTournamentById, getStandings, getBracket } from '../api';

export default function TournamentDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  
  const [tournament, setTournament] = useState(null);
  const [standings, setStandings] = useState([]);
  const [bracket, setBracket] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [needAuth, setNeedAuth] = useState(false);

  const tableRef = useRef(null);
  const playoffRef = useRef(null);
  const resultsRef = useRef(null);

  useEffect(() => {
    const fetchData = async () => {
      try {
        // 1. Информация о турнире
        const tourData = await getTournamentById(id);
        setTournament(tourData);

        // 2. Таблица
        try {
          const standingsData = await getStandings(id);
          setStandings(standingsData);
        } catch (e) {
          if (e.status === 401) setNeedAuth(true);
          setStandings([]);
        }

        // 3. Сетка плей-офф
        try {
          const bracketData = await getBracket(id);
          setBracket(bracketData);
        } catch (e) {
          if (e.status === 401) setNeedAuth(true);
          setBracket([]);
        }

      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [id]);

  const handleBack = () => navigate(-1);

  const scrollToSection = (ref) => {
    if (ref.current) {
      const yOffset = -80; 
      const y = ref.current.getBoundingClientRect().top + window.pageYOffset + yOffset;
      window.scrollTo({ top: y, behavior: 'smooth' });
    }
  };

  if (loading) return <div className="text-center py-20 text-gray-500">Загрузка турнира...</div>;
  if (error || !tournament) return <div className="text-center py-20 text-red-500">Ошибка: {error || 'Турнир не найден'}</div>;

  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4 font-sans">
      <div className="max-w-6xl mx-auto">
        
        <button onClick={handleBack} className="text-sm text-blue-600 hover:underline mb-6 inline-flex items-center gap-1">
          ← Вернуться к таблицам
        </button>

        <div className="bg-white border border-gray-200 rounded-2xl p-6 shadow-sm mb-6">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">{tournament.Название}</h1>
          <p className="text-gray-500">{tournament.Описание || 'Описание турнира...'}</p>
        </div>
        
        {needAuth && (
          <div className="mb-6 p-4 text-sm text-blue-700 bg-blue-50 border border-blue-200 rounded-xl">
            Турнирные таблицы доступны только зарегистрированным пользователям.{' '}
            <Link to="/login" className="font-medium underline">Войдите</Link> или{' '}
            <Link to="/register" className="font-medium underline">зарегистрируйтесь</Link>.
          </div>
        )}
        <div className="sticky top-16 z-40 bg-gray-50/90 backdrop-blur-sm py-4 mb-6 border-b border-gray-200 flex gap-6">
          <button onClick={() => scrollToSection(tableRef)} className="text-sm font-medium text-gray-500 hover:text-blue-600 transition-colors">Таблица</button>
          <button onClick={() => scrollToSection(playoffRef)} className="text-sm font-medium text-gray-500 hover:text-blue-600 transition-colors">Сетка плей-офф</button>
          <button onClick={() => scrollToSection(resultsRef)} className="text-sm font-medium text-gray-500 hover:text-blue-600 transition-colors">Результаты</button>
        </div>

        {/* --- ТАБЛИЦА --- */}
        <div ref={tableRef} className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden mb-12 scroll-mt-24">
          <div className="p-6 border-b border-gray-100 flex justify-between items-center">
            <div>
              <h2 className="text-lg font-bold text-gray-900">Таблица</h2>
              <p className="text-sm text-gray-500">Результаты турнира</p>
            </div>
            <span className="px-3 py-1 text-xs font-medium text-green-700 bg-green-50 rounded-md">
              {standings.length} команд
            </span>
          </div>
          
          {standings.length === 0 ? (
            <div className="text-center py-8 text-gray-500 text-sm">
              Таблица пока не сформирована. Результаты появятся после первых матчей.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wider">
                    <th className="py-3 px-4 font-medium text-center w-12">#</th>
                    <th className="py-3 px-4 font-medium">Команда</th>
                    <th className="py-3 px-4 font-medium text-center">Очки</th>
                    <th className="py-3 px-4 font-medium text-center">Место</th>
                  </tr>
                </thead>
                <tbody>
                  {standings.map((row) => (
                    <tr key={row.id_ТаблицаКоманды} className="border-b border-gray-100 last:border-0 hover:bg-gray-50">
                      <td className="py-4 px-4 text-center">
                        <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold ${
                          row.Номер_места_команды === 1 ? 'bg-yellow-100 text-yellow-700' : 
                          row.Номер_места_команды === 2 ? 'bg-gray-100 text-gray-600' : 
                          row.Номер_места_команды === 3 ? 'bg-orange-100 text-orange-700' : 'bg-gray-50 text-gray-500'
                        }`}>{row.Номер_места_команды}</span>
                      </td>
                      <td className="py-4 px-4 font-medium text-gray-900">{row.Команда?.Название || 'Неизвестная команда'}</td>
                      <td className="py-4 px-4 text-center font-bold text-gray-900">{row.Очки_команды}</td>
                      <td className="py-4 px-4 text-center text-sm text-gray-600">{row.Номер_места_команды}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* --- СЕТКА ПЛЕЙ-ОФФ --- */}
        <div ref={playoffRef} className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden mb-12 scroll-mt-24">
          <div className="p-6 border-b border-gray-100 flex justify-between items-center">
            <div>
              <h2 className="text-lg font-bold text-gray-900">Сетка плей-офф</h2>
              <p className="text-sm text-gray-500">Этапы соревнования</p>
            </div>
            <span className="px-3 py-1 text-xs font-medium text-blue-700 bg-blue-50 rounded-md">
              {bracket.length} этапов
            </span>
          </div>

          {bracket.length === 0 ? (
            <div className="p-6 text-center text-gray-500 text-sm">
              Сетка плей-офф пока не создана. Она появится, когда будут известны участники.
            </div>
          ) : (
            <div className="p-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {bracket.map((stage) => (
                  <div key={stage.id_Сетки} className="border border-gray-200 rounded-lg p-4 bg-gray-50">
                    <p className="text-xs font-semibold text-gray-500 uppercase mb-2">{stage.Название_этапа}</p>
                    <p className="text-sm text-gray-700">Уровень вложенности: {stage.Уровень_вложенности}</p>
                    <p className="text-sm text-gray-500 mt-1">Матчи появятся здесь</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* --- РЕЗУЛЬТАТЫ (Заглушка) --- */}
        <div ref={resultsRef} className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden mb-12 scroll-mt-24">
          <div className="p-6 border-b border-gray-100">
            <h2 className="text-lg font-bold text-gray-900">Результаты матчей</h2>
            <p className="text-sm text-gray-500">Все сыгранные матчи турнира</p>
          </div>
          <div className="p-6 text-center text-gray-500 text-sm">
            Результаты матчей будут появляться здесь по мере их проведения.
          </div>
        </div>

      </div>
    </div>
  );
}