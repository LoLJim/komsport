import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { getTournamentById, getStandings, getBracket, downloadProtocol, downloadResults } from '../api';
import DownloadButton from '../components/DownloadButton';
import { BracketNode, MatchCard, formatScore } from '../components/Bracket';
import { formatDate, getEventStatusColor } from '../utils/eventUtils';
import { uploadUrl } from '../utils/uploadUtils';

// Все матчи этапа вместе с вложенными этапами
const collectMatches = (node) => [...node.matches, ...node.children.flatMap(collectMatches)];

const SYSTEM_LABELS = {
  'Олимпийская': 'Олимпийская система',
  'Круговая': 'Круговая система',
  'Зачет': 'Зачет по результату',
};

const placeBadge = (place) => {
  const color = place === 1 ? 'bg-yellow-100 text-yellow-700'
    : place === 2 ? 'bg-gray-100 text-gray-600'
    : place === 3 ? 'bg-orange-100 text-orange-700'
    : 'bg-gray-50 text-gray-500';
  return (
    <span className={`inline-flex items-center justify-center min-w-6 h-6 px-1 rounded-full text-xs font-bold ${color}`}>
      {place ?? '—'}
    </span>
  );
};

export default function TournamentDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  
  const [tournament, setTournament] = useState(null);
  const [standings, setStandings] = useState(null);
  const [bracket, setBracket] = useState(null);
  const [categoryKey, setCategoryKey] = useState(null);
  const [needAuth, setNeedAuth] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const tableRef = useRef(null);
  const playoffRef = useRef(null);
  const resultsRef = useRef(null);

  useEffect(() => {
    const fetchData = async () => {
      try {
        // 1. Информация о турнире
        setTournament(await getTournamentById(id));

        // 2. Таблица и сетка (только для зарегистрированных)
        try {
          const [standingsData, bracketData] = await Promise.all([getStandings(id), getBracket(id)]);
          setStandings(standingsData);
          setBracket(bracketData);
        } catch (e) {
          if (e.status === 401) setNeedAuth(true);
          else throw e;
        }
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [id]);

  const scrollToSection = (ref) => {
    if (ref.current) {
      const yOffset = -80; 
      const y = ref.current.getBoundingClientRect().top + window.pageYOffset + yOffset;
      window.scrollTo({ top: y, behavior: 'smooth' });
    }
  };

  // --- Категории: вкладки только для тех, где есть участники или сетка ---
  const roots = bracket?.roots || [];
  const participants = standings?.participants || [];
  const used = new Set([
    ...participants.map(p => p.categoryId ?? 'none'),
    ...roots.map(r => r.categoryId ?? 'none'),
  ]);
  const categoryOptions = [
    ...(standings?.categories || []).filter(c => used.has(c.id)).map(c => ({ key: c.id, name: c.name })),
    ...(used.has('none') ? [{ key: 'none', name: standings?.categories?.length ? 'Без категории' : 'Общий зачет' }] : []),
  ];
  const activeKey = categoryOptions.some(o => o.key === categoryKey) ? categoryKey : categoryOptions[0]?.key;
  const inCategory = (catId) => (catId ?? 'none') === activeKey;

  const categoryParticipants = participants.filter(p => inCategory(p.categoryId));
  const categoryRoots = roots.filter(r => inCategory(r.categoryId));
  const playedMatches = categoryRoots
    .flatMap(collectMatches)
    .filter(m => m.status === 'Завершен' && !m.isBye)
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  const isResultsOnly = standings?.system === 'Зачет';
  const isRoundRobin = standings?.system === 'Круговая';
  const isTeam = standings?.isTeam;

  if (loading) return <div className="text-center py-20 text-gray-500">Загрузка турнира...</div>;
  if (error || !tournament) return <div className="text-center py-20 text-red-500">Ошибка: {error || 'Турнир не найден'}</div>;

  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4 font-sans">
      <div className="max-w-6xl mx-auto">
        
        <button onClick={() => navigate(-1)} className="text-sm text-blue-600 hover:underline mb-6 inline-flex items-center gap-1">
          ← Вернуться к таблицам
        </button>

        <div className="bg-white border border-gray-200 rounded-2xl p-6 shadow-sm mb-6">
          {tournament.Изображение && (
            <img src={uploadUrl(tournament.Изображение)} alt={tournament.Название} className="w-full max-h-64 object-cover rounded-xl mb-4" />
          )}

          <div className="flex flex-wrap items-center gap-2 mb-3">
            <span className={`px-2.5 py-1 rounded-md text-xs font-medium ${getEventStatusColor(tournament.Статус)}`}>{tournament.Статус}</span>
            {standings && <span className="px-2.5 py-1 rounded-md text-xs font-medium bg-gray-100 text-gray-600">{SYSTEM_LABELS[standings.system]}</span>}
          </div>
          <h1 className="text-3xl font-bold text-gray-900 mb-2">{tournament.Название}</h1>
          <p className="text-gray-500">{formatDate(tournament.Дата_проведения)}{tournament.Адрес ? ` • ${tournament.Адрес}` : ''}</p>
          {tournament.Описание && <p className="text-gray-500 mt-2">{tournament.Описание}</p>}

          {!needAuth && (
            <div className="flex flex-wrap gap-2 mt-4">
              <DownloadButton onDownload={() => downloadProtocol(id)}>🧾 Протокол (PDF)</DownloadButton>
              <DownloadButton onDownload={() => downloadResults(id)}>📊 Результаты (Excel)</DownloadButton>
            </div>
          )}
        </div>

        {needAuth ? (
          <div className="p-4 text-sm text-blue-700 bg-blue-50 border border-blue-200 rounded-xl">
            Турнирные таблицы доступны только зарегистрированным пользователям.{' '}
            <Link to="/login" className="font-medium underline">Войдите</Link> или{' '}
            <Link to="/register" className="font-medium underline">зарегистрируйтесь</Link>.
          </div>
        ) : (
          <>
            {/* --- НАВИГАЦИЯ И КАТЕГОРИИ --- */}
            <div className="sticky top-16 z-40 bg-gray-50/90 backdrop-blur-sm py-4 mb-6 border-b border-gray-200 flex flex-wrap items-center gap-6">
              <button onClick={() => scrollToSection(tableRef)} className="text-sm font-medium text-gray-500 hover:text-blue-600 transition-colors">Таблица</button>
              {!isResultsOnly && (
                <>
                  <button onClick={() => scrollToSection(playoffRef)} className="text-sm font-medium text-gray-500 hover:text-blue-600 transition-colors">{isRoundRobin ? 'Туры' : 'Сетка'}</button>
                  <button onClick={() => scrollToSection(resultsRef)} className="text-sm font-medium text-gray-500 hover:text-blue-600 transition-colors">Результаты</button>
                </>
              )}
              {categoryOptions.length > 1 && (
                <div className="flex flex-wrap gap-1 md:ml-auto">
                  {categoryOptions.map(o => (
                    <button
                      key={o.key}
                      onClick={() => setCategoryKey(o.key)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg ${o.key === activeKey ? 'bg-blue-600 text-white' : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'}`}
                    >
                      {o.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* --- ТАБЛИЦА --- */}
            <div ref={tableRef} className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden mb-12 scroll-mt-24">
              <div className="p-6 border-b border-gray-100 flex justify-between items-center">
                <div>
                  <h2 className="text-lg font-bold text-gray-900">{isResultsOnly ? 'Зачетная таблица' : 'Таблица'}</h2>
                  <p className="text-sm text-gray-500">{categoryOptions.find(o => o.key === activeKey)?.name || 'Результаты турнира'}</p>
                </div>
                <span className="px-3 py-1 text-xs font-medium text-green-700 bg-green-50 rounded-md">
                  {isTeam ? `${standings?.teams.length || 0} команд` : `${categoryParticipants.length} участников`}
                </span>
              </div>

              {(isTeam ? standings?.teams.length : categoryParticipants.length) ? (
                <div className="overflow-x-auto">
                  {isTeam ? (
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wider">
                          <th className="py-3 px-4 font-medium text-center w-12">#</th>
                          <th className="py-3 px-4 font-medium">Команда</th>
                          <th className="py-3 px-4 font-medium text-center">И</th>
                          <th className="py-3 px-4 font-medium text-center">В</th>
                          <th className="py-3 px-4 font-medium text-center">Н</th>
                          <th className="py-3 px-4 font-medium text-center">П</th>
                          <th className="py-3 px-4 font-medium text-center">Мячи</th>
                          <th className="py-3 px-4 font-medium text-center">Очки</th>
                        </tr>
                      </thead>
                      <tbody>
                        {standings.teams.map(row => (
                          <tr key={row.id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50">
                            <td className="py-4 px-4 text-center">{placeBadge(row.place)}</td>
                            <td className="py-4 px-4 font-medium"><Link to={`/team/${row.id}`} className="text-gray-900 hover:text-blue-600">{row.name}</Link></td>
                            <td className="py-4 px-4 text-center text-sm text-gray-600">{row.games}</td>
                            <td className="py-4 px-4 text-center text-sm text-gray-600">{row.wins}</td>
                            <td className="py-4 px-4 text-center text-sm text-gray-600">{row.draws}</td>
                            <td className="py-4 px-4 text-center text-sm text-gray-600">{row.losses}</td>
                            <td className="py-4 px-4 text-center text-sm text-gray-600">{row.goalsFor}:{row.goalsAgainst}</td>
                            <td className="py-4 px-4 text-center font-bold text-gray-900">{row.points}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-gray-50 text-xs text-gray-500 uppercase tracking-wider">
                          <th className="py-3 px-4 font-medium text-center w-16">Место</th>
                          <th className="py-3 px-4 font-medium">Участник</th>
                          <th className="py-3 px-4 font-medium">Результат</th>
                          {isRoundRobin && <th className="py-3 px-4 font-medium text-center">Очки</th>}
                        </tr>
                      </thead>
                      <tbody>
                        {categoryParticipants.map(row => (
                          <tr key={row.id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50">
                            <td className="py-4 px-4 text-center">{placeBadge(row.place)}</td>
                            <td className="py-4 px-4 font-medium"><Link to={`/player/${row.id}`} className="text-gray-900 hover:text-blue-600">{row.name}</Link></td>
                            <td className="py-4 px-4 text-sm text-gray-600">{row.result || '—'}</td>
                            {isRoundRobin && <td className="py-4 px-4 text-center font-bold text-gray-900">{formatScore(row.points)}</td>}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              ) : (
                <div className="text-center py-8 text-gray-500 text-sm">
                  Таблица пока не сформирована. Результаты появятся после первых матчей.
                </div>
              )}
            </div>

            {!isResultsOnly && (
              <>
                {/* --- СЕТКА / ТУРЫ --- */}
                <div ref={playoffRef} className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden mb-12 scroll-mt-24">
                  <div className="p-6 border-b border-gray-100">
                    <h2 className="text-lg font-bold text-gray-900">{isRoundRobin ? 'Туры' : 'Турнирная сетка'}</h2>
                    <p className="text-sm text-gray-500">{isRoundRobin ? 'Каждый играет с каждым' : 'Победитель матча проходит в следующий этап'}</p>
                  </div>

                  {categoryRoots.length === 0 ? (
                    <div className="p-6 text-center text-gray-500 text-sm">
                      Сетка пока не создана. Она появится после окончания приема заявок.
                    </div>
                  ) : (
                    <div className="p-6 space-y-8">
                      {categoryRoots.map(root => (
                        <div key={root.id}>
                          {root.matches.length === 0 && categoryRoots.length > 1 && (
                            <h3 className="text-sm font-semibold text-gray-700 mb-4">{root.name}</h3>
                          )}
                          {isRoundRobin ? (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                              {root.children.map(tour => (
                                <div key={tour.id} className="border border-gray-200 rounded-lg p-4 bg-gray-50">
                                  <p className="text-xs font-semibold text-gray-500 uppercase mb-3">{tour.name}</p>
                                  <div className="space-y-2">
                                    {tour.matches.map(m => <MatchCard key={m.id} match={m} />)}
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="overflow-x-auto pb-2">
                              <BracketNode node={root} />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* --- РЕЗУЛЬТАТЫ МАТЧЕЙ --- */}
                <div ref={resultsRef} className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden mb-12 scroll-mt-24">
                  <div className="p-6 border-b border-gray-100">
                    <h2 className="text-lg font-bold text-gray-900">Результаты матчей</h2>
                    <p className="text-sm text-gray-500">Сыгранные матчи турнира</p>
                  </div>
                  {playedMatches.length === 0 ? (
                    <div className="p-6 text-center text-gray-500 text-sm">
                      Результаты матчей будут появляться здесь по мере их проведения.
                    </div>
                  ) : (
                    <div className="divide-y divide-gray-100">
                      {playedMatches.map(m => (
                        <div key={m.id} className="px-6 py-3 flex flex-wrap items-center gap-4 text-sm">
                          <span className="w-24 text-gray-400">{formatDate(m.date)}</span>
                          <span className={`flex-1 text-right ${m.winner === m.side1.id ? 'font-bold text-gray-900' : 'text-gray-600'}`}>{m.side1.name}</span>
                          <span className="px-3 py-1 font-bold text-gray-900 bg-gray-100 rounded">{formatScore(m.score1)} : {formatScore(m.score2)}</span>
                          <span className={`flex-1 ${m.winner === m.side2.id ? 'font-bold text-gray-900' : 'text-gray-600'}`}>{m.side2.name}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </>
        )}

      </div>
    </div>
  );
}