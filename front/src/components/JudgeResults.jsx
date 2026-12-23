import { useEffect, useState } from 'react';
import { getJudgeScoringCompetitions, getJudgeResults, saveJudgeResults, downloadProtocol, downloadResults } from '../api';
import DownloadButton from './DownloadButton';
import { useToast } from '../context/ToastContext';
import { formatDate, getEventStatusColor } from '../utils/eventUtils';

// Ввод результатов для соревнований с зачетом по времени или очкам (бег, плавание)
export default function JudgeResults() {
  const { showToast } = useToast();
  const [competitions, setCompetitions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState(null);
  const [data, setData] = useState(null);
  const [draft, setDraft] = useState({}); // { participantId: 'результат' }
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getJudgeScoringCompetitions()
      .then(setCompetitions)
      .catch(err => showToast('Ошибка загрузки: ' + err.message, 'error'))
      .finally(() => setLoading(false));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const load = async (id) => {
    const result = await getJudgeResults(id);
    setData(result);
    setDraft(Object.fromEntries(result.participants.map(p => [p.id, p.result || ''])));
  };

  const open = async (id) => {
    setSelectedId(id);
    setData(null);
    try {
      await load(id);
    } catch (err) {
      showToast('Ошибка: ' + err.message, 'error');
      setSelectedId(null);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveJudgeResults(selectedId, Object.entries(draft).map(([participantId, result]) => ({
        participantId: Number(participantId),
        result
      })));
      await load(selectedId);
      showToast('Результаты сохранены, места пересчитаны', 'success');
    } catch (err) {
      showToast('Ошибка: ' + err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="text-center py-12 text-gray-500">Загрузка...</div>;

  // --- Список соревнований ---
  if (!selectedId) {
    return competitions.length === 0 ? (
      <div className="bg-white border border-gray-200 rounded-xl p-12 text-center shadow-sm">
        <p className="text-gray-500">Нет соревнований с зачетом по результату, где вы главный судья.</p>
      </div>
    ) : (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {competitions.map(c => (
          <button key={c.id} onClick={() => open(c.id)} className="text-left bg-white border border-gray-200 rounded-xl p-5 shadow-sm hover:shadow-md transition-shadow">
            <span className={`px-2.5 py-1 rounded-md text-xs font-medium ${getEventStatusColor(c.status)}`}>{c.status}</span>
            <h3 className="font-bold text-gray-900 mt-3">{c.title}</h3>
            <p className="text-sm text-gray-500">{c.sport} • {formatDate(c.date)} • зачет: {c.resultType.toLowerCase()}</p>
          </button>
        ))}
      </div>
    );
  }

  if (!data) return <div className="text-center py-12 text-gray-500">Загрузка участников...</div>;

  // Группы по категориям
  const groups = [
    ...data.categories.map(c => ({ key: c.id, name: c.name })),
    { key: null, name: data.categories.length ? 'Без категории' : 'Общий зачет' },
  ]
    .map(g => ({ ...g, participants: data.participants.filter(p => (p.categoryId ?? null) === g.key) }))
    .filter(g => g.participants.length > 0);

  const placeholder = data.resultType === 'Время' ? '12:34.5' : '9.5';

  return (
    <div>
      <button onClick={() => setSelectedId(null)} className="text-sm text-blue-600 hover:underline mb-4">← К списку соревнований</button>
      <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm">
        <h2 className="text-lg font-bold text-gray-900">{data.tournament.title}</h2>
        <div className="flex flex-wrap gap-2 my-3">
          <DownloadButton onDownload={() => downloadProtocol(selectedId)}>🧾 Протокол (PDF)</DownloadButton>
          <DownloadButton onDownload={() => downloadResults(selectedId)}>📊 Результаты (Excel)</DownloadButton>
        </div>
        <p className="text-sm text-gray-500 mb-6">
          {data.resultType === 'Время'
            ? 'Время в формате мм:сс.д или чч:мм:сс. Меньше время — выше место.'
            : 'Очки числом. Больше очков — выше место.'}
          {' '}DNF — сошел, DNS — не стартовал, DSQ — дисквалифицирован. Пустое поле — результат не внесен.
        </p>

        {groups.length === 0 ? (
          <p className="text-center py-8 text-sm text-gray-500">Нет одобренных участников.</p>
        ) : groups.map(group => (
          <div key={group.key ?? 'none'} className="mb-8 last:mb-0">
            <h3 className="text-sm font-semibold text-gray-700 mb-3">{group.name}</h3>
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b text-sm text-gray-500">
                  <th className="pb-2 font-medium w-16">Место</th>
                  <th className="pb-2 font-medium">Участник</th>
                  <th className="pb-2 font-medium w-48">Результат</th>
                </tr>
              </thead>
              <tbody>
                {group.participants.map(p => (
                  <tr key={p.id} className="border-b border-gray-100 last:border-0">
                    <td className="py-2 text-sm font-bold text-gray-900">{p.place ?? '—'}</td>
                    <td className="py-2 text-sm text-gray-900">{p.name}</td>
                    <td className="py-2">
                      <input
                        value={draft[p.id] ?? ''}
                        onChange={(e) => setDraft(prev => ({ ...prev, [p.id]: e.target.value }))}
                        placeholder={placeholder}
                        className="w-full px-3 py-1.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

        <button
          onClick={handleSave}
          disabled={saving || groups.length === 0}
          className={`mt-6 w-full py-3 font-medium text-white rounded-lg ${saving ? 'bg-green-400' : 'bg-green-600 hover:bg-green-700'}`}
        >
          {saving ? 'Сохранение...' : 'Сохранить результаты'}
        </button>
      </div>
    </div>
  );
}
