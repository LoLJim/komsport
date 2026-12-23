import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useToast } from '../context/ToastContext';
import ChangePassword from '../components/ChangePassword';
import MyApplications from '../components/MyApplications';
import InvitationsList from '../components/InvitationsList';
import CabinetMobileNav from '../components/CabinetMobileNav';
import {
  getProfile, updateProfile, getMe, logoutUser, getAllTeams, getMyApplications,
  withdrawFromTournament, withdrawTeamFromTournament, requestToJoinTeam, removeTeamMember
} from '../api';
import { calcAge } from '../utils/eventUtils';
import { useConfirm } from '../context/ConfirmContext';


const emptyProfile = {
  firstName: '', lastName: '', role: '', age: '', birthDate: '', disability: '',
  rank: '', gender: '', height: '', weight: '', avatar: ''
};

const menuItems = [
  { id: 'profile', label: 'Профиль', icon: '👤' },
  { id: 'tournaments', label: 'Мои турниры', icon: '🏆' },
  { id: 'teams', label: 'Команды', icon: '🛡️' },
  { id: 'stats', label: 'Статистика', icon: '📊' },
  { id: 'settings', label: 'Настройки', icon: '⚙️' },
];

export default function Profile() {
  const navigate = useNavigate();
  const { showToast } = useToast();
  const confirm = useConfirm();

  const [activeTab, setActiveTab] = useState('profile');
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState(null); // ID получаем один раз при загрузке
  const [participantId, setParticipantId] = useState(null);

  // 1. Основные данные профиля и черновик для формы настроек
  const [profileData, setProfileData] = useState(emptyProfile);
  const [draftData, setDraftData] = useState(emptyProfile);

  // 2. Команды: мои (действующий состав) и все — для запросов на вступление
  const [myTeams, setMyTeams] = useState([]);
  const [allTeams, setAllTeams] = useState([]);
  const [teamSearch, setTeamSearch] = useState('');
  const [invitationsKey, setInvitationsKey] = useState(0); // меняется — список приглашений перезагружается

  const [myApplications, setMyApplications] = useState({ participant: [], teams: [] });

  // Загружает профиль и команды; возвращает данные для формы
  const loadProfile = async (id) => {
    const data = await getProfile(id);
    const participant = data.Участник;
    const formatted = {
      firstName: data.Имя || '',
      lastName: data.Фамилия || '',
      role: data.Роль || '',
      age: participant?.Возраст || '',
      birthDate: participant?.Дата_рождения || '',
      disability: participant?.Группа_инвалидности || '',
      rank: participant?.Спортивный_разряд || '',
      gender: participant?.Пол || '',
      height: participant?.Рост || '',
      weight: participant?.Вес || '',
      avatar: ''
    };
    // Аватар пока хранится только в браузере — не затираем выбранный
    setProfileData(prev => ({ ...formatted, avatar: prev.avatar }));
    setParticipantId(participant?.id_Участника ?? null);
    setMyTeams((participant?.Команды || []).map(t => ({
      id: t.id_Команды,
      name: t.Название,
      isCaptain: t.id_Капитана === participant?.id_Участника
    })));
    return formatted;
  };

  // ЗАГРУЗКА ДАННЫХ ПРИ ОТКРЫТИИ СТРАНИЦЫ
  useEffect(() => {
    const fetchData = async () => {
      try {
        const me = await getMe();
        setUserId(me.id_Пользователя);
        setDraftData(await loadProfile(me.id_Пользователя));

        const [apps, teams] = await Promise.all([getMyApplications(), getAllTeams()]);
        setMyApplications(apps);
        setAllTeams(teams.map(t => ({ id: t.id_Команды, name: t.Название })));
      } catch (err) {
        console.error('Ошибка загрузки профиля:', err);
        if (err.status === 401) navigate('/login');
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [navigate]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleTabChange = (tabId) => {
    if (tabId === 'settings') setDraftData({ ...profileData });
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

  const handleWithdraw = async (application) => {
    const ok = await confirm({
      title: 'Отозвать заявку?',
      message: `Заявка на «${application.title}» будет отозвана. Подать ее снова можно, пока идет регистрация.`,
      confirmText: 'Отозвать',
      danger: true
    });
    if (!ok) return;
    try {
      if (application.teamId) {
        await withdrawTeamFromTournament(application.tournamentId, application.teamId);
      } else {
        await withdrawFromTournament(application.tournamentId);
      }
      setMyApplications(await getMyApplications());
      showToast('Заявка отозвана', 'success');
    } catch (err) {
      showToast('Ошибка: ' + err.message, 'error');
    }
  };


  // --- Команды ---

  const reloadTeams = async () => {
    await loadProfile(userId);
    setInvitationsKey(k => k + 1);
  };

  const handleJoinRequest = async (team) => {
    try {
      const result = await requestToJoinTeam(team.id);
      showToast(result.message, 'success');
      setInvitationsKey(k => k + 1);
    } catch (err) {
      showToast('Ошибка: ' + err.message, 'error');
    }
  };

  const handleLeaveTeam = async (team) => {
    const ok = await confirm({
      title: `Покинуть команду «${team.name}»?`,
      message: team.isCaptain ? 'Вы перестанете быть капитаном. Вернуться можно по приглашению или запросу.' : 'Вернуться можно по приглашению или запросу.',
      confirmText: 'Покинуть',
      danger: true
    });
    if (!ok) return;
    try {
      const result = await removeTeamMember(team.id, participantId);
      showToast(result.message, 'success');
      await reloadTeams();
    } catch (err) {
      showToast('Ошибка: ' + err.message, 'error');
    }
  };


  // --- Настройки ---

  const handleDraftChange = (e) => {
    const { name, value } = e.target;
    setDraftData(prev => ({ ...prev, [name]: value }));
  };

  const handleImageUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => setDraftData(prev => ({ ...prev, avatar: reader.result }));
      reader.readAsDataURL(file);
    }
  };

  // СОХРАНЕНИЕ НАСТРОЕК
  const handleSaveSettings = async (e) => {
    e.preventDefault();

    // Дату рождения отправляем, только если она изменилась: иначе бэкенд сотрет указанный ранее возраст
    const birthDateChanged = (draftData.birthDate || '') !== (profileData.birthDate || '');

    try {
      await updateProfile(userId, {
        firstName: draftData.firstName,
        lastName: draftData.lastName,
        birthDate: birthDateChanged ? draftData.birthDate : undefined,
        disability: draftData.disability,
        height: draftData.height,
        weight: draftData.weight,
        rank: draftData.rank,
        gender: draftData.gender
      });

      setProfileData({
        ...draftData,
        // Без даты рождения оставляем возраст, указанный ранее
        age: draftData.birthDate ? calcAge(draftData.birthDate) : profileData.age
      });
      showToast('Данные профиля успешно сохранены!', 'success');
      setActiveTab('profile');
    } catch (err) {
      showToast('Ошибка при сохранении: ' + err.message, 'error');
    }
  };

  const handleCancelSettings = () => {
    setDraftData({ ...profileData });
    setActiveTab('profile');
  };

  // Статистика считается из заявок
  const allApplications = [...myApplications.participant, ...myApplications.teams];
  const myStats = [
    { label: 'Заявок подано', value: allApplications.length },
    { label: 'Одобрено', value: allApplications.filter(a => a.status === 'Одобрена').length },
    { label: 'Турниров завершено', value: allApplications.filter(a => a.status === 'Одобрена' && a.tournamentStatus === 'Завершен').length },
    { label: 'Призовых мест', value: allApplications.filter(a => a.place && a.place <= 3).length },
  ];

  const myTeamIds = myTeams.map(t => t.id);
  const teamsToJoin = allTeams.filter(t =>
    !myTeamIds.includes(t.id) && t.name.toLowerCase().includes(teamSearch.trim().toLowerCase())
  );

  const fullName = `${profileData.firstName} ${profileData.lastName}`.trim();
  const initials = `${profileData.firstName?.[0] || ''}${profileData.lastName?.[0] || ''}`.toUpperCase();
  const notSet = (text = 'Не указан') => <span className="text-gray-400 font-normal">{text}</span>;
  const inputClass = 'w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500';

  const statsGrid = (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
      {myStats.map((stat) => (
        <div key={stat.label} className="bg-gray-50 p-4 rounded-lg border border-gray-100 flex flex-col justify-center">
          <p className="text-xs text-gray-500 mb-2">{stat.label}</p>
          <p className={`text-3xl font-bold ${stat.value > 0 ? 'text-blue-600' : 'text-gray-300'}`}>{stat.value}</p>
        </div>
      ))}
    </div>
  );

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
              <span className="text-lg font-bold text-gray-900">Комспорт</span>
            </Link>
          </div>

          <div className="p-6">
            <div className="flex items-center gap-3 mb-6">
              {profileData.avatar ? (
                <img src={profileData.avatar} alt="Avatar" className="w-12 h-12 object-cover rounded-full border border-gray-200" />
              ) : (
                <div className="flex items-center justify-center w-12 h-12 text-lg font-bold text-blue-600 bg-blue-100 rounded-full">{initials}</div>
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
          <button onClick={handleLogout} className="w-full flex items-center gap-2 px-3 py-2 text-sm font-medium text-gray-600 rounded-lg hover:bg-gray-50 hover:text-gray-900 transition-colors">
            <span>↩</span> Выйти
          </button>
        </div>
      </aside>

      <main className="flex-1 p-4 md:p-8">
        <div className="max-w-5xl mx-auto">
          <CabinetMobileNav items={menuItems} activeId={activeTab} onSelect={handleTabChange} onLogout={handleLogout} />

          <div className="mb-8">
            <h1 className="text-2xl font-bold text-gray-900 mb-1">Личный кабинет</h1>
            <p className="text-sm text-gray-500">Добро пожаловать, {profileData.firstName || 'гость'}.</p>
          </div>

          {/* --- ПРОФИЛЬ --- */}
          {activeTab === 'profile' && (
            <div className="space-y-6">
              <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm">
                <h2 className="text-lg font-semibold text-gray-900 mb-4">Профиль участника</h2>
                <div className="flex flex-col md:flex-row gap-6 items-start">
                  {profileData.avatar ? (
                    <img src={profileData.avatar} alt="Avatar" className="w-24 h-24 object-cover rounded-lg border border-gray-200" />
                  ) : (
                    <div className="w-24 h-24 bg-gray-200 rounded-lg flex items-center justify-center text-gray-400"><span className="text-3xl">👤</span></div>
                  )}
                  
                  <div className="flex-1">
                    <h3 className="text-xl font-bold text-gray-900 mb-6">{fullName || 'Имя не указано'}</h3>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-x-4 gap-y-6 text-sm">
                      <div>
                        <p className="text-gray-500 mb-1">Возраст</p>
                        <p className="font-medium text-gray-900">{profileData.age ? `${profileData.age} лет` : notSet()}</p>
                      </div>
                      <div>
                        <p className="text-gray-500 mb-1">Пол</p>
                        <p className="font-medium text-gray-900">{profileData.gender || notSet()}</p>
                      </div>
                      <div>
                        <p className="text-gray-500 mb-1">Рост</p>
                        <p className="font-medium text-gray-900">{profileData.height ? `${profileData.height} см` : notSet()}</p>
                      </div>
                      <div>
                        <p className="text-gray-500 mb-1">Вес</p>
                        <p className="font-medium text-gray-900">{profileData.weight ? `${profileData.weight} кг` : notSet()}</p>
                      </div>
                      <div>
                        <p className="text-gray-500 mb-1">Спортивный ранг</p>
                        <p className="font-medium text-gray-900">{profileData.rank || notSet()}</p>
                      </div>
                      {profileData.disability && (
                        <div>
                          <p className="text-gray-500 mb-1">Инвалидность</p>
                          <p className="font-medium text-gray-900">{profileData.disability}</p>
                        </div>
                      )}
                      <div className="col-span-2">
                        <p className="text-gray-500 mb-1">Команды</p>
                        <p className="font-medium text-gray-900">
                          {myTeams.length > 0
                            ? myTeams.map((t, i) => (
                              <span key={t.id}>
                                {i > 0 && ', '}
                                <Link to={`/team/${t.id}`} className="text-blue-600 hover:underline">{t.name}</Link>
                                {t.isCaptain && ' (капитан)'}
                              </span>
                            ))
                            : notSet('Не состоите в команде')}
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
                <MyApplications applications={myApplications} limit={2} />
              </div>

              <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm">
                <h2 className="text-lg font-semibold text-gray-900 mb-4">Личная статистика</h2>
                {statsGrid}
              </div>
            </div>
          )}

          {/* --- МОИ ТУРНИРЫ --- */}
          {activeTab === 'tournaments' && (
            <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm">
              <h2 className="text-lg font-semibold text-gray-900 mb-6">Мои заявки и турниры</h2>
              <MyApplications applications={myApplications} onWithdraw={handleWithdraw} />
            </div>
          )}

          {/* --- КОМАНДЫ --- */}
          {activeTab === 'teams' && (
            <div className="space-y-6">
              <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm">
                <h2 className="text-lg font-semibold text-gray-900 mb-4">Мои команды</h2>
                {myTeams.length === 0 ? (
                  <p className="text-sm text-gray-500">Вы пока не состоите в команде. Примите приглашение или подайте запрос ниже.</p>
                ) : (
                  <div className="space-y-2">
                    {myTeams.map(t => (
                      <div key={t.id} className="flex flex-wrap items-center justify-between gap-3 p-3 bg-gray-50 border border-gray-100 rounded-lg">
                        <div>
                          <Link to={`/team/${t.id}`} className="font-medium text-blue-600 hover:underline">{t.name}</Link>
                          {t.isCaptain && <span className="ml-2 px-2 py-0.5 text-xs font-medium text-yellow-700 bg-yellow-100 rounded">Капитан</span>}
                        </div>
                        <div className="flex gap-3">
                          {t.isCaptain && <Link to={`/team/${t.id}`} className="text-sm font-medium text-gray-700 hover:underline">Управлять</Link>}
                          <button onClick={() => handleLeaveTeam(t)} className="text-sm font-medium text-red-600 hover:underline">Покинуть</button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm">
                <h2 className="text-lg font-semibold text-gray-900 mb-4">Приглашения и запросы</h2>
                <InvitationsList refreshKey={invitationsKey} onChanged={reloadTeams} emptyText="Новых приглашений нет." />
              </div>

              <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm">
                <h2 className="text-lg font-semibold text-gray-900 mb-4">Вступить в команду</h2>
                <input value={teamSearch} onChange={(e) => setTeamSearch(e.target.value)} placeholder="Поиск по названию..." className={`${inputClass} mb-4`} />
                {teamsToJoin.length === 0 ? (
                  <p className="text-sm text-gray-500">Команды не найдены.</p>
                ) : (
                  <div className="divide-y divide-gray-100">
                    {teamsToJoin.map(t => (
                      <div key={t.id} className="flex items-center justify-between py-2">
                        <Link to={`/team/${t.id}`} className="text-sm font-medium text-gray-900 hover:text-blue-600">{t.name}</Link>
                        <button onClick={() => handleJoinRequest(t)} className="px-3 py-1 text-xs font-medium text-blue-600 bg-blue-50 rounded hover:bg-blue-100">Подать запрос</button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* --- СТАТИСТИКА --- */}
          {activeTab === 'stats' && (
            <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm">
              <h2 className="text-lg font-semibold text-gray-900 mb-6">Личная статистика</h2>
              {statsGrid}
            </div>
          )}

          {/* --- НАСТРОЙКИ --- */}
          {activeTab === 'settings' && (
            <div className="space-y-6">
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
                      <input type="text" name="firstName" value={draftData.firstName} onChange={handleDraftChange} className={inputClass} />
                    </div>
                    <div>
                      <label className="block mb-1.5 text-sm font-medium text-gray-700">Фамилия</label>
                      <input type="text" name="lastName" value={draftData.lastName} onChange={handleDraftChange} className={inputClass} />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block mb-1.5 text-sm font-medium text-gray-700">Дата рождения</label>
                      <input type="date" name="birthDate" value={draftData.birthDate || ''} onChange={handleDraftChange} max={new Date().toISOString().slice(0, 10)} className={inputClass} />
                    </div>
                    <div>
                      <label className="block mb-1.5 text-sm font-medium text-gray-700">Пол</label>
                      <select name="gender" value={draftData.gender || ''} onChange={handleDraftChange} className={`${inputClass} bg-white`}>
                        <option value="">Не указан</option>
                        <option value="Мужской">Мужской</option>
                        <option value="Женский">Женский</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block mb-1.5 text-sm font-medium text-gray-700">Рост (см)</label>
                      <input type="number" name="height" value={draftData.height || ''} onChange={handleDraftChange} placeholder="180" className={inputClass} />
                    </div>
                    <div>
                      <label className="block mb-1.5 text-sm font-medium text-gray-700">Вес (кг)</label>
                      <input type="number" name="weight" value={draftData.weight || ''} onChange={handleDraftChange} placeholder="75" className={inputClass} />
                    </div>
                  </div>

                  <div>
                    <label className="block mb-1.5 text-sm font-medium text-gray-700">Спортивный ранг</label>
                    <input type="text" name="rank" value={draftData.rank} onChange={handleDraftChange} placeholder="Например, КМС" className={inputClass} />
                  </div>

                  <div>
                    <label className="block mb-1.5 text-sm font-medium text-gray-700">Группа инвалидности</label>
                    <select name="disability" value={draftData.disability || ''} onChange={handleDraftChange} className={`${inputClass} bg-white`}>
                      <option value="">Нет</option>
                      <option value="I группа">I группа</option>
                      <option value="II группа">II группа</option>
                      <option value="III группа">III группа</option>
                    </select>
                    <p className="mt-1 text-xs text-gray-400">Нужна для участия в инклюзивных категориях. Видна только организаторам.</p>
                  </div>

                  <div className="flex gap-3 pt-2">
                    <button type="button" onClick={handleCancelSettings} className="px-6 py-2.5 font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200">Отмена</button>
                    <button type="submit" className="px-6 py-2.5 font-medium text-white transition-colors bg-blue-600 rounded-lg hover:bg-blue-700">Сохранить изменения</button>
                  </div>
                </form>
              </div>

              <ChangePassword />
            </div>
          )}

        </div>
      </main>
    </div>
  );
}
