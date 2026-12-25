import { useCallback, useEffect, useState } from 'react';
import { getJudges, getTrainers, createStaff, updateJudge, deleteJudge, updateTrainer, deleteTrainer } from '../api';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import PasswordField from './PasswordField';
import { validatePassword } from '../utils/passwordUtils';
import { JUDGE_CATEGORIES } from '../utils/constants';

const emptyForm = { firstName: '', lastName: '', email: '', password: '', sportId: '', experience: '', organization: '', category: '' };

// Судьи или тренеры (role = 'Судья' | 'Тренер'): список, добавление, изменение, снятие роли
export default function AdminStaff({ role, sports, onChanged }) {
  const isJudge = role === 'Судья';
  const { showToast } = useToast();
  const confirm = useConfirm();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState(null); // { mode: 'create' | 'edit', id, name, form }
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setItems(await (isJudge ? getJudges() : getTrainers()));
    } catch (err) {
      showToast('Ошибка загрузки: ' + err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [isJudge]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  const openCreate = () => setModal({ mode: 'create', form: emptyForm });
  const openEdit = (item) => setModal({
    mode: 'edit',
    id: item.id,
    name: item.name,
    form: {
      ...emptyForm,
      sportId: item.sportId ?? '',
      experience: item.experienceYears ?? '',
      organization: item.organization || '',
      category: item.categoryValue || ''
    }
  });

  const setField = (e) => {
    const { name, value } = e.target;
    setModal(m => ({ ...m, form: { ...m.form, [name]: value } }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const f = modal.form;
    const common = {
      sportId: f.sportId || null,
      experience: f.experience,
      organization: f.organization,
      ...(isJudge ? { category: f.category || null } : {})
    };
    if (modal.mode === 'create') {
      const passwordError = validatePassword(f.password, { email: f.email });
      if (passwordError) return showToast(passwordError, 'error');
    }

    setBusy(true);
    try {
      const result = modal.mode === 'create'
        ? await createStaff({ role, firstName: f.firstName, lastName: f.lastName, email: f.email, password: f.password, ...common })
        : await (isJudge ? updateJudge(modal.id, common) : updateTrainer(modal.id, common));
      showToast(result.message, 'success');
      setModal(null);
      await load();
      if (onChanged) onChanged();
    } catch (err) {
      showToast('Ошибка: ' + err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (item) => {
    const assignments = isJudge ? item.competitions + item.matches : 0;
    if (assignments) {
      return showToast(`${item.name} назначен на соревнования и матчи. Переназначьте их или заблокируйте учетную запись во вкладке «Пользователи».`, 'error');
    }
    const ok = await confirm({
      title: `Снять роль ${isJudge ? 'судьи' : 'тренера'}: ${item.name}?`,
      message: `${!isJudge && item.teamsCount ? `Команды тренера (${item.teamsCount}) останутся без тренера. ` : ''}Если у пользователя нет других ролей, учетная запись будет удалена.`,
      confirmText: 'Удалить',
      danger: true
    });
    if (!ok) return;
    try {
      const result = await (isJudge ? deleteJudge(item.id) : deleteTrainer(item.id));
      showToast(result.message, 'success');
      await load();
      if (onChanged) onChanged();
    } catch (err) {
      showToast('Ошибка: ' + err.message, 'error');
    }
  };

  const filtered = items.filter(i => `${i.name} ${i.email}`.toLowerCase().includes(search.trim().toLowerCase()));
  const inputClass = 'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';

  if (loading) return <p className="text-gray-500">Загрузка...</p>;

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm">
      <div className="flex flex-wrap justify-between items-center gap-3 mb-6">
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Поиск по имени или email..." className={`${inputClass} max-w-md`} />
        <button onClick={openCreate} className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700">
          {isJudge ? 'Добавить судью' : 'Добавить тренера'}
        </button>
      </div>

      {filtered.length === 0 ? (
        <p className="text-sm text-gray-500">{items.length ? 'Ничего не найдено.' : isJudge ? 'Судей пока нет.' : 'Тренеров пока нет.'}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b text-sm text-gray-500">
                <th className="pb-3 font-medium">{isJudge ? 'Судья' : 'Тренер'}</th>
                <th className="pb-3 font-medium">Вид спорта</th>
                {isJudge && <th className="pb-3 font-medium">Категория</th>}
                <th className="pb-3 font-medium">Стаж</th>
                <th className="pb-3 font-medium text-center">{isJudge ? 'Назначений' : 'Команд'}</th>
                <th className="pb-3 font-medium text-right">Действия</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(item => (
                <tr key={item.id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50">
                  <td className="py-3">
                    <div className="font-medium text-gray-900">
                      {item.name}
                      {item.active === false && <span className="ml-2 px-1.5 py-0.5 text-[10px] font-medium text-red-600 bg-red-50 rounded">Заблокирован</span>}
                    </div>
                    <div className="text-xs text-gray-500">{item.email}{item.organization ? ` • ${item.organization}` : ''}</div>
                  </td>
                  <td className="py-3 text-sm text-gray-600">{item.sport || <span className="text-gray-400">—</span>}</td>
                  {isJudge && <td className="py-3 text-sm text-gray-600">{item.categoryValue || <span className="text-gray-400">—</span>}</td>}
                  <td className="py-3 text-sm text-gray-600">{item.experienceYears != null ? `${item.experienceYears} лет` : '—'}</td>
                  <td className="py-3 text-sm text-gray-600 text-center">{isJudge ? item.competitions + item.matches : item.teamsCount}</td>
                  <td className="py-3 text-right whitespace-nowrap">
                    <button onClick={() => openEdit(item)} className="px-3 py-1 text-xs font-medium text-blue-600 bg-blue-50 rounded mr-2 hover:bg-blue-100">Изменить</button>
                    <button onClick={() => handleDelete(item)} className="px-3 py-1 text-xs font-medium text-red-600 bg-red-50 rounded hover:bg-red-100">Удалить</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4 backdrop-blur-sm" onClick={() => setModal(null)}>
          <form onSubmit={handleSubmit} onClick={(e) => e.stopPropagation()} className="bg-white rounded-2xl p-6 w-full max-w-lg shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
            <h2 className="text-lg font-semibold text-gray-900">
              {modal.mode === 'create' ? (isJudge ? 'Новый судья' : 'Новый тренер') : modal.name}
            </h2>

            {modal.mode === 'create' && (
              <>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block mb-1 text-sm font-medium text-gray-700">Имя</label>
                    <input name="firstName" value={modal.form.firstName} onChange={setField} required className={inputClass} />
                  </div>
                  <div>
                    <label className="block mb-1 text-sm font-medium text-gray-700">Фамилия</label>
                    <input name="lastName" value={modal.form.lastName} onChange={setField} required className={inputClass} />
                  </div>
                </div>
                <div>
                  <label className="block mb-1 text-sm font-medium text-gray-700">Email (логин для входа)</label>
                  <input name="email" type="email" value={modal.form.email} onChange={setField} required className={inputClass} />
                </div>
                <PasswordField label="Начальный пароль" name="password" value={modal.form.password} onChange={setField} showRules />
                <p className="-mt-2 text-xs text-gray-400">Передайте пароль лично: сменить его можно в кабинете («Настройки»).</p>
              </>
            )}

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block mb-1 text-sm font-medium text-gray-700">Вид спорта</label>
                <select name="sportId" value={modal.form.sportId} onChange={setField} className={`${inputClass} bg-white`}>
                  <option value="">Не указан</option>
                  {sports.map(s => <option key={s.id_Вида_Спорта} value={s.id_Вида_Спорта}>{s.Название_вида}</option>)}
                </select>
              </div>
              <div>
                <label className="block mb-1 text-sm font-medium text-gray-700">Стаж, лет</label>
                <input name="experience" type="number" min="0" max="80" value={modal.form.experience} onChange={setField} className={inputClass} />
              </div>
            </div>

            {isJudge && (
              <div>
                <label className="block mb-1 text-sm font-medium text-gray-700">Судейская категория</label>
                <select name="category" value={modal.form.category} onChange={setField} className={`${inputClass} bg-white`}>
                  <option value="">Не указана</option>
                  {/* Значение не из списка (старые данные) тоже показываем */}
                  {[...new Set([...(modal.form.category ? [modal.form.category] : []), ...JUDGE_CATEGORIES])].map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
            )}

            <div>
              <label className="block mb-1 text-sm font-medium text-gray-700">{isJudge ? 'Организация' : 'Спортивная организация'}</label>
              <input name="organization" value={modal.form.organization} onChange={setField} placeholder={isJudge ? 'Например, Федерация бокса' : 'Например, СШОР №1'} className={inputClass} />
            </div>

            <div className="pt-2 flex justify-end gap-3">
              <button type="button" onClick={() => setModal(null)} className="px-4 py-2 text-sm font-medium text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200">Отмена</button>
              <button type="submit" disabled={busy} className="px-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50">
                {busy ? 'Сохранение...' : modal.mode === 'create' ? 'Добавить' : 'Сохранить'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
