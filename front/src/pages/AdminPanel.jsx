import { useState, useEffect, useRef } from 'react';
import AiGenerateButton from '../components/AiGenerateButton';
import { Link, useNavigate } from 'react-router-dom';
import EventCard from '../components/EventCard';
import AccountSettings from '../components/AccountSettings';
import { getMe, logoutUser, getEvents, createTournament, 
  updateTournament, deleteTournament, getUsers, getJudges, updateUserStatus, deleteUser,
  getSports, getCompetitionTypes, adminVerifyEmail, 
  uploadTournamentImage, deleteTournamentImage, updateUserRank, makeJudge, makeTrainer } from '../api';
import { formatEvent, formatDate } from '../utils/eventUtils';
import { useToast } from '../context/ToastContext';
import TournamentApplications from '../components/TournamentApplications';
import CabinetMobileNav from '../components/CabinetMobileNav';
import AdminTeams from '../components/AdminTeams';
import { useConfirm } from '../context/ConfirmContext';
import { validateImageFile, MAX_IMAGE_MB } from '../utils/uploadUtils';
import Avatar from '../components/Avatar';
import { uploadUrl } from '../utils/uploadUtils';
import AdminStaff from '../components/AdminStaff';
import AdminSports from '../components/AdminSports';
import { SPORT_RANKS, JUDGE_CATEGORIES } from '../utils/constants';





