import { useCallback, useEffect, useState } from 'react';
import { getTournamentById, getBracket, saveMatchSchedule } from '../api';
import { useToast } from '../context/ToastContext';
import { formatDate } from '../utils/eventUtils';

// Этапы каждой сетки в порядке проведения: ранние раунды (глубже в дереве) — первыми, туры — по номеру
const groupStages = (roots) => roots.map(root => {
  const stages = [];
  const walk = (node) => {
    if (node.matches.length) stages.push(node);
    node.children.forEach(walk);
  };
  walk(root);
  stages.sort((a, b) => b.level - a.level || a.id - b.id);
  return { id: root.id, name: root.name, stages };
}).filter(g => g.stages.length);

const pad = (n) => String(n).padStart(2, '0');

// Дата и время плюс минуты (по местному времени)
const addMinutes = ({ date, time }, minutes) => {
  const d = new Date(`${date}T${time}`);
  d.setMinutes(d.getMinutes() + minutes);
  return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
};

const STATUS_STYLE = { 'Идет': 'bg-orange-50 text-orange-600', 'Завершен': 'bg-gray-100 text-gray-600' };

// Расписание матчей для администратора: дата и время каждого несыгранного матча
export default function MatchSchedule({ tournamentId, refreshKey }) {
  const { showToast } = useToast();
  const [groups, setGroups] = useState([]);
  const [start, setStart] = useState({ date: '', time: '00:00' });
  const [locked, setLocked] = useState(false);
  const [original, setOriginal] = useState({}); // { id: { date, time } } — как в БД
  const [draft, setDraft] = useState({});       // { id: { date, time } } — правки администратора
  const [fill, setFill] = useState({ date: '', time: '', step: 30 });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const [tournament, bracket] = await Promise.all([getTournamentById(tournamentId), getBracket(tournamentId)]);
      const startValue = { date: tournament.Дата_проведения || '', time: (tournament.Время_проведения || '00:00').slice(0, 5) };
      const grouped = groupStages(bracket.roots || []);
      const values = {};
      grouped.forEach(g => g.stages.forEach(s => s.matches.forEach(m => {
        values[m.id] = { date: m.date || '', time: m.time || '' };
      })));

      setStart(startValue);
      setLocked(['Завершен', 'Отменен'].includes(tournament.Статус));
      setGroups(grouped);
      setOriginal(values);
      setDraft(values);
      setFill(f => ({ ...f, date: startValue.date, time: startValue.time }));
    } catch (err) {
      showToast('Ошибка загрузки расписания: ' + err.message, 'error');
    }
  }, [tournamentId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load, refreshKey]);

  const allMatches = groups.flatMap(g => g.stages.flatMap(s => s.matches));
  if (!allMatches.length) return null; // сетки еще нет

  const startStamp = `${start.date}T${start.time}`;
  const editable = (m) => !locked && !m.isBye && m.status === 'Ожидает';
  const isEarly = (v) => v?.date && v?.time && `${v.date}T${v.time}` < startStamp;
  const changedIds = Object.keys(draft).filter(id =>
    draft[id].date !== original[id]?.date || draft[id].time !== original[id]?.time);

  const setValue = (id, field, value) => setDraft(prev => ({ ...prev, [id]: { ...prev[id], [field]: value } }));

  // Расставить все несыгранные матчи подряд: первый матч + интервал
  const handleFill = () => {
    if (!fill.date || !fill.time) return showToast('Укажите дату и время первого матча', 'error');
    if (`${fill.date}T${fill.time}` < startStamp) return showToast('Первый матч не может начинаться раньше соревнования', 'error');
    const step = Math.max(0, Number(fill.step) || 0);
    let cursor = { date: fill.date, time: fill.time };
    const next = { ...draft };
    allMatches.filter(editable).forEach(m => {
      next[m.id] = cursor;
      cursor = addMinutes(cursor, step);
    });
    setDraft(next);
  };

  const handleSave = async () => {
    if (changedIds.some(id => !draft[id].date || !draft[id].time)) return showToast('Укажите дату и время у всех измененных матчей', 'error');
    if (changedIds.some(id => isEarly(draft[id]))) return showToast(`Матчи не могут начинаться раньше соревнования (${formatDate(start.date)}, ${start.time})`, 'error');
    setSaving(true);
    try {
      const result = await saveMatchSchedule(tournamentId, changedIds.map(id => ({ id: Number(id), ...draft[id] })));
      showToast(result.warnings?.length ? `${result.message}. Внимание: ${result.warnings.join('; ')}` : result.message, 'success');
      await load();
    } catch (err) {
      showToast('Ошибка: ' + err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const inputClass = 'px-2 py-1.5 border rounded-lg text-sm';

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm mb-6">
      <div className="mb-4">
        <h2 className="text-lg font-semibold text-gray-900">Расписание матчей</h2>
        <p className="text-sm text-gray-500">
          Начало соревнования: {formatDate(start.date)}, {start.time}. Матчи не раньше этого времени, следующий этап — не раньше предыдущего.
        </p>
      </div>

      {locked && <p className="mb-4 text-sm text-gray-500">Соревнование завершено или отменено: расписание только для просмотра.</p>}

      {!locked && (
        <div className="flex flex-wrap items-end gap-3 p-3 mb-6 bg-gray-50 border border-gray-100 rounded-lg">
          <div>
            <label className="block mb-1 text-xs text-gray-500">Первый матч</label>
            <input type="date" value={fill.date} min={start.date} onChange={(e) => setFill(f => ({ ...f, date: e.target.value }))} className={inputClass} />
          </div>
          <div>
            <label className="block mb-1 text-xs text-gray-500">Время</label>
            <input type="time" value={fill.time} onChange={(e) => setFill(f => ({ ...f, time: e.target.value }))} className={inputClass} />
          </div>
          <div>
            <label className="block mb-1 text-xs text-gray-500">Интервал, мин</label>
            <input type="number" min="0" step="5" value={fill.step} onChange={(e) => setFill(f => ({ ...f, step: e.target.value }))} className={`${inputClass} w-24`} />
          </div>
          <button type="button" onClick={handleFill} className="px-4 py-2 text-sm font-medium text-blue-600 bg-blue-50 rounded-lg hover:bg-blue-100">
            Расставить по порядку
          </button>
        </div>
      )}

      <div className="space-y-6">
        {groups.map(group => (
          <div key={group.id}>
            {groups.length > 1 && <h3 className="text-sm font-semibold text-gray-700 mb-2">{group.name}</h3>}
            {group.stages.map(stage => (
              <div key={stage.id} className="mb-4">
                <p className="text-xs font-semibold text-gray-500 uppercase mb-2">{stage.name}</p>
                <div className="divide-y divide-gray-100 border border-gray-100 rounded-lg">
                  {stage.matches.filter(m => !m.isBye).map(m => {
                    const value = draft[m.id] || { date: '', time: '' };
                    const changed = changedIds.includes(String(m.id));
                    return (
                      <div key={m.id} className={`flex flex-wrap items-center gap-3 px-3 py-2 ${changed ? 'bg-yellow-50' : ''}`}>
                        <span className="flex-1 min-w-[200px] text-sm text-gray-900">
                          {m.side1.name || <span className="text-gray-400 italic">Ожидается</span>}
                          <span className="text-gray-400"> — </span>
                          {m.side2.name || <span className="text-gray-400 italic">Ожидается</span>}
                        </span>
                        {editable(m) ? (
                          <>
                            <input
                              type="date"
                              value={value.date}
                              min={start.date}
                              onChange={(e) => setValue(m.id, 'date', e.target.value)}
                              className={`${inputClass} ${isEarly(value) ? 'border-red-400' : ''}`}
                            />
                            <input
                              type="time"
                              value={value.time}
                              onChange={(e) => setValue(m.id, 'time', e.target.value)}
                              className={`${inputClass} ${isEarly(value) ? 'border-red-400' : ''}`}
                            />
                          </>
                        ) : (
                          <>
                            <span className="text-sm text-gray-500">{value.date ? `${formatDate(value.date)}, ${value.time}` : '—'}</span>
                            <span className={`px-2 py-0.5 text-xs font-medium rounded ${STATUS_STYLE[m.status] || 'bg-gray-100 text-gray-600'}`}>{m.status}</span>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>

      {!locked && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || !changedIds.length}
            className="px-5 py-2 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? 'Сохранение...' : `Сохранить расписание${changedIds.length ? ` (${changedIds.length})` : ''}`}
          </button>
          {changedIds.length > 0 && (
            <button type="button" onClick={() => setDraft(original)} className="text-sm font-medium text-gray-500 hover:underline">Отменить изменения</button>
          )}
        </div>
      )}
    </div>
  );
}
