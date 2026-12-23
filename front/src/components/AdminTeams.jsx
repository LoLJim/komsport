import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getAdminTeams, getTrainers, createTeam, assignTeamTrainer, deleteTeam } from '../api';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import AiGenerateButton from './AiGenerateButton';


const emptyForm = { name: '', sportId: '', trainerId: '', description: '' };

// Управление командами для администратора: создание, назначение тренера, удаление
export default function AdminTeams({ sports }) {
  const { showToast } = useToast();
  const confirm = useConfirm();
  const [teams, setTeams] = useState([]);
  const [trainers, setTrainers] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const [teamsData, trainersData] = await Promise.all([getAdminTeams(), getTrainers()]);
      setTeams(teamsData);
      setTrainers(trainersData);
    } catch (err) {
      showToast('Ошибка загрузки команд: ' + err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  const run = async (action, after) => {
    setBusy(true);
    try {
      const result = await action();
      showToast(result?.message || 'Готово', 'success');
      if (after) after();
      await load();
    } catch (err) {
      showToast('Ошибка: ' + err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCreate = (e) => {
    e.preventDefault();
    run(() => createTeam({ ...form, trainerId: form.trainerId ? Number(form.trainerId) : null }), () => setForm(emptyForm));
  };

  const handleTrainerChange = async (team, value) => {
    const trainer = trainers.find(t => String(t.id) === value);
    const ok = await confirm(value
      ? { title: 'Назначить тренера?', message: `Команда «${team.name}» перейдет под управление тренера ${trainer?.name}.`, confirmText: 'Назначить' }
      : { title: 'Снять тренера?', message: `Команда «${team.name}» останется без тренера. Управлять ей смогут капитан и администратор.`, confirmText: 'Снять', danger: true });
    if (ok) run(() => assignTeamTrainer(team.id, value ? Number(value) : null));
  };

  const handleDelete = async (team) => {
    const ok = await confirm({
      title: `Удалить команду «${team.name}»?`,
      message: 'Состав и приглашения будут удалены. Действие необратимо.',
      confirmText: 'Удалить',
      danger: true
    });
    if (ok) run(() => deleteTeam(team.id));
  };

  const trainerLabel = (t) => `${t.name}${t.sport ? ` (${t.sport})` : ''}`;
  const filtered = teams.filter(t => t.name.toLowerCase().includes(search.trim().toLowerCase()));
  const inputClass = 'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';

  if (loading) return <p className="text-gray-500">Загрузка команд...</p>;

  return (
    <div className="space-y-6">
      {/* --- СОЗДАНИЕ --- */}
      <form onSubmit={handleCreate} className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm space-y-4">
        <h2 className="text-lg font-semibold text-gray-900">Новая команда</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <input value={form.name} onChange={(e) => setForm(f => ({ ...f, name: e.target.value }))} required placeholder="Название" className={inputClass} />
          <select value={form.sportId} onChange={(e) => setForm(f => ({ ...f, sportId: e.target.value }))} required className={`${inputClass} bg-white`}>
            <option value="" disabled>Вид спорта...</option>
            {sports.map(s => <option key={s.id_Вида_Спорта} value={s.id_Вида_Спорта}>{s.Название_вида}</option>)}
          </select>
          <select value={form.trainerId} onChange={(e) => setForm(f => ({ ...f, trainerId: e.target.value }))} className={`${inputClass} bg-white`}>
            <option value="">Без тренера</option>
            {trainers.map(t => <option key={t.id} value={t.id}>{trainerLabel(t)}</option>)}
          </select>
        </div>
        
        <div>
          <div className="flex justify-end mb-1">
            <AiGenerateButton
              currentText={() => form.description}
              onResult={(text) => setForm(f => ({ ...f, description: text }))}
              getData={() => ({ type: 'team', title: form.name, sportId: form.sportId, trainerId: form.trainerId })}
            />
          </div>
          <textarea value={form.description} onChange={(e) => setForm(f => ({ ...f, description: e.target.value }))} rows={2} placeholder="Описание (необязательно)" className={`${inputClass} resize-none`} />
        </div>
        <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50">Создать команду</button>
      </form>

      {/* --- СПИСОК --- */}
      <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Поиск по названию..." className={`${inputClass} max-w-md mb-6`} />
        {filtered.length === 0 ? (
          <p className="text-sm text-gray-500">Команд не найдено.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b text-sm text-gray-500">
                  <th className="pb-3 font-medium">Команда</th>
                  <th className="pb-3 font-medium">Вид спорта</th>
                  <th className="pb-3 font-medium">Тренер</th>
                  <th className="pb-3 font-medium text-center">Игроков</th>
                  <th className="pb-3 font-medium text-right">Действия</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(t => (
                  <tr key={t.id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50">
                    <td className="py-3"><Link to={`/team/${t.id}`} className="font-medium text-blue-600 hover:underline">{t.name}</Link></td>
                    <td className="py-3 text-sm text-gray-600">{t.sport || '—'}</td>
                    <td className="py-3">
                      <select
                        value={t.trainerId ?? ''}
                        disabled={busy}
                        onChange={(e) => handleTrainerChange(t, e.target.value)}
                        className={`px-2 py-1.5 border rounded-lg text-sm bg-white ${!t.trainerId ? 'border-yellow-400' : ''}`}
                      >
                        <option value="">Без тренера</option>
                        {trainers.map(tr => <option key={tr.id} value={tr.id}>{trainerLabel(tr)}</option>)}
                      </select>
                    </td>
                    <td className="py-3 text-center text-sm text-gray-600">{t.membersCount}</td>
                    <td className="py-3 text-right">
                      <button disabled={busy} onClick={() => handleDelete(t)} className="px-3 py-1 text-xs font-medium text-red-600 bg-red-50 rounded hover:bg-red-100 disabled:opacity-50">Удалить</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {trainers.length === 0 && (
          <p className="mt-4 text-xs text-gray-400">Активных тренеров нет. Тренер регистрируется сам, выбрав роль «Тренер».</p>
        )}
      </div>
    </div>
  );
}