export default function AdminPanel() {
  const navigate = useNavigate();
  const { showToast } = useToast(); // <-- Хук уведомлений
  const confirm = useConfirm();
  
  const [activeTab, setActiveTab] = useState('dashboard');
  const [adminName, setAdminName] = useState({ firstName: '', lastName: '' });
  const [avatar, setAvatar] = useState(null);
  
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTournament, setEditingTournament] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [imageFile, setImageFile] = useState(null);      // новый файл обложки (еще не загружен)
  const [imageRemoved, setImageRemoved] = useState(false); // админ нажал «Убрать изображение»
  const [managingTournamentId, setManagingTournamentId] = useState(null); // открыт экран заявок турнира
  
  const [tournaments, setTournaments] = useState([]);
  const [usersList, setUsersList] = useState([]);
  const [judgesList, setJudgesList] = useState([]);
  const [loading, setLoading] = useState(true);

  const [userSearch, setUserSearch] = useState('');
  const [judgeSearch, setJudgeSearch] = useState('');
  const [accessChecked, setAccessChecked] = useState(false); // Проверка роли еще не завершена
  const [sportsList, setSportsList] = useState([]);
  const [competitionTypes, setCompetitionTypes] = useState([]);
  const [judgeCandidate, setJudgeCandidate] = useState(null); // пользователь, которого назначают судьей
  const [trainerCandidate, setTrainerCandidate] = useState(null); // пользователь, которого назначают тренером
  const [trainerForm, setTrainerForm] = useState({ sportId: '', organization: '', experience: '' });
  const [judgeForm, setJudgeForm] = useState({ sportId: '', category: '' });
  const tournamentFormRef = useRef(null);
  const descriptionRef = useRef(null);



  // 2. Загрузка всех данных
  const fetchAllData = async () => {
    setLoading(true);
    try {
      const [eventsData, usersData, judgesData, sportsData, typesData, teamsData] = await Promise.all([
        getEvents(),
        getUsers(),
        getJudges(),
        getSports(),
        getCompetitionTypes(),
      ]);


      setTournaments(eventsData.map(formatEvent));
      setSportsList(sportsData);
      setCompetitionTypes(typesData);

      setUsersList(usersData.map(u => ({
        id: u.id_Пользователя,
        name: `${u.Фамилия} ${u.Имя}`,
        email: u.Email,
        emailVerified: u.Email_Подтвержден,
        role: u.Роль,
        status: u.Статус_пользователя || 'Активен',
        isParticipant: Boolean(u.Участник),
        rank: u.Участник?.Спортивный_разряд || ''
      })));


      setJudgesList(judgesData);

    } catch (err) {
      console.error('Ошибка загрузки данных:', err);
      if (err.status === 401 || err.status === 403) {
        // Сессия истекла, пользователя заблокировали или лишили прав
        navigate('/login', { replace: true });
        return;
      }
      showToast('Ошибка загрузки данных', 'error');
    } finally {
      setLoading(false);
    }
  };

    // 1. Проверка доступа: панель только для администратора.
  // Данные загружаем только после успешной проверки роли
  useEffect(() => {
    const init = async () => {
      try {
        const me = await getMe();
        if (me.Роль !== 'Администратор') {
          // Вошел, но не админ — отправляем на главную
          navigate('/', { replace: true });
          return;
        }
        setAdminName({ firstName: me.Имя, lastName: me.Фамилия });
        setAvatar(me.Аватар || null);
        setAccessChecked(true);
        await fetchAllData();
      } catch (err) {
        // Если сессии нет — кидаем на вход
        navigate('/login', { replace: true });
      }
    };
    init();
  }, [navigate]);


  // 3. Выход из системы
  const handleLogout = async () => {
    try {
      await logoutUser();
      navigate('/login');
    } catch (err) {
      showToast('Ошибка выхода', 'error');
    }
  };

  const handleBlockUser = async (user) => {
      const newStatus = user.status === 'Активен' ? 'Заблокирован' : 'Активен';
      try {
          await updateUserStatus(user.id, newStatus);
          await fetchAllData(); // Обновляем список
          showToast(`Пользователь ${newStatus === 'Активен' ? 'разблокирован' : 'заблокирован'}`, 'success');
      } catch (err) {
          showToast('Ошибка: ' + err.message, 'error');
      }
  };

  const openMakeJudge = (user) => {
      setJudgeForm({ sportId: '', category: '' });
      setJudgeCandidate(user);
  };

  const openMakeTrainer = (user) => {
      setTrainerForm({ sportId: '', organization: '', experience: '' });
      setTrainerCandidate(user);
  };

  const handleMakeTrainer = async (e) => {
      e.preventDefault();
      try {
          const result = await makeTrainer(trainerCandidate.id, {
              sportId: trainerForm.sportId ? Number(trainerForm.sportId) : null,
              organization: trainerForm.organization,
              experience: trainerForm.experience
          });
          setTrainerCandidate(null);
          await fetchAllData();
          showToast(result.message, 'success');
      } catch (err) {
          showToast('Ошибка: ' + err.message, 'error');
      }
  };


  const handleMakeJudge = async (e) => {
      e.preventDefault();
      try {
          const result = await makeJudge(judgeCandidate.id, {
              sportId: judgeForm.sportId ? Number(judgeForm.sportId) : null,
              category: judgeForm.category || null
          });
          setJudgeCandidate(null);
          await fetchAllData(); // обновятся и список пользователей, и вкладка «Судьи»
          showToast(result.message, 'success');
      } catch (err) {
          showToast('Ошибка: ' + err.message, 'error');
      }
  };



  const handleRankChange = async (user, rank) => {
      const ok = await confirm({
          title: 'Изменить разряд?',
          message: `${user.name}: ${user.rank || 'без разряда'} → ${rank || 'без разряда'}`,
          confirmText: 'Изменить'
      });
      if (!ok) return; // выпадающий список вернется к значению из usersList
      try {
          const result = await updateUserRank(user.id, rank || null);
          await fetchAllData();
          showToast(result.message, 'success');
      } catch (err) {
          showToast('Ошибка: ' + err.message, 'error');
      }
  };

    const handleVerifyEmail = async (userId) => {
      try {
          await adminVerifyEmail(userId);
          await fetchAllData();
          showToast('Email подтвержден', 'success');
      } catch (err) {
          showToast('Ошибка: ' + err.message, 'error');
      }
  };


  const handleDeleteUser = async (userId) => {
      const user = usersList.find(u => u.id === userId);
      const ok = await confirm({
          title: 'Удалить пользователя?',
          message: `${user?.name || 'Пользователь'} будет удален вместе с заявками и результатами. Действие необратимо.`,
          confirmText: 'Удалить',
          danger: true
      });
      if (!ok) return;
      try {
          await deleteUser(userId);
          await fetchAllData();
          showToast('Пользователь удален', 'success');
      } catch (err) {
          showToast('Ошибка при удалении: ' + err.message, 'error');
      }
  };


  const openCreateModal = () => {
    setEditingTournament(null); setImagePreview(null); setImageFile(null); setImageRemoved(false); setIsModalOpen(true);
  };
  const openEditModal = (t) => {
    setEditingTournament(t); setImagePreview(t.image || null); setImageFile(null); setImageRemoved(false); setIsModalOpen(true);
  };

  const handleImageUpload = (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const error = validateImageFile(file);
    if (error) return showToast(error, 'error');
    setImageFile(file);
    setImageRemoved(false);
    setImagePreview(URL.createObjectURL(file)); // локальный предпросмотр до загрузки
  };

  const handleRemoveImage = () => {
    setImageFile(null);
    setImagePreview(null);
    setImageRemoved(true);
  };


  // 4. СОХРАНЕНИЕ (ЗАМЕНА ALERT НА TOAST)
  const handleSaveTournament = async (e) => {
    e.preventDefault();
    const form = e.target;
    
    const tourData = {
      title: form.title.value,
      description: form.description.value,
      date: form.startDate.value,
      time: form.time.value,
      deadline: form.deadline.value,
      address: form.location.value,
      maxParticipants: Number(form.maxTeams.value) || 0,
      judgeId: form.judgeId.value ? Number(form.judgeId.value) : null,
      sportTypeId: Number(form.sportTypeId.value),
      competitionTypeId: form.competitionTypeId.value ? Number(form.competitionTypeId.value) : null,
      format: form.format.value,
      status: form.status.value
    };

    try {
      let tournamentId = editingTournament?.id;
      if (editingTournament) {
        await updateTournament(tournamentId, tourData);
      } else {
        const result = await createTournament(tourData);
        tournamentId = result.tournament.id_Соревнования;
      }

      // Изображение отдельным запросом: турнир сохранен, даже если картинка не загрузится
      try {
        if (imageFile) await uploadTournamentImage(tournamentId, imageFile);
        else if (imageRemoved && editingTournament?.imagePath) await deleteTournamentImage(tournamentId);
        showToast(editingTournament ? 'Турнир обновлен!' : 'Турнир создан!', 'success');
      } catch (imageError) {
        showToast('Турнир сохранен, но изображение не загрузилось: ' + imageError.message, 'error');
      }

      await fetchAllData();
      setIsModalOpen(false);
      setEditingTournament(null);
      setImagePreview(null);
      setImageFile(null);
    } catch (err) {
      showToast('Ошибка: ' + err.message, 'error');
    }

  };

  
  // 5. УДАЛЕНИЕ
  const handleDeleteTournament = async (id) => {
    const tournament = tournaments.find(t => t.id === id);
    const ok = await confirm({
      title: 'Удалить турнир?',
      message: `«${tournament?.title || 'Турнир'}» будет удален вместе с заявками, сеткой и результатами.`,
      confirmText: 'Удалить',
      danger: true
    });
    if (!ok) return;
    try {
      await deleteTournament(id);
      await fetchAllData();
      showToast('Турнир удален', 'success');
    } catch (err) {
      showToast('Ошибка при удалении: ' + err.message, 'error');
    }
  };


  const getStatusColor = (status) => {
    if (status === 'Регистрация') return 'bg-blue-50 text-blue-600';
    if (status === 'Идет') return 'bg-orange-50 text-orange-600';
    if (status === 'Завершен') return 'bg-gray-100 text-gray-600';
    if (status === 'Черновик') return 'bg-yellow-50 text-yellow-700';
    if (status === 'Отменен' || status === 'Заблокирован') return 'bg-red-50 text-red-600';
    return 'bg-green-50 text-green-600';
  };

  const menuItems = [
    { id: 'dashboard', label: 'Дашборд', icon: '📊' },
    { id: 'tournaments', label: 'Турниры', icon: '🏆' },
    { id: 'users', label: 'Пользователи', icon: '👥' },
    { id: 'judges', label: 'Судьи', icon: '⚖️' },
    { id: 'trainers', label: 'Тренеры', icon: '🎽' },
    { id: 'teams', label: 'Команды', icon: '🛡️' },
    { id: 'sports', label: 'Виды спорта', icon: '🏅' },
    { id: 'settings', label: 'Настройки', icon: '⚙️' },
  ];


  if (!accessChecked) {
    return <div className="flex items-center justify-center min-h-screen text-gray-500">Проверка доступа...</div>;
  }

  return (
    <div className="flex min-h-screen bg-gray-50 font-sans">
      
      <aside className="w-64 bg-white border-r border-gray-200 flex-col justify-between hidden md:flex sticky top-0 h-screen">
        <div>
          <div className="h-16 flex items-center px-6 border-b border-gray-100">
            <Link to="/" className="flex items-center gap-2">
          <span className="inline-block h-7 w-auto overflow-hidden rounded-md">
            <img
              src="/images/logo.png"
              alt="Комспорт"
              className="h-7 w-auto object-contain"
            />
          </span>
          <span className="text-lg font-bold text-gray-900">Комспорт</span>
        </Link>
          </div>
          <div className="p-4">
            <div className="flex items-center gap-3 mb-6 px-2">
              <Avatar
                src={uploadUrl(avatar)}
                name={`${adminName.firstName} ${adminName.lastName}`.trim()}
                size="lg"
              />
              <div>
                <h3 className="font-semibold text-gray-900 text-sm">{adminName.firstName} {adminName.lastName}</h3>
                <p className="text-xs text-gray-500">Полный доступ</p>
              </div>
            </div>
            <nav className="space-y-1">
              {menuItems.map((item) => (
                <button key={item.id} onClick={() => { setActiveTab(item.id); setManagingTournamentId(null); }} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${activeTab === item.id && !managingTournamentId ? 'bg-blue-50 text-blue-700' : 'text-gray-600 hover:bg-gray-50'}`}>
                  <span>{item.icon}</span> {item.label}
                </button>
              ))}
            </nav>
          </div>
        </div>
        <div className="p-4 border-t border-gray-100">
          {/* 6. Кнопка Выйти через сессию */}
          <button onClick={handleLogout} className="w-full flex items-center gap-2 px-3 py-2 text-sm font-medium text-gray-600 rounded-lg hover:bg-gray-50">
            <span>↩</span> Выйти
          </button>
        </div>
      </aside>

      <main className="flex-1 p-8">
        <div className="max-w-6xl mx-auto">
          <CabinetMobileNav
            items={menuItems}
            activeId={managingTournamentId ? null : activeTab}
            onSelect={(id) => { setActiveTab(id); setManagingTournamentId(null); }}
            onLogout={handleLogout}
          />

          {managingTournamentId ? (
            <TournamentApplications
              tournamentId={managingTournamentId}
              onBack={() => setManagingTournamentId(null)}
              onChanged={fetchAllData}
            />
          ) : (<>
          {activeTab === 'dashboard' && (
            <div>
              <h1 className="text-2xl font-bold text-gray-900 mb-1">Админ-панель</h1>
              <p className="text-sm text-gray-500 mb-8">Мониторьте активность платформы.</p>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
                {[{ label: 'Пользователей', value: usersList.length }, { label: 'Активных турниров', value: tournaments.length }, { label: 'Матчей сегодня', value: 0 }, { label: 'Судей', value: judgesList.length }].map((stat, idx) => (
                  <div key={idx} className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm"><p className="text-sm text-gray-500 mb-1">{stat.label}</p><p className="text-3xl font-bold text-gray-900">{stat.value}</p></div>
                ))}
              </div>

              <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm">
                <div className="flex justify-between items-center mb-6">
                  <h2 className="text-lg font-semibold text-gray-900">Управление турнирами</h2>
                  <button onClick={openCreateModal} className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700">Создать турнир</button>
                </div>
                <div className="overflow-x-auto">
                  {loading ? <p>Загрузка...</p> : (
                    <table className="w-full text-left border-collapse">
                      <thead><tr className="border-b border-gray-200 text-sm text-gray-500"><th className="pb-3 font-medium">Название</th><th className="pb-3 font-medium">Даты</th><th className="pb-3 font-medium">Статус</th><th className="pb-3 font-medium">Участников</th><th className="pb-3 font-medium text-right">Действия</th></tr></thead>
                      <tbody>
                        {tournaments.map((t) => (
                          <tr key={t.id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50">
                            <td className="py-4 font-medium text-gray-900">{t.title}</td>
                            <td className="py-4 text-sm text-gray-500">{formatDate(t.startDate)}</td>
                            <td className="py-4"><span className={`px-2.5 py-1 rounded-md text-xs font-medium ${getStatusColor(t.status)}`}>{t.status}</span></td>
                            <td className="py-4 text-sm text-gray-900">{t.registered} / {t.maxParticipants || '∞'}</td>
                            <td className="py-4 text-right">
                              <button onClick={() => setManagingTournamentId(t.id)} className="text-gray-500 hover:text-gray-800 mr-3" title="Заявки и категории">📋</button>
                              <button onClick={() => openEditModal(t)} className="text-blue-500 hover:text-blue-700 mr-3">✏️</button>
                              <button onClick={() => handleDeleteTournament(t.id)} className="text-red-500 hover:text-red-700">🗑️</button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'tournaments' && (
            <div>
              <div className="flex justify-between items-center mb-6">
                <h1 className="text-2xl font-bold text-gray-900">Все турниры</h1>
                <button onClick={openCreateModal} className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700">Создать турнир</button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {tournaments.map((t) => (
                  <EventCard key={t.id} event={t} isAdminView={true} onDelete={() => handleDeleteTournament(t.id)} onEdit={() => openEditModal(t)} onManage={() => setManagingTournamentId(t.id)} />
                ))}
              </div>
            </div>
          )}

          {activeTab === 'users' && (
              <div>
                  <h1 className="text-2xl font-bold text-gray-900 mb-6">Пользователи</h1>
                  <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm">
                      <input type="text" placeholder="Поиск..." value={userSearch} onChange={(e) => setUserSearch(e.target.value)} className="w-full max-w-md px-4 py-2 mb-6 border rounded-lg" />
                      <table className="w-full text-left border-collapse">
                          <thead>
                              <tr className="border-b text-sm text-gray-500">
                                  <th className="pb-3">Пользователь</th>
                                  <th className="pb-3">Роль</th>
                                  <th className="pb-3">Разряд</th>
                                  <th className="pb-3">Статус</th>
                                  <th className="pb-3 text-right">Действия</th>
                              </tr>
                          </thead>
                          <tbody>
                              {usersList.filter(u => u.name.toLowerCase().includes(userSearch.toLowerCase())).map((u) => (
                                  <tr key={u.id} className="border-b hover:bg-gray-50">
                                      <td className="py-4">
                                          <div className="font-medium text-gray-900">{u.name}</div>
                                          <div className="text-sm text-gray-500">{u.email}</div>
                                          {!u.emailVerified && (
                                              <div className="mt-1 flex items-center gap-2">
                                                  <span className="px-2 py-0.5 rounded text-xs font-medium bg-yellow-50 text-yellow-700">Email не подтвержден</span>
                                                  <button onClick={() => handleVerifyEmail(u.id)} className="text-xs font-medium text-blue-600 hover:underline">Подтвердить</button>
                                              </div>
                                          )}
                                      </td>
                                      <td className="py-4 text-sm text-gray-600">{u.role}</td>
                                      <td className="py-4">
                                          {u.isParticipant ? (
                                              <select
                                                  value={u.rank}
                                                  onChange={(e) => handleRankChange(u, e.target.value)}
                                                  className="px-2 py-1.5 border rounded-lg text-sm bg-white"
                                              >
                                                  <option value="">Без разряда</option>
                                                  {/* Значение не из списка (старые данные) тоже показываем */}
                                                  {[...new Set([...(u.rank ? [u.rank] : []), ...SPORT_RANKS])].map(r => (
                                                      <option key={r} value={r}>{r}</option>
                                                  ))}
                                              </select>
                                          ) : (
                                              <span className="text-sm text-gray-400">—</span>
                                          )}
                                      </td>
                                      <td className="py-4">
                                          <span className={`px-2 py-1 rounded text-xs font-medium ${u.status === 'Заблокирован' ? 'bg-red-50 text-red-600' : 'bg-green-50 text-green-600'}`}>
                                              {u.status}
                                          </span>
                                      </td>
                                      <td className="py-4 text-right">
                                          <button 
                                              onClick={() => handleBlockUser(u)}
                                              className={`px-3 py-1 text-xs font-medium rounded mr-2 ${
                                                  u.status === 'Заблокирован' ? 'text-green-600 bg-green-50 hover:bg-green-100' : 'text-orange-600 bg-orange-50 hover:bg-orange-100'
                                              }`}
                                          >
                                          {u.status === 'Заблокирован' ? 'Разблокировать' : 'Заблокировать'}
                                          </button>
                                            {u.role === 'Участник' && u.status === 'Активен' && (
                                              <button
                                                  onClick={() => openMakeTrainer(u)}
                                                  className="px-3 py-1 text-xs font-medium rounded mr-2 text-green-700 bg-green-50 hover:bg-green-100"
                                              >
                                                  Назначить тренером
                                              </button>
                                          )}

                                            {(u.role === 'Участник' || u.role === 'Тренер') && u.status === 'Активен' && (
                                              <button
                                                  onClick={() => openMakeJudge(u)}
                                                  className="px-3 py-1 text-xs font-medium rounded mr-2 text-blue-600 bg-blue-50 hover:bg-blue-100"
                                              >
                                                  Назначить судьей
                                              </button>
                                          )}
                                          <button 
                                              onClick={() => handleDeleteUser(u.id)}
                                              className="px-3 py-1 text-xs font-medium text-red-600 bg-red-50 rounded hover:bg-red-100"
                                          >
                                              Удалить
                                          </button>
                                      </td>
                                  </tr>
                              ))}
                          </tbody>
                      </table>
                  </div>
              </div>
          )}

          {activeTab === 'judges' && (
            <div>
              <h1 className="text-2xl font-bold text-gray-900 mb-6">Судьи</h1>
              <AdminStaff role="Судья" sports={sportsList} onChanged={fetchAllData} />
            </div>
          )}

          {activeTab === 'trainers' && (
            <div>
              <h1 className="text-2xl font-bold text-gray-900 mb-6">Тренеры</h1>
              <AdminStaff role="Тренер" sports={sportsList} onChanged={fetchAllData} />
            </div>
          )}

          {activeTab === 'sports' && (
            <div>
              <h1 className="text-2xl font-bold text-gray-900 mb-6">Виды спорта</h1>
              <AdminSports onChanged={fetchAllData} />
            </div>
          )}


          {activeTab === 'teams' && (
            <div>
              <h1 className="text-2xl font-bold text-gray-900 mb-6">Команды</h1>
              <AdminTeams sports={sportsList} />
            </div>
          )}


          {activeTab === 'settings' && <AccountSettings role="admin" onSave={(data) => setAdminName(data)} />}
          </>
          )
          }
        </div>
      </main>

      {isModalOpen && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4 backdrop-blur-sm">
          <div className="bg-white rounded-2xl p-6 w-full max-w-lg shadow-xl relative max-h-[90vh] overflow-y-auto">
            <button onClick={() => setIsModalOpen(false)} className="absolute top-4 right-4 text-gray-400 hover:text-gray-700">✕</button>
            <h2 className="text-xl font-bold text-gray-900 mb-6">{editingTournament ? 'Редактирование' : 'Создание'} турнира</h2>
            
            <form ref={tournamentFormRef} onSubmit={handleSaveTournament} className="space-y-4">
              <div><label className="block mb-1 text-sm font-medium text-gray-700">Название</label><input name="title" required type="text" defaultValue={editingTournament?.title || ''} className="w-full px-3 py-2 border rounded-lg" /></div>
              <div>
                <label className="block mb-1 text-sm font-medium text-gray-700">Изображение</label>
                {imagePreview ? (
                  <div className="relative">
                    <img src={imagePreview} alt="Обложка" className="w-full aspect-video object-cover rounded-lg border border-gray-200" />
                    <div className="absolute top-2 right-2 flex gap-2">
                      <label className="px-3 py-1.5 text-xs font-medium text-gray-700 bg-white/90 rounded-lg shadow cursor-pointer hover:bg-white">
                        Заменить
                        <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleImageUpload} className="hidden" />
                      </label>
                      <button type="button" onClick={handleRemoveImage} className="px-3 py-1.5 text-xs font-medium text-red-600 bg-white/90 rounded-lg shadow hover:bg-white">Убрать</button>
                    </div>
                  </div>
                ) : (
                  <label className="flex flex-col items-center justify-center w-full aspect-video border-2 border-dashed border-gray-300 rounded-lg cursor-pointer hover:bg-gray-50 text-gray-500">
                    <span className="text-3xl mb-1">🖼️</span>
                    <span className="text-sm">Выбрать изображение</span>
                    <span className="text-xs text-gray-400">JPG, PNG или WebP, до {MAX_IMAGE_MB} МБ, лучше 16:9</span>
                    <input type="file" accept="image/jpeg,image/png,image/webp" onChange={handleImageUpload} className="hidden" />
                  </label>
                )}
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="text-sm font-medium text-gray-700">Описание</label>
                  <AiGenerateButton
                    currentText={() => descriptionRef.current?.value}
                    onResult={(text) => { descriptionRef.current.value = text; }}
                    getData={() => {
                      const f = tournamentFormRef.current.elements;
                      return {
                        type: 'tournament',
                        tournamentId: editingTournament?.id,
                        title: f.title.value,
                        sportId: f.sportTypeId.value,
                        competitionTypeId: f.competitionTypeId.value,
                        format: f.format.value,
                        date: f.startDate.value,
                        time: f.time.value,
                        location: f.location.value,
                        maxParticipants: f.maxTeams.value,
                        ageLimit: editingTournament?.ageLimit
                      };
                    }}
                  />
                </div>
                <textarea ref={descriptionRef} name="description" rows={3} defaultValue={editingTournament?.description || ''} className="w-full px-3 py-2 border rounded-lg resize-none" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block mb-1 text-sm font-medium text-gray-700">Вид спорта</label>
                  <select name="sportTypeId" required defaultValue={editingTournament?.sportId || ''} className="w-full px-3 py-2 border rounded-lg bg-white">
                    <option value="" disabled>Выберите...</option>
                    {sportsList.map(s => <option key={s.id_Вида_Спорта} value={s.id_Вида_Спорта}>{s.Название_вида}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block mb-1 text-sm font-medium text-gray-700">Тип</label>
                  <select name="competitionTypeId" defaultValue={editingTournament?.typeId || ''} className="w-full px-3 py-2 border rounded-lg bg-white">
                    <option value="">Не указан</option>
                    {competitionTypes.map(ct => <option key={ct.id_Типа_Соревнования} value={ct.id_Типа_Соревнования}>{ct.Название_типа}</option>)}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block mb-1 text-sm font-medium text-gray-700">Формат участия</label>
                  <select name="format" defaultValue={editingTournament?.format || 'Индивидуальный'} className="w-full px-3 py-2 border rounded-lg bg-white">
                    <option value="Индивидуальный">Индивидуальный</option>
                    <option value="Командный">Командный</option>
                  </select>
                </div>
                <div>
                  <label className="block mb-1 text-sm font-medium text-gray-700">Статус</label>
                  <select name="status" defaultValue={editingTournament?.status || 'Регистрация'} className="w-full px-3 py-2 border rounded-lg bg-white">
                    {['Черновик', 'Регистрация', 'Идет', 'Завершен', 'Отменен'].map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              </div>
              
              <div className="grid grid-cols-2 gap-4">
                <div><label className="block mb-1 text-sm font-medium text-gray-700">Макс. участников</label><input name="maxTeams" type="number" min="0" defaultValue={editingTournament?.maxParticipants || 0} className="w-full px-3 py-2 border rounded-lg" /></div>
                <div>
                  <label className="block mb-1 text-sm font-medium text-gray-700">Главный судья</label>
                  <select name="judgeId" defaultValue={editingTournament?.judgeId || ''} className="w-full px-3 py-2 border rounded-lg bg-white">
                    <option value="">Не назначен</option>
                    {judgesList.filter(j => j.active !== false).map(j => <option key={j.id} value={j.id}>{j.name}</option>)}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div><label className="block mb-1 text-sm font-medium text-gray-700">Дата проведения</label><input name="startDate" type="date" defaultValue={editingTournament?.startDate || ''} required className="w-full px-3 py-2 border rounded-lg" /></div>
                <div><label className="block mb-1 text-sm font-medium text-gray-700">Время начала</label><input name="time" type="time" defaultValue={editingTournament?.time || ''} className="w-full px-3 py-2 border rounded-lg" /></div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div><label className="block mb-1 text-sm font-medium text-gray-700">Запись до</label><input name="deadline" type="date" defaultValue={editingTournament?.deadline || ''} className="w-full px-3 py-2 border rounded-lg" /></div>
                <div><label className="block mb-1 text-sm font-medium text-gray-700">Место</label><input name="location" type="text" defaultValue={editingTournament?.address || ''} className="w-full px-3 py-2 border rounded-lg" /></div>
              </div>

              <div className="pt-4 flex gap-3">
                <button type="button" onClick={() => setIsModalOpen(false)} className="flex-1 py-2.5 font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200">Отмена</button>
                <button type="submit" className="flex-1 py-2.5 font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700">Сохранить</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {judgeCandidate && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4 backdrop-blur-sm" onClick={() => setJudgeCandidate(null)}>
          <form
            onSubmit={handleMakeJudge}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl p-6 w-full max-w-md shadow-xl space-y-4"
          >
            <div>
              <h2 className="text-lg font-semibold text-gray-900">Назначить судьей</h2>
              <p className="mt-1 text-sm text-gray-500">
                {judgeCandidate.name} ({judgeCandidate.role.toLowerCase()}) получит кабинет судьи.
                История выступлений и составы команд сохранятся, но личный кабинет участника или тренера станет недоступен.
              </p>
            </div>

            <div>
              <label className="block mb-1 text-sm font-medium text-gray-700">Вид спорта</label>
              <select
                value={judgeForm.sportId}
                onChange={(e) => setJudgeForm(f => ({ ...f, sportId: e.target.value }))}
                className="w-full px-3 py-2 border rounded-lg bg-white"
              >
                <option value="">Не указан</option>
                {sportsList.map(s => <option key={s.id_Вида_Спорта} value={s.id_Вида_Спорта}>{s.Название_вида}</option>)}
              </select>
            </div>

            <div>
              <label className="block mb-1 text-sm font-medium text-gray-700">Судейская категория</label>
              <select
                value={judgeForm.category}
                onChange={(e) => setJudgeForm(f => ({ ...f, category: e.target.value }))}
                className="w-full px-3 py-2 border rounded-lg bg-white"
              >
                <option value="">Не указана</option>
                {JUDGE_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>

            <div className="pt-2 flex justify-end gap-3">
              <button type="button" onClick={() => setJudgeCandidate(null)} className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200">
                Отмена
              </button>
              <button type="submit" className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700">
                Назначить
              </button>
            </div>
          </form>
        </div>
      )}
      {trainerCandidate && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4 backdrop-blur-sm" onClick={() => setTrainerCandidate(null)}>
          <form
            onSubmit={handleMakeTrainer}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl p-6 w-full max-w-md shadow-xl space-y-4"
          >
            <div>
              <h2 className="text-lg font-semibold text-gray-900">Назначить тренером</h2>
              <p className="mt-1 text-sm text-gray-500">
                {trainerCandidate.name} получит кабинет тренера. История выступлений сохранится.
                Команды назначаются во вкладке «Команды».
              </p>
            </div>

            <div>
              <label className="block mb-1 text-sm font-medium text-gray-700">Вид спорта</label>
              <select
                value={trainerForm.sportId}
                onChange={(e) => setTrainerForm(f => ({ ...f, sportId: e.target.value }))}
                className="w-full px-3 py-2 border rounded-lg bg-white"
              >
                <option value="">Не указан</option>
                {sportsList.map(s => <option key={s.id_Вида_Спорта} value={s.id_Вида_Спорта}>{s.Название_вида}</option>)}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block mb-1 text-sm font-medium text-gray-700">Стаж, лет</label>
                <input
                  type="number" min="0" max="80"
                  value={trainerForm.experience}
                  onChange={(e) => setTrainerForm(f => ({ ...f, experience: e.target.value }))}
                  className="w-full px-3 py-2 border rounded-lg"
                />
              </div>
              <div>
                <label className="block mb-1 text-sm font-medium text-gray-700">Организация</label>
                <input
                  value={trainerForm.organization}
                  onChange={(e) => setTrainerForm(f => ({ ...f, organization: e.target.value }))}
                  placeholder="СШОР №1"
                  className="w-full px-3 py-2 border rounded-lg"
                />
              </div>
            </div>

            <div className="pt-2 flex justify-end gap-3">
              <button type="button" onClick={() => setTrainerCandidate(null)} className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200">
                Отмена
              </button>
              <button type="submit" className="px-4 py-2 text-sm font-medium text-white bg-green-600 rounded-lg hover:bg-green-700">
                Назначить
              </button>
            </div>
          </form>
        </div>
      )}

    </div>
  );
}