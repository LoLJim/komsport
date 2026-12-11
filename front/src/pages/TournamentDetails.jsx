import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { getTournamentById, getStandings, getBracket } from '../api';

export default function TournamentDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [tournament, setTournament] = useState(null);
  const [standingsData, setStandingsData] = useState([]);
  const [bracketData, setBracketData] = useState([]);
  const [loading, setLoading] = useState(true);

  const tableRef = useRef(null);
  const playoffRef = useRef(null);
  const resultsRef = useRef(null);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const tournamentData = await getTournamentById(id);
        if (tournamentData) {
          setTournament({
            id: tournamentData.id_Соревнования,
            title: tournamentData.Название,
            description: tournamentData.Описание || tournamentData.Место_проведения || '',
            sport: 'Футбол'
          });
        } else {
          setTournament({ title: 'Турнир не найден', description: '' });
          setLoading(false);
          return;
        }

        try {
          const standings = await getStandings(id);
          setStandingsData(standings);
        } catch (e) {
          console.error('Ошибка загрузки таблицы:', e);
          setStandingsData([]);
        }

        try {
          const bracket = await getBracket(id);
          setBracketData(bracket);
        } catch (e) {
          console.error('Ошибка загрузки сетки:', e);
          setBracketData([]);
        }
      } catch (err) {
        console.error('Ошибка загрузки:', err);
        setTournament({ title: 'Турнир не найден', description: '' });
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [id]);

  const handleBack = () => {
    navigate(-1);
  };

  const scrollToSection = (ref) => {
    if (ref.current) {
      const yOffset = -80; 
      const y = ref.current.getBoundingClientRect().top + window.pageYOffset + yOffset;
      window.scrollTo({ top: y, behavior: 'smooth' });
    }
  };

  if (loading) return <div className="text-center py-20 text-gray-500">Загрузка турнира...</div>;
  if (!tournament) return <div className="text-center py-20 text-red-500">Турнир не найден</div>;

  // Формируем таблицу из данных API
  const tableData = standingsData.length > 0
    ? standingsData.map((s, idx) => ({
        pos: s.Номер_места_команды || idx + 1,
        team: s.Команда?.Название || 'Команда ' + (idx + 1),
        games: 0, wins: 0, draws: 0, loses: 0,
        goals: '0:0', diff: '+0',
        points: s.Очки_команды || 0,
      }))
    : [
        { pos: 1, team: 'Компорт', games: 7, wins: 7, draws: 0, loses: 0, goals: '21:0', diff: '+21', points: 21 },
        { pos: 2, team: 'Динамо-Юниор', games: 7, wins: 6, draws: 0, loses: 1, goals: '18:6', diff: '+12', points: 18 },
        { pos: 3, team: 'Локомотив-2', games: 7, wins: 5, draws: 0, loses: 2, goals: '15:6', diff: '+9', points: 15 },
        { pos: 4, team: 'Спартак-Арена', games: 7, wins: 4, draws: 0, loses: 3, goals: '13:11', diff: '+2', points: 12 },
      ];

  const teamCount = standingsData.length > 0 ? standingsData.length : 4;

  // Формируем результаты из сетки плей-офф
  const resultsData = bracketData.length > 0
    ? bracketData.map((b, idx) => ({
        id: b.id_Сетки,
        date: '',
        home: 'Команда ' + (idx * 2 + 1),
        score: '0:0',
        away: 'Команда ' + (idx * 2 + 2),
        stage: b.Название_этапа || 'Этап ' + (idx + 1),
      }))
    : [
        { id: 1, date: '12 окт 2026', home: 'Компорт', score: '3:1', away: 'Динамо-Юниор', stage: '1/4 финала' },
        { id: 2, date: '12 окт 2026', home: 'Локомотив-2', score: '2:0', away: 'ЦСКА-Юниор', stage: '1/4 финала' },
      ];

  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4 font-sans">
      <div className="max-w-6xl mx-auto">
        
        <button onClick={handleBack} className="text-sm text-blue-600 hover:underline mb-6 inline-flex items-center gap-1">
          ← Вернуться к таблицам
        </button>

        <div className="bg-white border border-gray-200 rounded-2xl p-6 shadow-sm mb-6">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">{tournament.title}</h1>
          <p className="text-gray-500">{tournament.description}</p>
        </div>

        <div className="sticky top-16 z-40 bg-gray-50/90 backdrop-blur-sm py-4 mb-6 border-b border-gray-200 flex gap-6">
          <button onClick={() => scrollToSection(tableRef)} className="text-sm font-medium text-gray-500 hover:text-blue-600 transition-colors">
            Таблица
          </button>
          <button onClick={() => scrollToSection(playoffRef)} className="text-sm font-medium text-gray-500 hover:text-blue-600 transition-colors">
            Сетка плей-офф
          </button>
          <button onClick={() => scrollToSection(resultsRef)} className="text-sm font-medium text-gray-500 hover:text-blue-600 transition-colors">
            Результаты
          </button>
        </div>

        {/* БЛОК 1: ТАБЛИЦА */}
        <div ref={tableRef} className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden mb-12 scroll-mt-24">
          <div className="p-6 border-b border-gray-100 flex justify-between items-center">
            <div>
              <h2 className="text-lg font-bold text-gray-900">Таблица</h2>
              <p className="text-sm text-gray-500">Результаты турнира</p>
            </div>
            <span className="px-3 py-1 text-xs font-medium text-green-700 bg-green-50 rounded-md">{teamCount} команд</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wider">
                  <th className="py-3 px-4 font-medium text-center w-12">#</th>
                  <th className="py-3 px-4 font-medium">Команда</th>
                  <th className="py-3 px-4 font-medium text-center">И</th>
                  <th className="py-3 px-4 font-medium text-center">В</th>
                  <th className="py-3 px-4 font-medium text-center">Н</th>
                  <th className="py-3 px-4 font-medium text-center">П</th>
                  <th className="py-3 px-4 font-medium text-center">Голы</th>
                  <th className="py-3 px-4 font-medium text-center">РМ</th>
                  <th className="py-3 px-4 font-medium text-center">О</th>
                </tr>
              </thead>
              <tbody>
                {tableData.map((row) => (
                  <tr key={row.pos} className="border-b border-gray-100 last:border-0 hover:bg-gray-50">
                    <td className="py-4 px-4 text-center">
                      <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold ${
                        row.pos === 1 ? 'bg-yellow-100 text-yellow-700' : 
                        row.pos === 2 ? 'bg-gray-100 text-gray-600' : 
                        row.pos === 3 ? 'bg-orange-100 text-orange-700' : 'bg-gray-50 text-gray-500'
                      }`}>{row.pos}</span>
                    </td>
                    <td className="py-4 px-4 font-medium text-gray-900">{row.team}</td>
                    <td className="py-4 px-4 text-center text-sm text-gray-600">{row.games}</td>
                    <td className="py-4 px-4 text-center text-sm text-gray-600">{row.wins}</td>
                    <td className="py-4 px-4 text-center text-sm text-gray-600">{row.draws}</td>
                    <td className="py-4 px-4 text-center text-sm text-gray-600">{row.loses}</td>
                    <td className="py-4 px-4 text-center text-sm text-gray-600">{row.goals}</td>
                    <td className="py-4 px-4 text-center text-sm text-gray-600">{row.diff}</td>
                    <td className="py-4 px-4 text-center font-bold text-gray-900">{row.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* БЛОК 2: СЕТКА ПЛЕЙ-ОФФ */}
        <div ref={playoffRef} className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden mb-12 scroll-mt-24">
          <div className="p-6 border-b border-gray-100 flex justify-between items-center">
            <div>
              <h2 className="text-lg font-bold text-gray-900">Сетка плей-офф</h2>
              <p className="text-sm text-gray-500">1/4 финала</p>
            </div>
          </div>
          <div className="p-6 text-center text-gray-500">
            Сетка плей-офф находится в разработке. Скоро здесь появятся реальные матчи!
          </div>
        </div>

        {/* БЛОК 3: РЕЗУЛЬТАТЫ */}
        <div ref={resultsRef} className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden mb-12 scroll-mt-24">
          <div className="p-6 border-b border-gray-100">
            <h2 className="text-lg font-bold text-gray-900">Результаты матчей</h2>
            <p className="text-sm text-gray-500">Все сыгранные матчи турнира</p>
          </div>
          <div className="divide-y divide-gray-100">
            {resultsData.map((match) => (
              <div key={match.id} className="p-4 flex flex-col md:flex-row justify-between items-center gap-4 hover:bg-gray-50">
                <div className="text-sm text-gray-500 w-32 text-left">{match.date}</div>
                <div className="flex-1 flex justify-center items-center gap-4 w-full md:w-auto">
                  <span className="text-sm font-medium text-gray-900 text-right flex-1">{match.home}</span>
                  <span className="px-3 py-1 bg-gray-100 rounded-md font-bold text-gray-900 text-sm min-w-[50px] text-center">{match.score}</span>
                  <span className="text-sm font-medium text-gray-900 text-left flex-1">{match.away}</span>
                </div>
                <div className="text-xs text-blue-600 font-medium w-32 text-right">{match.stage}</div>
              </div>
            ))}
          </div>
        </div>

      </div>
    </div>
  );
}