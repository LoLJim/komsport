import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getTeamDetails, updateTeam, updateTeamMember, removeTeamMember, inviteToTeam } from '../api';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';

const ROLE_OPTIONS = ['Игрок', 'Вратарь', 'Защитник', 'Полузащитник', 'Нападающий', 'Запасной'];

// Управление командой для тренера и капитана: данные, состав, приглашения
export default function TeamManager({ teamId, onChanged }) {
  const { showToast } = useToast();
  const confirm = useConfirm();
  const [team, setTeam] = useState(null);
  const [form, setForm] = useState({ name: '', description: '', captainId: '' });
  const [inviteEmail, setInviteEmail] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await getTeamDetails(teamId);
      setTeam(data);
      setForm({ name: data.name, description: data.description || '', captainId: data.captainId ?? '' });
    } catch (err) {
      showToast('Ошибка загрузки команды: ' + err.message, 'error');
    }
  }, [teamId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  const run = async (action, after) => {
    setBusy(true);
    try {
      const result = await action();
      showToast(result?.message || 'Готово', 'success');
      if (after) after();
      await load();
      if (onChanged) onChanged();
    } catch (err) {
      showToast('Ошибка: ' + err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!team) return <p className="text-sm text-gray-400">Загрузка команды...</p>;
  if (!team.viewer?.canManage) return <p className="text-sm text-gray-500">Нет прав на управление этой командой.</p>;

  const handleSave = (e) => {
    e.preventDefault();
    run(() => updateTeam(teamId, {
      name: form.name,
      description: form.description,
      // Капитана меняет только тренер
      ...(team.viewer.isTrainer ? { captainId: form.captainId ? Number(form.captainId) : null } : {})
    }));
  };

  const handleInvite = (e) => {
    e.preventDefault();
    run(() => inviteToTeam(teamId, inviteEmail), () => setInviteEmail(''));
  };

  const handleRemove = async (player) => {
    const ok = await confirm({
      title: `Исключить ${player.name}?`,
      message: player.isCaptain
        ? 'Игрок перестанет быть капитаном. История выступлений сохранится.'
        : 'История выступлений игрока сохранится.',
      confirmText: 'Исключить',
      danger: true
    });
    if (ok) run(() => removeTeamMember(teamId, player.id));
  };


  const inputClass = 'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';

  return (
    <div className="space-y-6">
      {/* --- ДАННЫЕ КОМАНДЫ --- */}
      <form onSubmit={handleSave} className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm space-y-4">
        <div className="flex justify-between items-center">
          <h2 className="text-lg font-semibold text-gray-900">Данные команды</h2>
          <Link to={`/team/${teamId}`} className="text-sm font-medium text-blue-600 hover:underline">Страница команды →</Link>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block mb-1 text-sm font-medium text-gray-700">Название</label>
            <input value={form.name} onChange={(e) => setForm(f => ({ ...f, name: e.target.value }))} required className={inputClass} />
          </div>
          <div>
            <label className="block mb-1 text-sm font-medium text-gray-700">Капитан</label>
            <select
              value={form.captainId}
              onChange={(e) => setForm(f => ({ ...f, captainId: e.target.value }))}
              disabled={!team.viewer.isTrainer}
              className={`${inputClass} bg-white disabled:bg-gray-50`}
              title={team.viewer.isTrainer ? '' : 'Капитана назначает тренер'}
            >
              <option value="">Не назначен</option>
              {team.players.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
        </div>
        <div>
          <label className="block mb-1 text-sm font-medium text-gray-700">Описание</label>
          <textarea value={form.description} onChange={(e) => setForm(f => ({ ...f, description: e.target.value }))} rows={2} className={`${inputClass} resize-none`} />
        </div>
        <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50">Сохранить</button>
      </form>

      {/* --- СОСТАВ --- */}
      <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Состав <span className="text-sm font-normal text-gray-500">({team.players.length})</span></h2>
        {team.players.length === 0 ? (
          <p className="text-sm text-gray-500 mb-4">В команде пока нет игроков. Пригласите их по email.</p>
        ) : (
          <div className="overflow-x-auto mb-6">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b text-sm text-gray-500">
                  <th className="pb-2 font-medium">Игрок</th>
                  <th className="pb-2 font-medium">Позиция</th>
                  <th className="pb-2 font-medium text-right">Действия</th>
                </tr>
              </thead>
              <tbody>
                {team.players.map(p => (
                  <tr key={p.id} className="border-b border-gray-100 last:border-0">
                    <td className="py-2">
                      <Link to={`/player/${p.id}`} className="text-sm font-medium text-blue-600 hover:underline">{p.name}</Link>
                      {p.isCaptain && <span className="ml-2 px-1.5 py-0.5 text-[10px] font-bold text-yellow-700 bg-yellow-100 rounded">К</span>}
                    </td>
                    <td className="py-2">
                      <select
                        value={p.role}
                        disabled={busy}
                        onChange={(e) => run(() => updateTeamMember(teamId, p.id, e.target.value))}
                        className="px-2 py-1 border rounded-lg text-sm bg-white"
                      >
                        {[...new Set([p.role, ...ROLE_OPTIONS])].map(r => <option key={r} value={r}>{r}</option>)}
                      </select>
                    </td>
                    <td className="py-2 text-right">
                      <button disabled={busy} onClick={() => handleRemove(p)} className="px-3 py-1 text-xs font-medium text-red-600 bg-red-50 rounded hover:bg-red-100 disabled:opacity-50">Исключить</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* --- ПРИГЛАШЕНИЕ --- */}
        <form onSubmit={handleInvite} className="flex flex-wrap gap-2 pt-4 border-t border-gray-100">
          <input
            type="email"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            required
            placeholder="Email участника"
            className={`${inputClass} flex-1 min-w-[200px]`}
          />
          <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-medium text-white bg-green-600 rounded-lg hover:bg-green-700 disabled:opacity-50">Пригласить</button>
        </form>
        <p className="mt-2 text-xs text-gray-400">Игрок увидит приглашение в своем профиле и сам решит, вступать ли в команду.</p>
      </div>
    </div>
  );
}
