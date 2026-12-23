import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getMe, logoutUser, getMyTeams, createTeam, getSports, getCoachProfile, updateCoachProfile, getMyApplications, withdrawTeamFromTournament } from '../api';
import { useToast } from '../context/ToastContext';
import AccountSettings from '../components/AccountSettings';
import CabinetMobileNav from '../components/CabinetMobileNav';
import InvitationsList from '../components/InvitationsList';
import MyApplications from '../components/MyApplications';
import TeamManager from '../components/TeamManager';
import { getHomeByRole } from '../utils/authUtils';

const menuItems = [
  { id: 'teams', label: 'Мои команды', icon: '🛡️' },
  { id: 'invitations', label: 'Приглашения', icon: '✉️' },
  { id: 'tournaments', label: 'Соревнования', icon: '🏆' },
  { id: 'settings', label: 'Настройки', icon: '⚙️' },
];

export default function CoachPanel() {
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState('teams');
  const [loading, setLoading] = useState(true);
  const [coachName, setCoachName] = useState({ firstName: '', lastName: '' });
  const [teams, setTeams] = useState([]);
  const [sports, setSports] = useState([]);
  const [applications, setApplications] = useState({ participant: [], teams: [] });
  const [selectedTeamId, setSelectedTeamId] = useState(null);
  const [createForm, setCreateForm] = useState({ name: '', sportId: '', description: '' });
  const [coachForm, setCoachForm] = useState({ organization: '', experience: '', sportId: '' });
  const [busy, setBusy] = useState(false);

  const loadTeams = async () => setTeams(await getMyTeams());
  const loadApplications = async () => setApplications(await getMyApplications());

  useEffect(() => {
    const init = async () => {
      try {
        const me = await getMe();
        if (me.Роль !== 'Тренер') {
          navigate(getHomeByRole(me.Роль), { replace: true });
          return;
        }
        setCoachName({ firstName: me.Имя, lastName: me.Фамилия });
        const [, sportsData, coachData] = await Promise.all([loadTeams(), getSports(), getCoachProfile(), loadApplications()]);
        setSports(sportsData);
        setCoachForm(coachData);
        setCreateForm(f => ({ ...f, sportId: coachData.sportId || '' }));
      } catch (err) {
        if (err.status === 401) navigate('/login', { replace: true });
        else showToast('Ошибка загрузки: ' + err.message, 'error');
      } finally {
        setLoading(false);
      }
    };
    init();
  }, [navigate]); // eslint-disable-line react-hooks/exhaustive-deps

  const selectTab = (id) => {
    setActiveTab(id);
    setSelectedTeamId(null);
  };

  const handleLogout = async () => {
    try {
      await logoutUser();
      navigate('/login');
    } catch (err) {
      showToast('Ошибка выхода', 'error');
    }
  };

  const handleCreateTeam = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const result = await createTeam(createForm);
      showToast(result.message, 'success');
      setCreateForm(f => ({ ...f, name: '', description: '' }));
      await loadTeams();
      setSelectedTeamId(result.team.id); // сразу открываем управление новой командой
    } catch (err) {
      showToast('Ошибка: ' + err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCoach = async (e) => {
    e.preventDefault();
    try {
      const result = await updateCoachProfile(coachForm);
      showToast(result.message, 'success');
    } catch (err) {
      showToast('Ошибка: ' + err.message, 'error');
    }
  };

  const handleWithdraw = async (application) => {
    if (!window.confirm(`Отозвать заявку команды «${application.teamName}» на «${application.title}»?`)) return;
    try {
      await withdrawTeamFromTournament(application.tournamentId, application.teamId);
      await loadApplications();
      showToast('Заявка отозвана', 'success');
    } catch (err) {
      showToast('Ошибка: ' + err.message, 'error');
    }
  };

  if (loading) return <div className="flex items-center justify-center min-h-screen text-gray-500">Загрузка кабинета...</div>;

  const inputClass = 'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';
  const initials = `${coachName.firstName?.[0] || ''}${coachName.lastName?.[0] || ''}`.toUpperCase();

  return (
    <div className="flex min-h-screen bg-gray-50 font-sans">
      <aside className="w-64 bg-white border-r border-gray-200 flex-col justify-between hidden md:flex sticky top-0 h-screen">
        <div>
          <div className="h-16 flex items-center px-6 border-b border-gray-100">
            <Link to="/" className="flex items-center gap-2">
              <div className="flex items-center justify-center w-7 h-7 bg-blue-600 rounded-md"><span className="text-sm font-bold text-white">A</span></div>
              <span className="text-lg font-bold text-gray-900">Комспорт</span>
            </Link>
          </div>
          <div className="p-4">
            <div className="flex items-center gap-3 mb-6 px-2">
              <div className="flex items-center justify-center w-10 h-10 text-sm font-bold text-white bg-green-600 rounded-full">{initials}</div>
              <div>
                <h3 className="font-semibold text-gray-900 text-sm">{coachName.firstName} {coachName.lastName}</h3>
                <p className="text-xs text-gray-500">Тренер</p>
              </div>
            </div>
            <nav className="space-y-1">
              {menuItems.map(item => (
                <button key={item.id} onClick={() => selectTab(item.id)} className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${activeTab === item.id ? 'bg-blue-50 text-blue-700' : 'text-gray-600 hover:bg-gray-50'}`}>
                  <span>{item.icon}</span> {item.label}
                </button>
              ))}
            </nav>
          </div>
        </div>
        <div className="p-4 border-t border-gray-100">
          <button onClick={handleLogout} className="w-full flex items-center gap-2 px-3 py-2 text-sm font-medium text-gray-600 rounded-lg hover:bg-gray-50">
            <span>↩</span> Выйти
          </button>
        </div>
      </aside>

      <main className="flex-1 p-4 md:p-8">
        <div className="max-w-5xl mx-auto">
          <CabinetMobileNav items={menuItems} activeId={activeTab} onSelect={selectTab} onLogout={handleLogout} />

          <h1 className="text-2xl font-bold text-gray-900 mb-6">{menuItems.find(i => i.id === activeTab)?.label}</h1>

          {/* --- МОИ КОМАНДЫ --- */}
          {activeTab === 'teams' && (
            selectedTeamId ? (
              <div>
                <button onClick={() => setSelectedTeamId(null)} className="text-sm text-blue-600 hover:underline mb-4">← Ко всем командам</button>
                <TeamManager teamId={selectedTeamId} onChanged={loadTeams} />
              </div>
            ) : (
              <div className="space-y-6">
                {teams.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {teams.map(t => (
                      <button key={t.id} onClick={() => setSelectedTeamId(t.id)} className="text-left bg-white border border-gray-200 rounded-xl p-5 shadow-sm hover:shadow-md transition-shadow">
                        <div className="flex justify-between items-start">
                          <h3 className="font-bold text-gray-900">{t.name}</h3>
                          <span className="px-2 py-0.5 text-xs font-medium text-gray-600 bg-gray-100 rounded">{t.myRole}</span>
                        </div>
                        <p className="text-sm text-gray-500 mt-1">{t.sport || 'Вид спорта не указан'} • игроков: {t.membersCount}</p>
                        {t.description && <p className="text-sm text-gray-400 mt-2 line-clamp-2">{t.description}</p>}
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-gray-500">У вас пока нет команд. Создайте первую.</p>
                )}

                <form onSubmit={handleCreateTeam} className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm space-y-4">
                  <h2 className="text-lg font-semibold text-gray-900">Новая команда</h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <input value={createForm.name} onChange={(e) => setCreateForm(f => ({ ...f, name: e.target.value }))} required placeholder="Название" className={inputClass} />
                    <select value={createForm.sportId} onChange={(e) => setCreateForm(f => ({ ...f, sportId: e.target.value }))} required className={`${inputClass} bg-white`}>
                      <option value="" disabled>Вид спорта...</option>
                      {sports.map(s => <option key={s.id_Вида_Спорта} value={s.id_Вида_Спорта}>{s.Название_вида}</option>)}
                    </select>
                  </div>
                  <textarea value={createForm.description} onChange={(e) => setCreateForm(f => ({ ...f, description: e.target.value }))} rows={2} placeholder="Описание (необязательно)" className={`${inputClass} resize-none`} />
                  <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50">Создать команду</button>
                </form>
              </div>
            )
          )}

          {/* --- ПРИГЛАШЕНИЯ --- */}
          {activeTab === 'invitations' && (
            <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm">
              <InvitationsList onChanged={loadTeams} emptyText="Нет запросов на вступление и отправленных приглашений." />
            </div>
          )}

          {/* --- ЗАЯВКИ КОМАНД НА СОРЕВНОВАНИЯ --- */}
          {activeTab === 'tournaments' && (
            <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm">
              <p className="text-sm text-gray-500 mb-4">
                Заявку команды подайте на странице <Link to="/events" className="text-blue-600 hover:underline">«Мероприятия»</Link>: откройте командное соревнование и выберите команду.
              </p>
              <MyApplications applications={{ participant: [], teams: applications.teams }} onWithdraw={handleWithdraw} />
            </div>
          )}

          {/* --- НАСТРОЙКИ --- */}
          {activeTab === 'settings' && (
            <div className="space-y-6">
              <form onSubmit={handleSaveCoach} className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm max-w-lg space-y-4">
                <h2 className="text-lg font-semibold text-gray-900">Профиль тренера</h2>
                <div>
                  <label className="block mb-1 text-sm font-medium text-gray-700">Спортивная организация</label>
                  <input value={coachForm.organization} onChange={(e) => setCoachForm(f => ({ ...f, organization: e.target.value }))} placeholder="Например, СШОР №1" className={inputClass} />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block mb-1 text-sm font-medium text-gray-700">Стаж, лет</label>
                    <input type="number" min="0" max="80" value={coachForm.experience} onChange={(e) => setCoachForm(f => ({ ...f, experience: e.target.value }))} className={inputClass} />
                  </div>
                  <div>
                    <label className="block mb-1 text-sm font-medium text-gray-700">Вид спорта</label>
                    <select value={coachForm.sportId} onChange={(e) => setCoachForm(f => ({ ...f, sportId: e.target.value }))} className={`${inputClass} bg-white`}>
                      <option value="">Не указан</option>
                      {sports.map(s => <option key={s.id_Вида_Спорта} value={s.id_Вида_Спорта}>{s.Название_вида}</option>)}
                    </select>
                  </div>
                </div>
                <button type="submit" className="px-5 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700">Сохранить</button>
              </form>

              <AccountSettings role="coach" onSave={(data) => setCoachName(data)} />
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
