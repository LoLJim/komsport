import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  getTournamentApplications, updateParticipantApplication, updateTeamApplication,
  createCategory, deleteCategory, reassignCategories
} from '../api';
import { useToast } from '../context/ToastContext';
import { formatDate, getApplicationStatusColor, describeCategory } from '../utils/eventUtils';
import CompetitionControl from './CompetitionControl';
import { useConfirm } from '../context/ConfirmContext';
import MatchSchedule from './MatchSchedule';

const emptyCategory = { name: '', gender: '', ageFrom: '', ageTo: '', weightFrom: '', weightTo: '', disability: '' };
const DISABILITY_OPTIONS = ['I группа', 'II группа', 'III группа'];
const FILTERS = ['Все', 'Подана', 'Одобрена', 'Отклонена'];

// Экран администратора: категории зачета и заявки одного соревнования
export default function TournamentApplications({ tournamentId, onBack, onChanged }) {
  const { showToast } = useToast();
  const confirm = useConfirm();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('Все');
  const [categoryForm, setCategoryForm] = useState(emptyCategory);
  const [version, setVersion] = useState(0); // меняется после каждого действия — обновляет блок зачета

  // showToast намеренно не в зависимостях: иначе при каждом уведомлении данные загружались бы заново
  const load = useCallback(async () => {
    try {
      setData(await getTournamentApplications(tournamentId));
    } catch (err) {
      showToast('Ошибка загрузки заявок: ' + err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [tournamentId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load]);

  // Выполняет действие, показывает уведомление и перезагружает данные
  const run = async (action, successText) => {
    try {
      const result = await action();
      showToast(successText || result?.message || 'Готово', 'success');
      await load();
      setVersion(v => v + 1);
      if (onChanged) onChanged();
    } catch (err) {
      showToast('Ошибка: ' + err.message, 'error');
    }
  };

  const handleAddCategory = (e) => {
    e.preventDefault();
    run(async () => {
      await createCategory(tournamentId, categoryForm);
      setCategoryForm(emptyCategory);
    }, 'Категория добавлена');
  };


  const handleDeleteCategory = async (category) => {
    const ok = await confirm({
      title: `Удалить категорию «${category.Название}»?`,
      message: 'Заявки останутся, но без категории. Их можно будет распределить заново.',
      confirmText: 'Удалить',
      danger: true
    });
    if (ok) run(() => deleteCategory(category.id_Категории), 'Категория удалена');
  };


  const setCategoryField = (e) => setCategoryForm(prev => ({ ...prev, [e.target.name]: e.target.value }));

  if (loading) return <div className="text-center py-20 text-gray-500">Загрузка заявок...</div>;
  if (!data) return (
    <div className="text-center py-20">
      <p className="text-red-500 mb-4">Не удалось загрузить заявки</p>
      <button onClick={onBack} className="text-blue-600 hover:underline">← Назад</button>
    </div>
  );

  const isTeam = data.tournament.format === 'Командный';
  const applications = isTeam ? data.teams : data.participants;
  const filtered = filter === 'Все' ? applications : applications.filter(a => a.status === filter);
  const countByStatus = (s) => applications.filter(a => a.status === s).length;
  const withoutCategory = data.participants.filter(a => !a.categoryId && a.status !== 'Отклонена').length;

  const statusButtons = (application, update) => (
    <div className="flex justify-end gap-2">
      {application.status !== 'Одобрена' && (
        <button onClick={() => run(() => update('Одобрена'), 'Заявка одобрена')} className="px-3 py-1 text-xs font-medium text-green-700 bg-green-50 rounded hover:bg-green-100">Одобрить</button>
      )}
      {application.status !== 'Отклонена' && (
        <button onClick={() => run(() => update('Отклонена'), 'Заявка отклонена')} className="px-3 py-1 text-xs font-medium text-red-600 bg-red-50 rounded hover:bg-red-100">Отклонить</button>
      )}
    </div>
  );

  const inputClass = 'w-full px-3 py-2 border rounded-lg text-sm';

  return (
    <div>
      <button onClick={onBack} className="text-sm text-blue-600 hover:underline mb-4 inline-flex items-center gap-1">← К списку турниров</button>
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <h1 className="text-2xl font-bold text-gray-900">{data.tournament.title}</h1>
        <span className="px-2.5 py-1 rounded-md text-xs font-medium bg-gray-100 text-gray-600">{data.tournament.format}</span>
        <span className="px-2.5 py-1 rounded-md text-xs font-medium bg-blue-50 text-blue-600">{data.tournament.status}</span>
      </div>
      
      <CompetitionControl
        tournamentId={tournamentId}
        refreshKey={version}
        onChanged={() => { setVersion(v => v + 1); if (onChanged) onChanged(); }}
      />
      <MatchSchedule tournamentId={tournamentId} refreshKey={version} />


      {/* --- КАТЕГОРИИ (только для индивидуальных соревнований) --- */}
      {!isTeam && (
        <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm mb-6">
          <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
            <div>
              <h2 className="text-lg font-semibold text-gray-900">Категории зачета</h2>
              <p className="text-sm text-gray-500">Категория участника определяется автоматически при подаче заявки</p>
            </div>
            {withoutCategory > 0 && data.categories.length > 0 && (
              <button onClick={() => run(() => reassignCategories(tournamentId))} className="px-4 py-2 text-sm font-medium text-blue-600 bg-blue-50 rounded-lg hover:bg-blue-100">
                Распределить без категории ({withoutCategory})
              </button>
            )}
          </div>

          {data.categories.length === 0 ? (
            <p className="text-sm text-gray-500 mb-4">Категорий нет — все участники соревнуются в общем зачете.</p>
          ) : (
            <div className="flex flex-wrap gap-2 mb-4">
              {data.categories.map(c => (
                <div key={c.id_Категории} className="flex items-center gap-2 px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg">
                  <div>
                    <p className="text-sm font-medium text-gray-900">{c.Название}</p>
                    <p className="text-xs text-gray-500">{describeCategory(c)}</p>
                  </div>
                  <button onClick={() => handleDeleteCategory(c)} className="text-gray-400 hover:text-red-600" title="Удалить">✕</button>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={handleAddCategory} className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-4 border-t border-gray-100">
            <input name="name" value={categoryForm.name} onChange={setCategoryField} required placeholder="Название, например «Юноши 14–16»" className={`${inputClass} col-span-2`} />
            <select name="gender" value={categoryForm.gender} onChange={setCategoryField} className={`${inputClass} bg-white`}>
              <option value="">Любой пол</option>
              <option value="Мужской">Мужской</option>
              <option value="Женский">Женский</option>
            </select>
            <select name="disability" value={categoryForm.disability} onChange={setCategoryField} className={`${inputClass} bg-white`}>
              <option value="">Без требований к инвалидности</option>
              <option value="Любая">Инвалидность (любая группа)</option>
              {DISABILITY_OPTIONS.map(d => <option key={d} value={d}>Инвалидность: {d}</option>)}
            </select>
            <input name="ageFrom" type="number" min="0" value={categoryForm.ageFrom} onChange={setCategoryField} placeholder="Возраст от" className={inputClass} />
            <input name="ageTo" type="number" min="0" value={categoryForm.ageTo} onChange={setCategoryField} placeholder="Возраст до" className={inputClass} />
            <input name="weightFrom" type="number" min="0" value={categoryForm.weightFrom} onChange={setCategoryField} placeholder="Вес от, кг" className={inputClass} />
            <input name="weightTo" type="number" min="0" value={categoryForm.weightTo} onChange={setCategoryField} placeholder="Вес до, кг" className={inputClass} />
            <button type="submit" className="col-span-2 md:col-span-4 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700">Добавить категорию</button>
          </form>
        </div>
      )}

      {/* --- ЗАЯВКИ --- */}
      <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm">
        <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
          <h2 className="text-lg font-semibold text-gray-900">
            {isTeam ? 'Заявки команд' : 'Заявки участников'}
            <span className="ml-2 text-sm font-normal text-gray-500">
              {applications.length - countByStatus('Отклонена')} / {data.tournament.maxParticipants || '∞'}
            </span>
          </h2>
          <div className="flex gap-1">
            {FILTERS.map(f => (
              <button key={f} onClick={() => setFilter(f)} className={`px-3 py-1.5 text-xs font-medium rounded-lg ${filter === f ? 'bg-blue-50 text-blue-700' : 'text-gray-600 hover:bg-gray-50'}`}>
                {f} {f !== 'Все' && `(${countByStatus(f)})`}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <p className="text-center py-8 text-sm text-gray-500">Заявок нет</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b text-sm text-gray-500">
                  <th className="pb-3 font-medium">{isTeam ? 'Команда' : 'Участник'}</th>
                  <th className="pb-3 font-medium">{isTeam ? 'Тренер / состав' : 'Данные'}</th>
                  {!isTeam && <th className="pb-3 font-medium">Категория</th>}
                  <th className="pb-3 font-medium">Статус</th>
                  <th className="pb-3 font-medium text-right">Действия</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(a => (
                  <tr key={a.id} className="border-b border-gray-100 last:border-0 hover:bg-gray-50">
                    <td className="py-3">
                      {isTeam ? (
                        <Link to={`/team/${a.id}`} className="font-medium text-blue-600 hover:underline">{a.name}</Link>
                      ) : (
                        <>
                          <Link to={`/player/${a.id}`} className="font-medium text-blue-600 hover:underline">{a.name}</Link>
                          <div className="text-xs text-gray-500">{a.email}</div>
                        </>
                      )}
                      <div className="text-xs text-gray-400">Подана {formatDate(String(a.appliedAt).slice(0, 10))}</div>
                    </td>
                    <td className="py-3 text-sm text-gray-600">
                      {isTeam ? (
                        <>{a.coach || 'Тренер не указан'} • {a.membersCount} игроков</>
                      ) : (
                        <>
                          {[a.gender, a.age != null ? `${a.age} лет` : null, a.weight ? `${a.weight} кг` : null, a.rank]
                            .filter(Boolean).join(', ') || 'Профиль не заполнен'}
                          {a.disability && <div className="text-xs text-blue-600">Инвалидность: {a.disability}</div>}
                        </>
                      )}
                    </td>
                    {!isTeam && (
                      <td className="py-3">
                        <select
                          value={a.categoryId ?? ''}
                          onChange={(e) => run(() => updateParticipantApplication(tournamentId, a.id, { categoryId: e.target.value ? Number(e.target.value) : null }), 'Категория изменена')}
                          className={`px-2 py-1.5 border rounded-lg text-sm bg-white ${!a.categoryId && data.categories.length ? 'border-yellow-400' : ''}`}
                        >
                          <option value="">Без категории</option>
                          {data.categories.map(c => <option key={c.id_Категории} value={c.id_Категории}>{c.Название}</option>)}
                        </select>
                      </td>
                    )}
                    <td className="py-3">
                      <span className={`px-2.5 py-1 rounded-md text-xs font-medium ${getApplicationStatusColor(a.status)}`}>{a.status}</span>
                    </td>
                    <td className="py-3">
                      {statusButtons(a, (status) => isTeam
                        ? updateTeamApplication(tournamentId, a.id, { status })
                        : updateParticipantApplication(tournamentId, a.id, { status }))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}