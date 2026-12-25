import { useCallback, useEffect, useState } from 'react';
import { getAdminSports, getTemplates, createSport, updateSport, deleteSport } from '../api';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';

const SYSTEM_HINT = {
  'Олимпийская': 'на выбывание, сетка',
  'Круговая': 'каждый с каждым',
  'Зачет': 'места по времени или очкам',
};

const USAGE_LABELS = { competitions: 'соревнований', teams: 'команд', judges: 'судей', trainers: 'тренеров', participants: 'участников' };

const emptyForm = { name: '', templateId: '', description: '' };

// Справочник видов спорта: добавление, изменение, удаление неиспользуемых
export default function AdminSports({ onChanged }) {
  const { showToast } = useToast();
  const confirm = useConfirm();
  const [sports, setSports] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState(null); // редактируемый вид спорта
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const [sportsData, templatesData] = await Promise.all([getAdminSports(), getTemplates()]);
      setSports(sportsData);
      setTemplates(templatesData);
    } catch (err) {
      showToast('Ошибка загрузки: ' + err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  const total = (usage) => Object.values(usage).reduce((sum, n) => sum + n, 0);
  const usageText = (usage) => Object.entries(usage).filter(([, n]) => n).map(([k, n]) => `${USAGE_LABELS[k]}: ${n}`).join(', ');
  const templateLabel = (t) => `${t.name} — ${SYSTEM_HINT[t.system] || t.system}`;

  const startEdit = (sport) => {
    setEditing(sport);
    setForm({ name: sport.name, templateId: String(sport.templateId || ''), description: sport.description });
  };

  const cancelEdit = () => {
    setEditing(null);
    setForm(emptyForm);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const data = { ...form, templateId: Number(form.templateId) };
      const result = editing ? await updateSport(editing.id, data) : await createSport(data);
      showToast(result.message, 'success');
      cancelEdit();
      await load();
      if (onChanged) onChanged(); // обновить списки видов спорта в формах админки
    } catch (err) {
      showToast('Ошибка: ' + err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (sport) => {
    const ok = await confirm({ title: `Удалить вид спорта «${sport.name}»?`, confirmText: 'Удалить', danger: true });
    if (!ok) return;
    try {
      const result = await deleteSport(sport.id);
      showToast(result.message, 'success');
      await load();
      if (onChanged) onChanged();
    } catch (err) {
      showToast('Ошибка: ' + err.message, 'error');
    }
  };

  const inputClass = 'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';
  const templateLocked = Boolean(editing?.usage.competitions);

  if (loading) return <p className="text-gray-500">Загрузка...</p>;

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} className={`bg-white border rounded-xl p-6 shadow-sm space-y-4 ${editing ? 'border-blue-300' : 'border-gray-200'}`}>
        <h2 className="text-lg font-semibold text-gray-900">{editing ? `Изменение: ${editing.name}` : 'Новый вид спорта'}</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <input value={form.name} onChange={(e) => setForm(f => ({ ...f, name: e.target.value }))} required placeholder="Название, например «Волейбол»" className={inputClass} />
          <select
            value={form.templateId}
            onChange={(e) => setForm(f => ({ ...f, templateId: e.target.value }))}
            required
            disabled={templateLocked}
            title={templateLocked ? 'По виду спорта уже есть соревнования' : ''}
            className={`${inputClass} bg-white disabled:bg-gray-50`}
          >
            <option value="" disabled>Система проведения...</option>
            {templates.map(t => <option key={t.id} value={t.id}>{templateLabel(t)}</option>)}
          </select>
        </div>
        {templateLocked && <p className="-mt-2 text-xs text-gray-400">Систему проведения нельзя изменить: по этому виду спорта уже есть соревнования.</p>}
        <textarea value={form.description} onChange={(e) => setForm(f => ({ ...f, description: e.target.value }))} rows={2} placeholder="Описание (необязательно)" className={`${inputClass} resize-none`} />
        <div className="flex gap-3">
          <button type="submit" disabled={busy} className="px-5 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50">
            {editing ? 'Сохранить' : 'Добавить'}
          </button>
          {editing && <button type="button" onClick={cancelEdit} className="px-5 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200">Отмена</button>}
        </div>
      </form>

      <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b text-sm text-gray-500">
              <th className="pb-3 font-medium">Вид спорта</th>
              <th className="pb-3 font-medium">Система проведения</th>
              <th className="pb-3 font-medium">Используется</th>
              <th className="pb-3 font-medium text-right">Действия</th>
            </tr>
          </thead>
          <tbody>
            {sports.map(s => (
              <tr key={s.id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50">
                <td className="py-3">
                  <div className="font-medium text-gray-900">{s.name}</div>
                  {s.description && <div className="text-xs text-gray-500 line-clamp-1">{s.description}</div>}
                </td>
                <td className="py-3 text-sm text-gray-600">
                  {s.templateName || '—'}
                  {s.system && <div className="text-xs text-gray-400">{SYSTEM_HINT[s.system]}</div>}
                </td>
                <td className="py-3 text-sm text-gray-600">{usageText(s.usage) || <span className="text-gray-400">не используется</span>}</td>
                <td className="py-3 text-right whitespace-nowrap">
                  <button onClick={() => startEdit(s)} className="px-3 py-1 text-xs font-medium text-blue-600 bg-blue-50 rounded mr-2 hover:bg-blue-100">Изменить</button>
                  <button
                    onClick={() => handleDelete(s)}
                    disabled={total(s.usage) > 0}
                    title={total(s.usage) > 0 ? 'Вид спорта используется' : ''}
                    className="px-3 py-1 text-xs font-medium text-red-600 bg-red-50 rounded hover:bg-red-100 disabled:opacity-40 disabled:cursor-not-allowed"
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
  );
}
