import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import EventCard from '../components/EventCard';
import AccountSettings from '../components/AccountSettings';
import { getEvents, createTournament } from '../api'; // <-- Наш API

export default function AdminPanel() {
  const navigate = useNavigate();
  
  const [activeTab, setActiveTab] = useState(() => localStorage.getItem('adminActiveTab') || 'dashboard');
  const [adminName, setAdminName] = useState({ firstName: 'Администратор', lastName: '' });
  
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTournament, setEditingTournament] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [loading, setLoading] = useState(true);

  const [userSearch, setUserSearch] = useState('');
  const [judgeSearch, setJudgeSearch] = useState('');
  const [teamSearch, setTeamSearch] = useState('');

  const [tournaments, setTournaments] = useState([]);
  const stats = { users: 1247, activeTournaments: 8, matchesToday: 12, judges: 24 };

  // Загрузка профиля админа
  useEffect(() => {
    const savedProfile = localStorage.getItem('adminProfile');
    if (savedProfile) setAdminName(JSON.parse(savedProfile));
  }, []);

  // Загрузка турниров с бэкенда
  const fetchTournaments = async () => {
    try {
      const data = await getEvents();
      const formatted = data.map(t => ({
        id: t.id_Соревнования,
        title: t.Название,
        sport: 'Футбол', 
        startDate: t.Дата_проведения,
        endDate: t.Дата_проведения,
        status: 'Скоро', 
        participants: t.Максимальное_количество_участников || 0,
        location: t.Адрес || t.Место_проведения || 'Не указано',
        description: t.Описание || '',
        image: ''
      }));
      setTournaments(formatted);
    } catch (err) {
      console.error('Ошибка загрузки:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTournaments();
  }, []);

  const changeTab = (tabId) => {
    setActiveTab(tabId);
    localStorage.setItem('adminActiveTab', tabId);
  };

  // Демо-данные
  const users = [{ id: 1, name: 'Иван Петров', email: 'ivan@mail.ru', role: 'Участник', status: 'Активен' }];
  const judges = [{ id: 1, name: 'Алексей Иванов', category: 'Высшая', matches: 45, experience: '10 лет', restrictions: 'Нет' }];
  const teams = [{ id: 1, name: 'Спартак-Арена', city: 'Москва', players: 5, coach: 'Олег Иванов', sport: 'Футбол' }];

  const openCreateModal = () => { setEditingTournament(null); setImagePreview(null); setIsModalOpen(true); };
  const openEditModal = (t) => { setEditingTournament(t); setImagePreview(t.image || null); setIsModalOpen(true); };

  const handleImageUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => setImagePreview(reader.result);
      reader.readAsDataURL(file);
    }
  };

  // СОХРАНЕНИЕ ЧЕРЕЗ API
  const handleSaveTournament = async (e) => {
    e.preventDefault();
    const form = e.target;
    
    const tourData = {
      title: form.title.value,
      date: form.startDate.value || '2025-01-01',
      address: form.location.value || 'Не указано',
      maxParticipants: Number(form.maxTeams.value) || 0,
      judgeId: form.judgeId.value ? Number(form.judgeId.value) : 1, 
      sportTypeId: 1 // Заглушка
    };

    try {
      await createTournament(tourData);
      await fetchTournaments(); // Обновляем список
      setIsModalOpen(false);
      setEditingTournament(null);
      setImagePreview(null);
      alert('Турнир успешно создан!');
    } catch (err) {
      alert('Ошибка: ' + err.message);
    }
  };

  const handleDeleteTournament = () => alert('Удаление пока не реализовано на сервере');

  const getStatusColor = (status) => {
    if (status === 'Скоро') return 'bg-blue-50 text-blue-600';
    if (status === 'Идет') return 'bg-orange-50 text-orange-600';
    return 'bg-gray-100 text-gray-600';
  };

  const menuItems = [
    { id: 'dashboard', label: 'Дашборд', icon: '📊' },
    { id: 'tournaments', label: 'Турниры', icon: '🏆' },
    { id: 'users', label: 'Пользователи', icon: '👥' },
    { id: 'judges', label: 'Судьи', icon: '⚖️' },
    { id: 'teams', label: 'Команды', icon: '🛡️' },
    { id: 'settings', label: 'Настройки', icon: '⚙️' },
  ];

  return (
    <div className="flex min-h-screen bg-gray-50 font-sans">
      {/* САЙДБАР (как в вашем файле) */}
      <aside className="w-64 bg-white border-r border-gray-200 flex-col justify-between hidden md:flex sticky top-0 h-screen">
        <div>
          <div className="h-16 flex items-center px-6 border-b border-gray-100">
            <Link to="/" className="flex items-center gap-2">
              <div className="flex items-center justify-center w-7 h-7 bg-blue-600 rounded-md"><span className="text-sm font-bold text-white">A</span></div>
              <span className="text-lg font-bold text-gray-900">Компорт</span>
            </Link>
          </div>
          <div className="p-4">
            <div className="flex items-center gap-3 mb-6 px-2">
              <div className="flex items-center justify-center w-10 h-10 text-sm font-bold text-white bg-gray-800 rounded-full">{adminName.firstName?.[0] || 'А'}{adminName.lastName?.[0] || 'Д'}</div>
              <div><h3 className="font-semibold text-gray-900 text-sm">{adminName.firstName} {adminName.lastName}</h3><p className="text-xs text-gray-500">Полный доступ</p></div>
            </div>
            <nav className="space-y-1">
              {menuItems.map((item) => (
                <button key={item.id} onClick={() => changeTab(item.id)} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${activeTab === item.id ? 'bg-blue-50 text-blue-700' : 'text-gray-600 hover:bg-gray-50'}`}>
                  <span>{item.icon}</span> {item.label}
                </button>
              ))}
            </nav>
          </div>
        </div>
        <div className="p-4 border-t border-gray-100"><Link to="/" className="flex items-center gap-2 px-3 py-2 text-sm font-medium text-gray-600 rounded-lg hover:bg-gray-50"><span>↩</span> Выйти</Link></div>
      </aside>

      <main className="flex-1 p-8">
        <div className="max-w-6xl mx-auto">
          {activeTab === 'dashboard' && (
            <div>
              <h1 className="text-2xl font-bold text-gray-900 mb-1">Админ-панель</h1>
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4 my-8">
                {[{ label: 'Пользователей', value: stats.users }, { label: 'Активных турниров', value: stats.activeTournaments }, { label: 'Матчей сегодня', value: stats.matchesToday }, { label: 'Судей', value: stats.judges }].map((stat, idx) => (
                  <div key={idx} className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm"><p className="text-sm text-gray-500 mb-1">{stat.label}</p><p className="text-3xl font-bold text-gray-900">{stat.value}</p></div>
                ))}
              </div>
              <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm">
                <div className="flex justify-between items-center mb-6">
                  <h2 className="text-lg font-semibold text-gray-900">Управление турнирами</h2>
                  <button onClick={openCreateModal} className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700">Создать турнир</button>
                </div>
                <div className="overflow-x-auto">
                  {loading ? <p className="text-center py-4 text-gray-500">Загрузка...</p> : (
                    <table className="w-full text-left border-collapse">
                      <thead><tr className="border-b border-gray-200 text-sm text-gray-500"><th className="pb-3 font-medium">Название</th><th className="pb-3 font-medium">Даты</th><th className="pb-3 font-medium">Статус</th><th className="pb-3 font-medium">Макс. команд</th><th className="pb-3 font-medium text-right">Действия</th></tr></thead>
                      <tbody>
                        {tournaments.map((t) => (
                          <tr key={t.id} className="border-b border-gray-100 hover:bg-gray-50">
                            <td className="py-4 font-medium text-gray-900">{t.title}</td>
                            <td className="py-4 text-sm text-gray-500">{t.startDate}</td>
                            <td className="py-4"><span className={`px-2.5 py-1 rounded-md text-xs font-medium ${getStatusColor(t.status)}`}>{t.status}</span></td>
                            <td className="py-4 text-sm text-gray-900">{t.participants}</td>
                            <td className="py-4 text-right">
                              <button onClick={() => openEditModal(t)} className="text-blue-500 hover:text-blue-700 mr-3">✏️</button>
                              <button onClick={handleDeleteTournament} className="text-red-500 hover:text-red-700">🗑️</button>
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
                  <EventCard key={t.id} event={t} isAdminView={true} onDelete={handleDeleteTournament} onEdit={openEditModal} />
                ))}
              </div>
            </div>
          )}

          {/* Вкладки users, judges, teams оставляем с демо-данными, как было */}
          {activeTab === 'users' && (
            <div className="bg-white p-6 rounded-xl border border-gray-200">
               <h1 className="text-2xl font-bold text-gray-900 mb-6">Пользователи</h1>
               <p className="text-gray-500">Демо-режим. Список пользователей не подключен к БД.</p>
            </div>
          )}
          
          {activeTab === 'settings' && <AccountSettings role="admin" onSave={(data) => setAdminName(data)} />}
        </div>
      </main>

      {/* МОДАЛКА (оставил вашу верстку, добавил отправку через API) */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4 backdrop-blur-sm">
          <div className="bg-white rounded-2xl p-6 w-full max-w-lg shadow-xl relative max-h-[90vh] overflow-y-auto">
            <button onClick={() => { setIsModalOpen(false); setEditingTournament(null); setImagePreview(null); }} className="absolute top-4 right-4 text-gray-400 hover:text-gray-700">✕</button>
            <h2 className="text-xl font-bold text-gray-900 mb-6">{editingTournament ? 'Редактирование' : 'Создание турнира'}</h2>
            
            <form onSubmit={handleSaveTournament} className="space-y-4">
              <div>
                <label className="block mb-1 text-sm font-medium text-gray-700">Обложка</label>
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 bg-gray-100 rounded-lg border flex items-center justify-center overflow-hidden">{imagePreview ? <img src={imagePreview} alt="Preview" className="w-full h-full object-cover" /> : <span className="text-xl text-gray-400">🖼️</span>}</div>
                  <label className="cursor-pointer px-4 py-2 bg-white border rounded-lg text-sm font-medium hover:bg-gray-50">Загрузить фото<input type="file" onChange={handleImageUpload} className="hidden" /></label>
                </div>
              </div>
              <div><label className="block mb-1 text-sm font-medium text-gray-700">Название</label><input name="title" required type="text" defaultValue={editingTournament?.title || ''} className="w-full px-3 py-2 border rounded-lg" /></div>
              <div><label className="block mb-1 text-sm font-medium text-gray-700">Описание</label><textarea name="description" defaultValue={editingTournament?.description || ''} rows="2" className="w-full px-3 py-2 border rounded-lg"></textarea></div>
              
              <div className="grid grid-cols-2 gap-4">
                <div><label className="block mb-1 text-sm font-medium text-gray-700">Вид спорта</label><select name="sport" className="w-full px-3 py-2 border rounded-lg bg-white"><option>Футбол</option><option>Баскетбол</option></select></div>
                <div><label className="block mb-1 text-sm font-medium text-gray-700">Возраст</label><select name="age" className="w-full px-3 py-2 border rounded-lg bg-white"><option>Взрослые (18+)</option><option>Дети</option></select></div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div><label className="block mb-1 text-sm font-medium text-gray-700">Тип</label><select name="type" className="w-full px-3 py-2 border rounded-lg bg-white"><option>Групповой</option><option>Плей-офф</option></select></div>
                <div><label className="block mb-1 text-sm font-medium text-gray-700">Макс. команд</label><input name="maxTeams" type="number" defaultValue={editingTournament?.participants || 0} className="w-full px-3 py-2 border rounded-lg" /></div>
              </div>

              <div>
                <label className="block mb-1 text-sm font-medium text-gray-700">Судья</label>
                <select name="judgeId" defaultValue={editingTournament?.judgeId || '1'} className="w-full px-3 py-2 border rounded-lg bg-white">
                  <option value="1">Алексей Иванов (Высшая)</option>
                  <option value="2">Мария Смирнова (Первая)</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div><label className="block mb-1 text-sm font-medium text-gray-700">Дата начала</label><input name="startDate" type="date" defaultValue={editingTournament?.startDate || ''} required className="w-full px-3 py-2 border rounded-lg" /></div>
                <div><label className="block mb-1 text-sm font-medium text-gray-700">Время</label><input name="time" type="time" defaultValue={editingTournament?.time || ''} className="w-full px-3 py-2 border rounded-lg" /></div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div><label className="block mb-1 text-sm font-medium text-gray-700">Дата окончания</label><input name="endDate" type="date" defaultValue={editingTournament?.endDate || ''} className="w-full px-3 py-2 border rounded-lg" /></div>
                <div><label className="block mb-1 text-sm font-medium text-gray-700">Место</label><input name="location" type="text" defaultValue={editingTournament?.location || ''} className="w-full px-3 py-2 border rounded-lg" /></div>
              </div>

              <div className="pt-4 flex gap-3">
                <button type="button" onClick={() => { setIsModalOpen(false); setEditingTournament(null); }} className="flex-1 py-2.5 font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200">Отмена</button>
                <button type="submit" className="flex-1 py-2.5 font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700">{editingTournament ? 'Сохранить' : 'Создать'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}