import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AccountSettings from '../components/AccountSettings';
import { getMe, getUserRoleInfo, getJudgeMatches, logoutUser, updateMatchProtocol } from '../api';
import { useToast } from '../context/ToastContext';
import JudgeResults from '../components/JudgeResults';
import CabinetMobileNav from '../components/CabinetMobileNav';


export default function JudgePanel() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState('matches');
  const [selectedMatch, setSelectedMatch] = useState(null);
  const [assignedMatches, setAssignedMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [judgeName, setJudgeName] = useState({ firstName: '', lastName: '' });
  const [judgeId, setJudgeId] = useState(null);
  
  // Состояние для редактируемого протокола
  const [protocolData, setProtocolData] = useState({
    homeScore: 0, awayScore: 0, timer: '00:00',
    homeFouls: 0, awayFouls: 0, comment: '', status: 'Ожидает'
  });

  useEffect(() => {
    const initData = async () => {
      try {
        const me = await getMe();
        setJudgeName({ firstName: me.Имя, lastName: me.Фамилия });
        
        const roleInfo = await getUserRoleInfo(me.id_Пользователя);
        if (!roleInfo.judgeId) {
          // Не подставляем чужой ID — показываем пустое расписание
          showToast('Профиль судьи не найден. Обратитесь к администратору.', 'error');
          return;
        }
        const currentJudgeId = roleInfo.judgeId;
        setJudgeId(currentJudgeId);

        const data = await getJudgeMatches(currentJudgeId);
        const formatted = data.map(m => ({
          id: m.id,
          time: m.time || '00:00',
          location: m.location || 'Не указано',
          homeTeam: m.homeTeam || 'Команда А',
          awayTeam: m.awayTeam || 'Команда Б',
          tournament: m.tournament,
          homeScore: m.homeScore || 0,
          awayScore: m.awayScore || 0,
          timer: m.timer || '00:00',
          homeFouls: m.homeFouls || 0,
          awayFouls: m.awayFouls || 0,
          comment: m.comment || '',
          status: m.status || 'Ожидает',
          date: m.date,
          stage: m.stage || '',
          resultType: m.resultType || 'Счет',
          knockout: Boolean(m.knockout),
          ready: m.ready !== false
        }));
        setAssignedMatches(formatted);
      } catch (err) {
        if (err.status === 401) {
          navigate('/login');
        } else if (err.status === 403) {
          // Вошел не судья (например, участник открыл /judge вручную)
          navigate('/');
        } else {
          console.error('Ошибка загрузки:', err);
        }
      } finally {
        setLoading(false);
      }
    };
    initData();
  }, [navigate]);

  const handleLogout = async () => {
    try {
      await logoutUser();
      navigate('/login');
    } catch (err) {
      console.error('Ошибка выхода:', err);
    }
  };

  // При выборе матча копируем его данные в protocolData
  const handleSelectMatch = (match) => {
    if (selectedMatch?.id === match.id) {
      setSelectedMatch(null);
    } else {
      setSelectedMatch(match);
      setProtocolData({
        homeScore: match.homeScore,
        awayScore: match.awayScore,
        timer: match.timer,
        homeFouls: match.homeFouls,
        awayFouls: match.awayFouls,
        comment: match.comment,
        status: match.status
      });
    }
  };

  // Изменение счёта
  const changeScore = (team, delta) => {
    setProtocolData(prev => ({
      ...prev,
      [team === 'home' ? 'homeScore' : 'awayScore']: Math.max(0, prev[team === 'home' ? 'homeScore' : 'awayScore'] + delta)
    }));
  };

  // Изменение нарушений
  const changeFouls = (team, delta) => {
    setProtocolData(prev => ({
      ...prev,
      [team === 'home' ? 'homeFouls' : 'awayFouls']: Math.max(0, prev[team === 'home' ? 'homeFouls' : 'awayFouls'] + delta)
    }));
  };

  // Сохранение протокола
  const handleSaveProtocol = async () => {
    if (!selectedMatch) return;
    try {
      await updateMatchProtocol(selectedMatch.id, protocolData);
      
      // Обновляем локальный список матчей
      const updatedMatches = assignedMatches.map(m => 
        m.id === selectedMatch.id ? { ...m, ...protocolData } : m
      );
      setAssignedMatches(updatedMatches);
      
      // Обновляем selectedMatch
      setSelectedMatch(prev => ({ ...prev, ...protocolData }));
      
      showToast('Протокол матча сохранен!', 'success');
    } catch (err) {
      showToast('Ошибка сохранения: ' + err.message, 'error');
    }
  };

  const [currentMonth, setCurrentMonth] = useState(new Date().getMonth());
  const [currentYear, setCurrentYear] = useState(new Date().getFullYear());

  const today = new Date();
  const todayDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const todayMatches = assignedMatches.filter(m => m.date === todayDate);
  const displayMatches = todayMatches.length > 0 ? todayMatches : assignedMatches;

  const changeMonth = (direction) => {
    if (direction === 'prev') {
      if (currentMonth === 0) { setCurrentMonth(11); setCurrentYear(currentYear - 1); } else { setCurrentMonth(currentMonth - 1); }
    } else {
      if (currentMonth === 11) { setCurrentMonth(0); setCurrentYear(currentYear + 1); } else { setCurrentMonth(currentMonth + 1); }
    }
  };

  const monthNames = ['Янв.', 'Фев.', 'Март', 'Апр.', 'Май', 'Июнь', 'Июль', 'Авг.', 'Сент.', 'Окт.', 'Нояб.', 'Дек.'];

  const renderCalendar = () => {
    const weekDays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
    const firstDayOfMonth = new Date(currentYear, currentMonth, 1);
    const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
    let startDayOfWeek = firstDayOfMonth.getDay();
    if (startDayOfWeek === 0) startDayOfWeek = 7;
    const days = [];
    for (let i = 1; i < startDayOfWeek; i++) days.push(null);
    for (let i = 1; i <= daysInMonth; i++) days.push(i);

    return (
      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-sm">
        <div className="flex justify-between items-center p-4 border-b border-gray-100">
          <button onClick={() => changeMonth('prev')} className="text-sm text-blue-600 hover:text-blue-800 font-medium flex items-center gap-1 px-2 py-1 rounded hover:bg-blue-50 transition-colors">
            <span>◀</span> {monthNames[currentMonth === 0 ? 11 : currentMonth - 1]}
          </button>
          <h2 className="text-lg font-bold text-gray-900">{monthNames[currentMonth]} {currentYear}</h2>
          <button onClick={() => changeMonth('next')} className="text-sm text-blue-600 hover:text-blue-800 font-medium flex items-center gap-1 px-2 py-1 rounded hover:bg-blue-50 transition-colors">
            {monthNames[currentMonth === 11 ? 0 : currentMonth + 1]} <span>▶</span>
          </button>
        </div>
        <div className="grid grid-cols-7 border-b border-gray-100">
          {weekDays.map((day, idx) => (
            <div key={idx} className="py-2 text-center text-xs font-semibold text-gray-700 bg-gray-50 border-r border-gray-100 last:border-r-0">{day}</div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map((day, idx) => {
            const dateString = day ? `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}` : null;
            const matchesOnDay = dateString ? assignedMatches.filter(m => m.date === dateString) : [];
            return (
              <div key={idx} className="min-h-[120px] border-r border-b border-gray-100 p-1.5 flex flex-col relative last:border-r-0">
                {day && (
                  <>
                    <span className="text-xs text-gray-500 mb-1 font-medium">{day}</span>
                    <div className="flex-1 flex flex-col gap-1 overflow-y-auto">
                      {matchesOnDay.map((match, i) => (
                        <div key={i} className="flex items-start gap-1 cursor-pointer group bg-gray-50 p-1 rounded hover:bg-blue-50 transition-colors" title={`${match.homeTeam} - ${match.awayTeam}`}>
                          <div className="w-2 h-2 rounded-full bg-orange-400 flex-shrink-0 mt-1"></div>
                          <div className="flex flex-col">
                            <span className="text-[10px] text-gray-700 leading-tight font-medium group-hover:text-blue-600 truncate">{match.tournament}</span>
                            <span className="text-[9px] text-gray-500">{match.time}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const menuItems = [
    { id: 'matches', label: 'Мои матчи', icon: '⚖️' },
    { id: 'calendar', label: 'Календарь', icon: '📅' },
    { id: 'results', label: 'Зачет', icon: '🏁' },
    { id: 'settings', label: 'Настройки', icon: '⚙️' },
  ];


  if (loading) return <div className="flex items-center justify-center min-h-screen text-gray-500">Загрузка расписания...</div>;

  return (
    <div className="flex min-h-screen bg-gray-50 font-sans">
      <aside className="w-64 bg-white border-r border-gray-200 flex-col justify-between hidden md:flex sticky top-0 h-screen">
        <div>
          <div className="h-16 flex items-center px-6 border-b border-gray-100">
            <Link to="/" className="flex items-center gap-2">
              <div className="flex items-center justify-center w-7 h-7 bg-blue-600 rounded-md">
                <span className="text-sm font-bold text-white">A</span>
              </div>
              <span className="text-lg font-bold text-gray-900">Комспорт</span>
            </Link>
          </div>
          <div className="p-4">
            <div className="flex items-center gap-3 mb-6 px-2">
              <div className="flex items-center justify-center w-10 h-10 text-sm font-bold text-white bg-gray-800 rounded-full">
                {judgeName.firstName?.[0] || 'А'}{judgeName.lastName?.[0] || 'И'}
              </div>
              <div>
                <h3 className="font-semibold text-gray-900 text-sm">{judgeName.firstName} {judgeName.lastName}</h3>
                <p className="text-xs text-gray-500">Судья</p>
              </div>
            </div>
            <nav className="space-y-1">
              <button onClick={() => { setActiveTab('matches'); setSelectedMatch(null); }} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${activeTab === 'matches' ? 'bg-blue-50 text-blue-700' : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'}`}>
                <span>⚖️</span> Мои матчи
              </button>
              <button onClick={() => { setActiveTab('calendar'); setSelectedMatch(null); }} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${activeTab === 'calendar' ? 'bg-blue-50 text-blue-700' : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'}`}>
                <span>📅</span> Календарь
              </button>
              <button onClick={() => { setActiveTab('results'); setSelectedMatch(null); }} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${activeTab === 'results' ? 'bg-blue-50 text-blue-700' : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'}`}>
                <span>🏁</span> Зачет
              </button>
              <button onClick={() => { setActiveTab('settings'); setSelectedMatch(null); }} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${activeTab === 'settings' ? 'bg-blue-50 text-blue-700' : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'}`}>
                <span>⚙️</span> Настройки
              </button>
            </nav>
          </div>
        </div>
        <div className="p-4 border-t border-gray-100">
          <button onClick={handleLogout} className="w-full flex items-center gap-2 px-3 py-2 text-sm font-medium text-gray-600 rounded-lg hover:bg-gray-50 hover:text-gray-900 transition-colors">
            <span>↩</span> Выйти
          </button>
        </div>
      </aside>

      <main className="flex-1 p-8">
        <div className="max-w-7xl mx-auto">
          <CabinetMobileNav
            items={menuItems}
            activeId={activeTab}
            onSelect={(id) => { setActiveTab(id); setSelectedMatch(null); }}
            onLogout={handleLogout}
          />
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
            <div>
              <h1 className="text-2xl font-bold text-gray-900 mb-1">
                {activeTab === 'matches' ? 'Расписание судьи' : activeTab === 'calendar' ? 'Календарь матчей' : activeTab === 'results' ? 'Ввод результатов' : 'Настройки'}
              </h1>
              <p className="text-sm text-gray-500">
                {new Date().toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })}
              </p>
            </div>
          </div>

          {activeTab === 'matches' && (
            <div className={`grid gap-6 ${selectedMatch ? 'grid-cols-1 lg:grid-cols-3' : 'grid-cols-1'}`}>
              <div className={`${selectedMatch ? 'lg:col-span-2' : 'col-span-1'} space-y-4`}>
                <div className="flex justify-between items-center mb-2">
                  <h2 className="text-lg font-semibold text-gray-900">Назначенные матчи</h2>
                  <span className="px-2.5 py-1 text-xs font-medium text-green-700 bg-green-50 rounded-md">
                    {displayMatches.length} матчей
                  </span>
                </div>
                {displayMatches.length > 0 ? (
                  displayMatches.map((match) => {
                    const isSelected = selectedMatch?.id === match.id;
                    return (
                      <div key={match.id} className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm hover:shadow-md transition-shadow">
                        <div className="flex justify-between items-start mb-4">
                          <div className="flex items-center gap-3">
                            <span className="text-sm font-bold text-gray-900 bg-gray-100 px-2 py-1 rounded">{match.time}</span>
                            <span className="text-sm text-gray-500">{match.location}</span>
                          </div>
                          <span className="px-2.5 py-1 text-xs font-medium text-blue-600 bg-blue-50 rounded-md">{match.tournament}{match.stage ? ` • ${match.stage}` : ''}</span>
                        </div>
                        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 mb-4">
                          <div className="text-right">
                            <p className="font-bold text-gray-900">{match.homeTeam}</p>
                            <p className="text-xs text-gray-500">Домашняя</p>
                          </div>
                          <div className="text-gray-400 font-medium text-sm">vs</div>
                          <div className="text-left">
                            <p className="font-bold text-gray-900">{match.awayTeam}</p>
                            <p className="text-xs text-gray-500">Гостевая</p>
                          </div>
                        </div>
                        <div className="flex justify-between items-center pt-4 border-t border-gray-100">
                          <p className="text-sm text-gray-500">
                            {isSelected ? 'Матч выбран для протокола' : 'Матч ожидает открытия'}
                          </p>
                          <button 
                            onClick={() => handleSelectMatch(match)}
                            disabled={!match.ready}
                            className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors disabled:bg-gray-300 disabled:cursor-not-allowed ${
                              isSelected ? 'bg-green-600 text-white hover:bg-green-700' : 'bg-blue-600 text-white hover:bg-blue-700'
                            }`}
                          >
                            {!match.ready ? 'Ожидается соперник' : isSelected ? 'Протокол открыт' : 'Открыть протокол'}
                          </button>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="bg-white border border-gray-200 rounded-xl p-12 text-center shadow-sm">
                    <p className="text-gray-500">На сегодня назначенных матчей нет.</p>
                  </div>
                )}
              </div>

              {selectedMatch && (
                <div className="lg:col-span-1">
                  <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-lg sticky top-8">
                    <div className="flex justify-between items-start mb-6">
                      <div>
                        <h2 className="text-lg font-bold text-gray-900">Протокол матча</h2>
                        <p className="text-xs text-gray-500">{selectedMatch.tournament}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-1 text-xs font-medium text-orange-600 bg-orange-50 rounded-md">Активный</span>
                        <button onClick={() => setSelectedMatch(null)} className="text-gray-400 hover:text-gray-700 bg-gray-50 hover:bg-gray-100 p-1.5 rounded-full transition-colors">✕</button>
                      </div>
                    </div>

                    <div className="mb-6">
                      <p className="text-sm text-gray-500 mb-2">{selectedMatch.resultType === 'Очки' ? 'Результат партии' : 'Счет'}</p>
                      {selectedMatch.resultType === 'Очки' ? (
                        // Шахматы: только 1–0, ½–½, 0–1
                        <div className="grid grid-cols-3 gap-2">
                          {[[1, 0, '1 – 0'], [0.5, 0.5, '½ – ½'], [0, 1, '0 – 1']].map(([home, away, label]) => (
                            <button
                              key={label}
                              onClick={() => setProtocolData(prev => ({ ...prev, homeScore: home, awayScore: away }))}
                              className={`py-3 rounded-lg text-sm font-bold border ${
                                protocolData.homeScore === home && protocolData.awayScore === away
                                  ? 'bg-blue-600 text-white border-blue-600'
                                  : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                              }`}
                            >
                              {label}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="flex items-center justify-center gap-4">
                          <div className="flex flex-col items-center gap-1">
                            <button onClick={() => changeScore('home', 1)} className="w-8 h-8 bg-blue-100 text-blue-600 rounded-full text-lg font-bold hover:bg-blue-200">+</button>
                            <div className="w-16 h-16 bg-gray-50 border border-gray-200 rounded-lg flex items-center justify-center text-2xl font-bold text-gray-900">{protocolData.homeScore}</div>
                            <button onClick={() => changeScore('home', -1)} className="w-8 h-8 bg-gray-100 text-gray-600 rounded-full text-lg font-bold hover:bg-gray-200">-</button>
                          </div>
                          <span className="text-gray-400 text-2xl">:</span>
                          <div className="flex flex-col items-center gap-1">
                            <button onClick={() => changeScore('away', 1)} className="w-8 h-8 bg-blue-100 text-blue-600 rounded-full text-lg font-bold hover:bg-blue-200">+</button>
                            <div className="w-16 h-16 bg-gray-50 border border-gray-200 rounded-lg flex items-center justify-center text-2xl font-bold text-gray-900">{protocolData.awayScore}</div>
                            <button onClick={() => changeScore('away', -1)} className="w-8 h-8 bg-gray-100 text-gray-600 rounded-full text-lg font-bold hover:bg-gray-200">-</button>
                          </div>
                        </div>
                      )}
                      {selectedMatch.knockout && (
                        <p className="mt-2 text-xs text-gray-500">Матч на выбывание: ничья не допускается. При серии пенальти укажите итоговый счет с учетом пенальти.</p>
                      )}
                    </div>


                    <div className="mb-6">
                      <p className="text-sm text-gray-500 mb-2">Таймер</p>
                      <div className="bg-orange-50 text-orange-600 text-3xl font-bold text-center py-3 rounded-lg border border-orange-100">{protocolData.timer}</div>
                    </div>

                    <div className="mb-6">
                      <p className="text-sm text-gray-500 mb-2">Нарушения</p>
                      <div className="grid grid-cols-2 gap-2">
                        <div className="flex items-center justify-between p-2 bg-gray-50 rounded border border-gray-200">
                          <span className="text-xs font-medium text-gray-700">{selectedMatch.homeTeam}</span>
                          <div className="flex items-center gap-2">
                            <button onClick={() => changeFouls('home', -1)} className="w-6 h-6 flex items-center justify-center bg-white border rounded hover:bg-gray-100 text-gray-600">-</button>
                            <span className="font-bold">{protocolData.homeFouls}</span>
                            <button onClick={() => changeFouls('home', 1)} className="w-6 h-6 flex items-center justify-center bg-white border rounded hover:bg-gray-100 text-gray-600">+</button>
                          </div>
                        </div>
                        <div className="flex items-center justify-between p-2 bg-gray-50 rounded border border-gray-200">
                          <span className="text-xs font-medium text-gray-700">{selectedMatch.awayTeam}</span>
                          <div className="flex items-center gap-2">
                            <button onClick={() => changeFouls('away', -1)} className="w-6 h-6 flex items-center justify-center bg-white border rounded hover:bg-gray-100 text-gray-600">-</button>
                            <span className="font-bold">{protocolData.awayFouls}</span>
                            <button onClick={() => changeFouls('away', 1)} className="w-6 h-6 flex items-center justify-center bg-white border rounded hover:bg-gray-100 text-gray-600">+</button>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="mb-6">
                      <p className="text-sm text-gray-500 mb-2">Комментарии</p>
                      <textarea 
                        value={protocolData.comment}
                        onChange={(e) => setProtocolData(prev => ({ ...prev, comment: e.target.value }))}
                        className="w-full p-3 text-sm border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none h-24" 
                        placeholder="Добавьте заметки..."
                      ></textarea>
                    </div>

                    <div className="mb-6">
                      <p className="text-sm text-gray-500 mb-2">Статус матча</p>
                      <select 
                        value={protocolData.status}
                        onChange={(e) => setProtocolData(prev => ({ ...prev, status: e.target.value }))}
                        className="w-full px-3 py-2 border rounded-lg bg-white"
                      >
                        <option value="Ожидает">Ожидает</option>
                        <option value="Идет">Идет</option>
                        <option value="Завершен">Завершен</option>
                      </select>
                    </div>

                    <button 
                      onClick={handleSaveProtocol}
                      className="w-full py-3 font-medium text-white bg-green-600 rounded-lg hover:bg-green-700 shadow-sm"
                    >
                      Зафиксировать результат
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'calendar' && (
            <div className="animate-fade-in">{renderCalendar()}</div>
          )}
          
          
          {activeTab === 'settings' && (
            <div className="animate-fade-in">
              <AccountSettings role="judge" onSave={(data) => setJudgeName(data)} />
            </div>
          )}

          {activeTab === 'results' && (
            <div className="animate-fade-in"><JudgeResults /></div>
          )}
        </div>
      </main>
    </div>
  );
}