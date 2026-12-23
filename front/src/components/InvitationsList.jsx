import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getMyInvitations, respondToInvitation, cancelInvitation } from '../api';
import { useToast } from '../context/ToastContext';
import { formatDate } from '../utils/eventUtils';

// Приглашения и запросы на вступление: входящие (ждут решения) и отправленные
export default function InvitationsList({ refreshKey, onChanged, emptyText = 'Нет приглашений и запросов.' }) {
  const { showToast } = useToast();
  const [data, setData] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    try {
      setData(await getMyInvitations());
    } catch (err) {
      showToast('Ошибка загрузки приглашений: ' + err.message, 'error');
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load(); }, [load, refreshKey]);

  const run = async (id, action) => {
    setBusyId(id);
    try {
      const result = await action();
      showToast(result?.message || 'Готово', 'success');
      await load();
      if (onChanged) onChanged();
    } catch (err) {
      showToast('Ошибка: ' + err.message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  if (!data) return <p className="text-sm text-gray-400">Загрузка...</p>;
  if (!data.incoming.length && !data.outgoing.length) return <p className="text-sm text-gray-500">{emptyText}</p>;

  const team = (inv) => <Link to={`/team/${inv.teamId}`} className="font-medium text-blue-600 hover:underline">{inv.teamName}</Link>;
  const date = (inv) => <span className="text-xs text-gray-400">{formatDate(String(inv.createdAt).slice(0, 10))}</span>;

  return (
    <div className="space-y-6">
      {data.incoming.length > 0 && (
        <div>
          <p className="text-sm font-semibold text-gray-700 mb-2">Ждут вашего решения</p>
          <div className="space-y-2">
            {data.incoming.map(inv => (
              <div key={inv.id} className="flex flex-wrap items-center justify-between gap-3 p-3 bg-blue-50 border border-blue-100 rounded-lg">
                <div className="text-sm text-gray-700">
                  {inv.type === 'Приглашение'
                    ? <>Команда {team(inv)} приглашает вас в состав</>
                    : <><span className="font-medium">{inv.participantName}</span> хочет вступить в {team(inv)}</>}
                  <div>{date(inv)}</div>
                </div>
                <div className="flex gap-2">
                  <button disabled={busyId === inv.id} onClick={() => run(inv.id, () => respondToInvitation(inv.id, true))} className="px-3 py-1.5 text-xs font-medium text-white bg-green-600 rounded-lg hover:bg-green-700 disabled:opacity-50">Принять</button>
                  <button disabled={busyId === inv.id} onClick={() => run(inv.id, () => respondToInvitation(inv.id, false))} className="px-3 py-1.5 text-xs font-medium text-red-600 bg-white border border-red-200 rounded-lg hover:bg-red-50 disabled:opacity-50">Отклонить</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {data.outgoing.length > 0 && (
        <div>
          <p className="text-sm font-semibold text-gray-700 mb-2">Отправленные</p>
          <div className="space-y-2">
            {data.outgoing.map(inv => (
              <div key={inv.id} className="flex flex-wrap items-center justify-between gap-3 p-3 bg-gray-50 border border-gray-100 rounded-lg">
                <div className="text-sm text-gray-700">
                  {inv.type === 'Приглашение'
                    ? <>Приглашение для <span className="font-medium">{inv.participantName}</span> в {team(inv)}</>
                    : <>Ваш запрос на вступление в {team(inv)}</>}
                  <div>{date(inv)} • ожидает ответа</div>
                </div>
                <button disabled={busyId === inv.id} onClick={() => run(inv.id, () => cancelInvitation(inv.id))} className="text-xs font-medium text-gray-500 hover:text-red-600 disabled:opacity-50">Отменить</button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
