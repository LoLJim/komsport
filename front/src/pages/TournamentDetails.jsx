import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';

export default function TournamentDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [tournament, setTournament] = useState(null);

  // Рефы для блоков (чтобы скроллить к ним)
  const tableRef = useRef(null);
  const playoffRef = useRef(null);
  const resultsRef = useRef(null);

  useEffect(() => {
    const saved = localStorage.getItem('adminTournaments');
    if (saved) {
      const all = JSON.parse(saved);
      const found = all.find(t => t.id === Number(id));
      setTournament(found);
    } else {
      setTournament({
        id: 1, title: 'Чемпионат города 2026', sport: 'Футбол', 
        description: 'Любительский сезон в сетке плей-офф — все результаты и расписание команд в одном обзоре.'
      });
    }
  }, [id]);

  const handleBack = () => {
    navigate(-1);
  };

  // Функция для плавного скролла к нужному блоку
  const scrollToSection = (ref) => {
    if (ref.current) {
      // Вычитаем 80px, чтобы шапка (Header) не перекрывала заголовок блока
      const yOffset = -80; 
      const y = ref.current.getBoundingClientRect().top + window.pageYOffset + yOffset;
      window.scrollTo({ top: y, behavior: 'smooth' });
    }
  };

  if (!tournament) return null;

  // --- ДАННЫЕ ДЛЯ ТАБЛИЦЫ ---
  const tableData = [
    { pos: 1, team: 'Компорт', games: 7, wins: 7, draws: 0, loses: 0, goals: '21:0', diff: '+21', points: 21 },
    { pos: 2, team: 'Динамо-Юниор', games: 7, wins: 6, draws: 0, loses: 1, goals: '18:6', diff: '+12', points: 18 },
    { pos: 3, team: 'Локомотив-2', games: 7, wins: 5, draws: 0, loses: 2, goals: '15:6', diff: '+9', points: 15 },
    { pos: 4, team: 'Спартак-Арена', games: 7, wins: 4, draws: 0, loses: 3, goals: '13:11', diff: '+2', points: 12 },
    { pos: 5, team: 'Торпедо-Юниор', games: 7, wins: 3, draws: 0, loses: 4, goals: '9:12', diff: '-3', points: 9 },
    { pos: 6, team: 'ЦСКА-Юниор', games: 7, wins: 2, draws: 0, loses: 5, goals: '8:16', diff: '-8', points: 6 },
    { pos: 7, team: 'Зенит-Юниор', games: 7, wins: 1, draws: 0, loses: 6, goals: '3:18', diff: '-15', points: 3 },
    { pos: 8, team: 'Рубин-Юниор', games: 7, wins: 0, draws: 0, loses: 7, goals: '3:21', diff: '-18', points: 0 },
  ];

  // --- ДАННЫЕ ДЛЯ РЕЗУЛЬТАТОВ ---
  const resultsData = [
    { id: 1, date: '12 окт 2026', home: 'Компорт', score: '3:1', away: 'Динамо-Юниор', stage: '1/4 финала' },
    { id: 2, date: '12 окт 2026', home: 'Локомотив-2', score: '2:0', away: 'ЦСКА-Юниор', stage: '1/4 финала' },
    { id: 3, date: '13 окт 2026', home: 'Спартак-Арена', score: '1:1 (4:3 пен.)', away: 'Торпедо-Юниор', stage: '1/4 финала' },
    { id: 4, date: '13 окт 2026', home: 'Зенит-Юниор', score: '0:2', away: 'Рубин-Юниор', stage: '1/4 финала' },
    { id: 5, date: '18 окт 2026', home: 'Компорт', score: '2:0', away: 'Локомотив-2', stage: '1/2 финала' },
    { id: 6, date: '19 окт 2026', home: 'Спартак-Арена', score: '1:2', away: 'Рубин-Юниор', stage: '1/2 финала' },
  ];

  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4 font-sans">
      <div className="max-w-6xl mx-auto">
        
        {/* Кнопка Назад */}
        <button onClick={handleBack} className="text-sm text-blue-600 hover:underline mb-6 inline-flex items-center gap-1">
          ← Вернуться к таблицам
        </button>

        {/* Шапка турнира */}
        <div className="bg-white border border-gray-200 rounded-2xl p-6 shadow-sm mb-6">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">{tournament.title}</h1>
          <p className="text-gray-500">{tournament.description || 'Описание турнира...'}</p>
        </div>

        {/* Навигация (кнопки скролла) */}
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

        {/* --- БЛОК 1: ТАБЛИЦА --- */}
        <div ref={tableRef} className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden mb-12 scroll-mt-24">
          <div className="p-6 border-b border-gray-100 flex justify-between items-center">
            <div>
              <h2 className="text-lg font-bold text-gray-900">Таблица</h2>
              <p className="text-sm text-gray-500">Результаты турнира</p>
            </div>
            <span className="px-3 py-1 text-xs font-medium text-green-700 bg-green-50 rounded-md">8 команд</span>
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

        {/* --- БЛОК 2: СЕТКА ПЛЕЙ-ОФФ --- */}
        <div ref={playoffRef} className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden mb-12 scroll-mt-24">
          <div className="p-6 border-b border-gray-100 flex justify-between items-center">
            <div>
              <h2 className="text-lg font-bold text-gray-900">Сетка плей-офф</h2>
              <p className="text-sm text-gray-500">1/4 финала</p>
            </div>
            <span className="px-3 py-1 text-xs font-medium text-blue-700 bg-blue-50 rounded-md">7 матчей</span>
          </div>
          
          <div className="p-6 overflow-x-auto">
            <div className="flex gap-8 min-w-[600px]">
              {/* Колонка 1: 1/4 финала */}
              <div className="flex-1 space-y-6">
                <div className="text-center text-xs font-semibold text-gray-500 uppercase mb-2">1/4 финала</div>
                <div className="border rounded-lg p-3 bg-gray-50">
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-sm font-medium text-gray-900">Компорт</span>
                    <span className="font-bold text-sm">3</span>
                  </div>
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-sm text-gray-500">Рубин-Юниор</span>
                    <span className="font-bold text-sm">1</span>
                  </div>
                  <p className="text-xs text-blue-600 mt-2">Победитель: Компорт</p>
                </div>
                <div className="border rounded-lg p-3 bg-gray-50">
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-sm font-medium text-gray-900">Локомотив-2</span>
                    <span className="font-bold text-sm">2</span>
                  </div>
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-sm text-gray-500">ЦСКА-Юниор</span>
                    <span className="font-bold text-sm">0</span>
                  </div>
                  <p className="text-xs text-blue-600 mt-2">Победитель: Локомотив-2</p>
                </div>
                <div className="border rounded-lg p-3 bg-gray-50">
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-sm font-medium text-gray-900">Спартак-Арена</span>
                    <span className="font-bold text-sm">1 (4)</span>
                  </div>
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-sm text-gray-500">Торпедо-Юниор</span>
                    <span className="font-bold text-sm">1 (3)</span>
                  </div>
                  <p className="text-xs text-blue-600 mt-2">Победитель: Спартак-Арена</p>
                </div>
                <div className="border rounded-lg p-3 bg-gray-50">
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-sm font-medium text-gray-900">Зенит-Юниор</span>
                    <span className="font-bold text-sm">0</span>
                  </div>
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-sm text-gray-500">Динамо-Юниор</span>
                    <span className="font-bold text-sm">2</span>
                  </div>
                  <p className="text-xs text-blue-600 mt-2">Победитель: Динамо-Юниор</p>
                </div>
              </div>

              {/* Колонка 2: 1/2 финала */}
              <div className="flex-1 space-y-12 flex flex-col justify-center">
                <div className="text-center text-xs font-semibold text-gray-500 uppercase mb-2">1/2 финала</div>
                <div className="border rounded-lg p-3 bg-gray-50">
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-sm font-medium text-gray-900">Компорт</span>
                    <span className="font-bold text-sm">2</span>
                  </div>
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-sm text-gray-500">Локомотив-2</span>
                    <span className="font-bold text-sm">0</span>
                  </div>
                  <p className="text-xs text-blue-600 mt-2">Победитель: Компорт</p>
                </div>
                <div className="border rounded-lg p-3 bg-gray-50">
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-sm font-medium text-gray-900">Спартак-Арена</span>
                    <span className="font-bold text-sm">1</span>
                  </div>
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-sm text-gray-500">Динамо-Юниор</span>
                    <span className="font-bold text-sm">2</span>
                  </div>
                  <p className="text-xs text-blue-600 mt-2">Победитель: Динамо-Юниор</p>
                </div>
              </div>

              {/* Колонка 3: Финал */}
              <div className="flex-1 space-y-12 flex flex-col justify-center">
                <div className="text-center text-xs font-semibold text-gray-500 uppercase mb-2">Финал</div>
                <div className="border rounded-lg p-3 bg-gray-50">
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-sm font-medium text-gray-900">Компорт</span>
                    <span className="font-bold text-sm">?</span>
                  </div>
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-sm text-gray-500">Динамо-Юниор</span>
                    <span className="font-bold text-sm">?</span>
                  </div>
                  <p className="text-xs text-gray-400 mt-2 italic">Матч еще не сыгран</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* --- БЛОК 3: РЕЗУЛЬТАТЫ --- */}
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