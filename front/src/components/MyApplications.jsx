import { formatDate, getApplicationStatusColor, getEventStatusColor } from '../utils/eventUtils';
import { downloadMyDiploma } from '../api';
import DownloadButton from './DownloadButton';


// Список заявок пользователя: личные и его команд
export default function MyApplications({ applications, onWithdraw, limit }) {
  const items = [
    ...applications.participant.map(a => ({
      ...a,
      key: `p-${a.tournamentId}`,
      subject: a.categoryName ? `Категория: ${a.categoryName}` : 'Личная заявка'
    })),
    ...applications.teams.map(a => ({
      ...a,
      key: `t-${a.tournamentId}-${a.teamId}`,
      subject: `Команда: ${a.teamName}`
    }))
  ].sort((x, y) => (y.date || '').localeCompare(x.date || ''));

  const shown = limit ? items.slice(0, limit) : items;

  if (shown.length === 0) {
    return (
      <div className="text-center py-6 bg-gray-50 rounded-lg border border-dashed border-gray-300">
        <p className="text-gray-500 text-sm">Вы пока не подавали заявок. Выберите соревнование в разделе «Мероприятия».</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {shown.map(a => (
        <div key={a.key} className="bg-gray-50 p-4 rounded-lg border border-gray-100 flex flex-wrap justify-between items-center gap-3">
          <div>
            <div className="flex flex-wrap gap-2 mb-2">
              <span className={`text-xs px-2 py-1 rounded-md font-medium ${getEventStatusColor(a.tournamentStatus)}`}>{a.tournamentStatus}</span>
              <span className={`text-xs px-2 py-1 rounded-md font-medium ${getApplicationStatusColor(a.status)}`}>Заявка: {a.status}</span>
            </div>
            <h4 className="font-bold text-gray-900">{a.title}</h4>
            <p className="text-sm text-gray-500">
              {[a.sport, formatDate(a.date), a.location].filter(Boolean).join(' • ')}
            </p>
            <p className="text-sm text-gray-600 mt-1">{a.subject}</p>
            {a.place != null && (
              <p className="text-sm font-semibold text-blue-600 mt-1">
                Место: {a.place} из {a.placeTotal}{a.result ? ` • ${a.result}` : ''}
              </p>
            )}
            {!a.teamId && a.tournamentStatus === 'Завершен' && a.place != null && a.place <= 3 && (
              <div className="mt-2">
                <DownloadButton variant="link" onDownload={() => downloadMyDiploma(a.tournamentId)}>🏅 Скачать диплом (PDF)</DownloadButton>
              </div>
            )}
          </div>
          {onWithdraw && a.tournamentStatus === 'Регистрация' && (
            <button onClick={() => onWithdraw(a)} className="text-sm font-medium text-red-600 hover:underline">Отозвать</button>
          )}
        </div>
      ))}
    </div>
  );
}
