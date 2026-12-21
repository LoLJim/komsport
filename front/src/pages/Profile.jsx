import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import EventCard from '../components/EventCard';
import { getProfile, updateProfile, getEvents, getMe, logoutUser, getTeams } from '../api';
import { useToast } from '../context/ToastContext';

export default function Profile() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('profile');
  const [loading, setLoading] = useState(true);
  const [availableTeams, setAvailableTeams] = useState([]);


  // 1. Основные данные профиля
  const [profileData, setProfileData] = useState({
    firstName: '', lastName: '', role: '', age: '', rank: '', gender: '', height: '', weight: '', 
    team: '', teamId: null, avatar: '' 
  });

  const { showToast } = useToast(); // <-- Внутри компонента

  // 2. Черновик для формы настроек
  const [draftData, setDraftData] = useState({ ...profileData });
  const [teamInput, setTeamInput] = useState('');
  const [showTeamSuggestions, setShowTeamSuggestions] = useState(false);

  const [myTournaments, setMyTournaments] = useState([]);
  const [myStats, setMyStats] = useState([
    { label: "Игр сыграно", value: 0 },
    { label: "Голов", value: 0 },
    { label: "Побед", value: 0 },
    { label: "Наград", value: 0 },
  ]);

  // Список команд для автодополнения (в будущем можно загружать с бэкенда)
  const availableTeams = [
    { id: 1, name: "Спартак" },
    { id: 2, name: "Динамо" },
    { id: 3, name: "ФК Юность" },
    { id: 4, name: "Локомотив" },
    { id: 5, name: "ЦСКА" },
  ];

  // ЗАГРУЗКА ДАННЫХ ПРИ ОТКРЫТИИ СТРАНИЦЫ
  useEffect(() => {
    
    const fetchData = async () => {
      try {
        const currentUser = await getMe();
        const userId = currentUser.id_Пользователя;
        const data = await getProfile(userId);
        
        // Берем первую команду из массива (если есть)
        const firstTeam = data.Участник?.Команды?.[0];

        const formattedData = {
          firstName: data.Имя || '',
          lastName: data.Фамилия || '',
          role: data.Роль || '',
          age: data.Участник?.Возраст || '',
          rank: data.Участник?.Спортивный_разряд || '',
          gender: data.Участник?.Пол || '',
          height: data.Участник?.Рост || '',
          weight: data.Участник?.Вес || '',
          team: firstTeam?.Название || '', // <--- Берем название из связи
          teamId: firstTeam?.id_Команды || null, // <--- И ID
          avatar: ''
        };
        
        setProfileData(formattedData);
        setDraftData(formattedData);
        setTeamInput(formattedData.team || '');
        // Загружаем реальный список команд для автодополнения
        const teams = await getTeams();
        setAvailableTeams(teams.map(t => ({ id: t.id_Команды, name: t.Название })));

        // Загружаем турниры
        const events = await getEvents();
        const formattedEvents = events.slice(0, 3).map(e => ({
          id: e.id_Соревнования, 
          title: e.Название, 
          startDate: e.Дата_проведения, 
          status: 'Скоро', 
          sport: 'Спорт', 
          location: e.Адрес || 'Не указано'
        }));
        setMyTournaments(formattedEvents);

        // Статистика (демо)
        setMyStats([
          { label: "Игр сыграно", value: 12 }, 
          { label: "Голов", value: 7 }, 
          { label: "Побед", value: 8 }, 
          { label: "Наград", value: 3 },
        ]);

      } catch (err) {
        console.error('Ошибка загрузки профиля:', err);
        if (err.message.includes('авторизован')) navigate('/login');

      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [navigate]);

  const handleTabChange = (tabId) => {
    if (tabId === 'settings') {
      setDraftData({ ...profileData });
      setTeamInput(profileData.team || '');
    }
    setActiveTab(tabId);
  };

  const handleLogout = async () => {
  try {
    await logoutUser();
    navigate('/login');
  } catch (err) {
    console.error('Ошибка выхода:', err);
  }
  };

  const handleDraftChange = (e) => {
    const { name, value } = e.target;
    setDraftData(prev => ({ ...prev, [name]: value }));
  };

  const handleImageUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setDraftData(prev => ({ ...prev, avatar: reader.result }));
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSelectTeam = (team) => {
    setDraftData(prev => ({ ...prev, team: team.name, teamId: team.id }));
    setTeamInput(team.name);
    setShowTeamSuggestions(false);
  };

  // СОХРАНЕНИЕ НАСТРОЕК
  const handleSaveSettings = async (e) => {
    e.preventDefault();

    const teamExists = availableTeams.find(t => t.name.toLowerCase() === teamInput.toLowerCase());

    if (teamInput !== '' && !teamExists) {
      showToast('Ошибка: Такой команды не существует в базе. Пожалуйста, выберите из списка.', 'error');
      return;
    }

    const updatedProfile = {
      ...draftData,
      team: teamExists ? teamExists.name : '',
      teamId: teamExists ? teamExists.id : null
    };

    try {
      // Отправляем teamId вместо строки team
      const currentUser = await getMe();
      await updateProfile(currentUser.id_Пользователя, {
        firstName: updatedProfile.firstName,
        lastName: updatedProfile.lastName,
        age: updatedProfile.age,
        height: updatedProfile.height,
        weight: updatedProfile.weight,
        rank: updatedProfile.rank,
        gender: updatedProfile.gender,
        teamId: updatedProfile.teamId // <--- Отправляем ID команды
      });

      setProfileData(updatedProfile);
      showToast('Данные профиля успешно сохранены!', 'success');
      setActiveTab('profile'); 
    } catch (err) {      
      showToast('Ошибка при сохранении: ' + err.message, 'error');
    }
  };

  const handleCancelSettings = () => {
    setDraftData({ ...profileData });
    setTeamInput(profileData.team || '');
    setActiveTab('profile');
  };

  const filteredTeams = availableTeams.filter(team => 
    team.name.toLowerCase().includes(teamInput.toLowerCase())
  );

  

  const menuItems = [
    { id: 'profile', label: 'Профиль', icon: '👤' },
    { id: 'tournaments', label: 'Мои турниры', icon: '🏆' },
    { id: 'stats', label: 'Статистика', icon: '📊' },
    { id: 'settings', label: 'Настройки', icon: '⚙️' },
  ];

  const getStatusColor = (status) => {
    if (status === 'Скоро') return 'bg-blue-50 text-blue-600';
    if (status === 'Идет') return 'bg-orange-50 text-orange-600';
    return 'bg-gray-100 text-gray-600';
  };

  const fullName = `${profileData.firstName} ${profileData.lastName}`.trim();
  const initials = `${profileData.firstName?.[0] || ''}${profileData.lastName?.[0] || ''}`.toUpperCase();

  const getGenderLabel = (gender) => {
    if (gender === 'male' || gender === 'Мужской') return 'Мужской';
    if (gender === 'female' || gender === 'Женский') return 'Женский';
    return <span className="text-gray-400 font-normal">Не указан</span>;
  };

  if (loading) {
    return <div className="flex items-center justify-center min-h-screen text-gray-500">Загрузка профиля...</div>;
  }

  return (
    <div className="flex min-h-screen bg-gray-50 font-sans">
      
      <aside className="w-64 bg-white border-r border-gray-200 flex-col justify-between hidden md:flex sticky top-0 h-screen">
        <div>
          <div className="h-16 flex items-center px-6 border-b border-gray-100">
            <Link to="/" className="flex items-center gap-2">
              <div className="flex items-center justify-center w-7 h-7 bg-blue-600 rounded-md">
                <span className="text-sm font-bold text-white">A</span>
              </div>
              <span className="text-lg font-bold text-gray-900">Компорт</span>
            </Link>
          </div>

          <div className="p-6">
            <div className="flex items-center gap-3 mb-6">
              {profileData.avatar ? (
                <img src={profileData.avatar} alt="Avatar" className="w-12 h-12 object-cover rounded-full border border-gray-200" />
              ) : (
                <div className="flex items-center justify-center w-12 h-12 text-lg font-bold text-blue-600 bg-blue-100 rounded-full">
                  {initials}
                </div>
              )}
              <div>
                <h3 className="font-semibold text-gray-900">{fullName || 'Без имени'}</h3>
                <p className="text-xs text-gray-500">{profileData.role}</p>
              </div>
            </div>

            <nav className="space-y-1">
              {menuItems.map((item) => (
                <button
                  key={item.id}
                  onClick={() => handleTabChange(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                    activeTab === item.id ? 'bg-blue-50 text-blue-700' : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                  }`}
                >
                  <span>{item.icon}</span>
                  {item.label}
                </button>
              ))}
            </nav>
          </div>
        </div>

        <div className="p-4 border-t border-gray-100">
          <button 
            onClick={handleLogout} 
            className="w-full flex items-center gap-2 px-3 py-2 text-sm font-medium text-gray-600 rounded-lg hover:bg-gray-50 hover:text-gray-900 transition-colors"
          >
            <span>↩</span> Выйти
          </button>
        </div>
      </aside>

      <main className="flex-1 p-8">
        <div className="max-w-5xl mx-auto">
          
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
            <div>
              <h1 className="text-2xl font-bold text-gray-900 mb-1">Личный кабинет</h1>
              <p className="text-sm text-gray-500">Добро пожаловать, {profileData.firstName || 'гость'}.</p>
            </div>
          </div>

          {activeTab === 'profile' && (
            <div className="space-y-6">
              <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm">
                <h2 className="text-lg font-semibold text-gray-900 mb-4">Профиль участника</h2>
                <div className="flex flex-col md:flex-row gap-6 items-start">
                  {profileData.avatar ? (
                    <img src={profileData.avatar} alt="Avatar" className="w-24 h-24 object-cover rounded-lg border border-gray-200" />
                  ) : (
                    <div className="w-24 h-24 bg-gray-200 rounded-lg flex items-center justify-center text-gray-400">
                      <span className="text-3xl">👤</span>
                    </div>
                  )}
                  
                  <div className="flex-1">
                    <h3 className="text-xl font-bold text-gray-900 mb-6">{fullName || 'Имя не указано'}</h3>
                    
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-x-4 gap-y-6 text-sm">
                      <div>
                        <p className="text-gray-500 mb-1">Возраст</p>
                        <p className="font-medium text-gray-900">
                          {profileData.age ? `${profileData.age} лет` : <span className="text-gray-400 font-normal">Не указан</span>}
                        </p>
                      </div>
                      <div>
                        <p className="text-gray-500 mb-1">Пол</p>
                        <p className="font-medium text-gray-900">
                          {getGenderLabel(profileData.gender)}
                        </p>
                      </div>
                      <div>
                        <p className="text-gray-500 mb-1">Рост</p>
                        <p className="font-medium text-gray-900">
                          {profileData.height ? `${profileData.height} см` : <span className="text-gray-400 font-normal">Не указан</span>}
                        </p>
                      </div>
                      <div>
                        <p className="text-gray-500 mb-1">Вес</p>
                        <p className="font-medium text-gray-900">
                          {profileData.weight ? `${profileData.weight} кг` : <span className="text-gray-400 font-normal">Не указан</span>}
                        </p>
                      </div>
                      <div>
                        <p className="text-gray-500 mb-1">Спортивный ранг</p>
                        <p className="font-medium text-gray-900">
                          {profileData.rank || <span className="text-gray-400 font-normal">Не указан</span>}
                        </p>
                      </div>
                      <div className="col-span-2">
                        <p className="text-gray-500 mb-1">Команда</p>
                        <p className="font-medium text-gray-900">
                          {profileData.team ? (
                            <Link to={`/team/${profileData.teamId}`} className="text-blue-600 hover:underline">
                              {profileData.team}
                            </Link>
                          ) : (
                            <span className="text-gray-400 font-normal">Не указана</span>
                          )}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm">
                <div className="flex justify-between items-center mb-4">
                  <h2 className="text-lg font-semibold text-gray-900">Мои турниры</h2>
                  <button onClick={() => setActiveTab('tournaments')} className="text-sm font-medium text-blue-600 hover:underline">Все турниры</button>
                </div>
                {myTournaments.length === 0 ? (
                  <div className="text-center py-6 bg-gray-50 rounded-lg border border-dashed border-gray-300">
                    <p className="text-gray-500 text-sm">Вы пока не участвуете ни в одном турнире.</p>
                  </div>
                ) : (
                  <div className="bg-gray-50 p-4 rounded-lg border border-gray-100 flex justify-between items-center">
                     <div>
                        <span className={`text-xs px-2 py-1 rounded-md font-medium ${getStatusColor(myTournaments[0].status)}`}>{myTournaments[0].status}</span>
                        <h4 className="font-bold text-gray-900 mt-2">{myTournaments[0].title}</h4>
                        <p className="text-sm text-gray-500">{myTournaments[0].sport} • {myTournaments[0].location}</p>
                     </div>
                  </div>
                )}
              </div>

              <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm">
                <h2 className="text-lg font-semibold text-gray-900 mb-4">Личная статистика</h2>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  {myStats.map((stat, idx) => (
                    <div key={idx} className="bg-gray-50 p-4 rounded-lg border border-gray-100 flex flex-col justify-center">
                      <p className="text-xs text-gray-500 mb-2">{stat.label}</p>
                      <p className={`text-3xl font-bold ${stat.value > 0 ? 'text-blue-600' : 'text-gray-300'}`}>{stat.value}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'tournaments' && (
            <div>
              <div className="flex justify-between items-center mb-6">
                <h2 className="text-lg font-semibold text-gray-900">Мои турниры</h2>
              </div>
              
              {myTournaments.length === 0 ? (
                <div className="text-center py-16 bg-white rounded-xl border border-gray-200 shadow-sm">
                  <div className="text-4xl mb-4">🏆</div>
                  <h3 className="text-lg font-medium text-gray-900 mb-2">Пока пусто</h3>
                  <p className="text-gray-500 text-sm">На данный момент вы нигде не участвовали.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {myTournaments.map((tour) => (
                    <EventCard key={tour.id} event={tour} isAdminView={false} />
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'stats' && (
            <div>
              <h2 className="text-lg font-semibold text-gray-900 mb-6">Личная статистика</h2>
              <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  {myStats.map((stat, idx) => (
                    <div key={idx} className="bg-gray-50 p-5 rounded-xl border border-gray-100 flex flex-col justify-center">
                      <p className="text-sm text-gray-500 mb-2">{stat.label}</p>
                      <p className={`text-3xl font-bold ${stat.value > 0 ? 'text-blue-600' : 'text-gray-300'}`}>{stat.value}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'settings' && (
            <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm">
              <h2 className="text-lg font-semibold text-gray-900 mb-6">Настройки профиля</h2>
              <form onSubmit={handleSaveSettings} className="space-y-5 max-w-lg">
                
                <div>
                  <label className="block mb-2 text-sm font-medium text-gray-700">Фотография профиля</label>
                  <div className="flex items-center gap-4">
                    {draftData.avatar ? (
                      <img src={draftData.avatar} alt="Preview" className="w-16 h-16 object-cover rounded-full border border-gray-200" />
                    ) : (
                      <div className="w-16 h-16 bg-gray-100 rounded-full flex items-center justify-center text-gray-400 border border-gray-200">👤</div>
                    )}
                    <label className="cursor-pointer px-4 py-2 bg-white border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors">
                      Выбрать фото
                      <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
                    </label>
                  </div>
                </div>

                <hr className="border-gray-100" />

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block mb-1.5 text-sm font-medium text-gray-700">Имя</label>
                    <input type="text" name="firstName" value={draftData.firstName} onChange={handleDraftChange} placeholder="Введите имя" className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"/>
                  </div>
                  <div>
                    <label className="block mb-1.5 text-sm font-medium text-gray-700">Фамилия</label>
                    <input type="text" name="lastName" value={draftData.lastName} onChange={handleDraftChange} placeholder="Введите фамилию" className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"/>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block mb-1.5 text-sm font-medium text-gray-700">Возраст</label>
                    <input type="number" name="age" value={draftData.age} onChange={handleDraftChange} placeholder="Например, 24" className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"/>
                  </div>
                  <div>
                    <label className="block mb-1.5 text-sm font-medium text-gray-700">Пол</label>
                    <select name="gender" value={draftData.gender || ''} onChange={handleDraftChange} className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white">
                      <option value="">Не указан</option>
                      <option value="Мужской">Мужской</option>
                      <option value="Женский">Женский</option>
                    </select>

                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block mb-1.5 text-sm font-medium text-gray-700">Рост (см)</label>
                    <input type="number" name="height" value={draftData.height || ''} onChange={handleDraftChange} placeholder="180" className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"/>
                  </div>
                  <div>
                    <label className="block mb-1.5 text-sm font-medium text-gray-700">Вес (кг)</label>
                    <input type="number" name="weight" value={draftData.weight || ''} onChange={handleDraftChange} placeholder="75" className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"/>
                  </div>
                </div>

                <div>
                  <label className="block mb-1.5 text-sm font-medium text-gray-700">Спортивный ранг</label>
                  <input type="text" name="rank" value={draftData.rank} onChange={handleDraftChange} placeholder="Например, КМС" className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"/>
                </div>
                
                <div className="relative">
                  <label className="block mb-1.5 text-sm font-medium text-gray-700">Команда</label>
                  <input 
                    type="text" 
                    value={teamInput} 
                    onChange={(e) => {
                      setTeamInput(e.target.value);
                      setShowTeamSuggestions(true);
                      if (e.target.value === '') {
                        setDraftData(prev => ({ ...prev, team: '', teamId: null }));
                      }
                    }}
                    onFocus={() => setShowTeamSuggestions(true)}
                    onBlur={() => setTimeout(() => setShowTeamSuggestions(false), 200)} 
                    placeholder="Начните вводить название..." 
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  
                  {showTeamSuggestions && teamInput.length > 0 && (
                    <ul className="absolute z-10 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                      {filteredTeams.length > 0 ? (
                        filteredTeams.map((team) => (
                          <li 
                            key={team.id} 
                            onClick={() => handleSelectTeam(team)}
                            className="px-4 py-2 cursor-pointer hover:bg-blue-50 text-sm text-gray-700"
                          >
                            {team.name}
                          </li>
                        ))
                      ) : (
                        <li className="px-4 py-2 text-sm text-gray-400">Команда не найдена</li>
                      )}
                    </ul>
                  )}
                </div>
                
                <div className="flex gap-3 pt-2">
                  <button type="button" onClick={handleCancelSettings} className="px-6 py-2.5 font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200">
                    Отмена
                  </button>
                  <button type="submit" className="px-6 py-2.5 font-medium text-white transition-colors bg-blue-600 rounded-lg hover:bg-blue-700">
                    Сохранить изменения
                  </button>
                </div>
              </form>
            </div>
          )}

        </div>
      </main>
    </div>
  );
}