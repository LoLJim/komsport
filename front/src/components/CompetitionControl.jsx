import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useToast } from '../context/ToastContext';
import { useConfirm } from '../context/ConfirmContext';
import { getScoringInfo, generateBracket, recalculateStandings, finishTournament, downloadApplications, downloadProtocol, downloadResults, downloadDiplomas } from '../api';
import DownloadButton from './DownloadButton';

const SYSTEM_LABELS = {
  'Олимпийская': 'Олимпийская система (на выбывание)',
  'Круговая': 'Круговая система (каждый с каждым)',
  'Зачет': 'Зачет по результату (время / очки)',
};

// Блок администратора: сетка, пересчет и завершение соревнования
export default function CompetitionControl({ tournamentId, refreshKey, onChanged }) {
  const { showToast } = useToast();
  const confirm = useConfirm();
  const [info, setInfo] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setInfo(await getScoringInfo(tournamentId));
    } catch (err) {
      showToast('Ошибка загрузки зачета: ' + err.message, 'error');
    }
  }, [tournamentId]); // eslint-disable-line react-hooks/exhaustive-deps

  // refreshKey меняется, когда в списке заявок что-то одобрили или отклонили
  useEffect(() => { load(); }, [load, refreshKey]);

  // Выполняет действие; null в ответе означает "пользователь отменил"
  const run = async (action) => {
    setBusy(true);
    try {
      const result = await action();
      if (result) {
        showToast(result.message || 'Готово', 'success');
        await load();
        if (onChanged) onChanged();
      }
    } catch (err) {
      showToast('Ошибка: ' + err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerate = async () => {
    const ok = await confirm(info.hasBracket
      ? { title: 'Пересоздать сетку?', message: 'Несыгранные матчи удалятся, пары будут определены заново жребием.', confirmText: 'Пересоздать', danger: true }
      : { title: 'Сформировать сетку?', message: 'Сетка строится из одобренных заявок. Пары определяются жребием.', confirmText: 'Сформировать' });
    if (ok) run(() => generateBracket(tournamentId));
  };

  const handleFinish = async () => {
    const ok = await confirm({
      title: 'Завершить соревнование?',
      message: 'Таблица будет пересчитана, победители зафиксированы.',
      confirmText: 'Завершить'
    });
    if (!ok) return;
    run(async () => {
      try {
        return await finishTournament(tournamentId);
      } catch (err) {
        // Остались несыгранные матчи — спрашиваем подтверждение еще раз
        if (err.code === 'UNFINISHED_MATCHES') {
          const force = await confirm({ title: 'Остались несыгранные матчи', message: err.message, confirmText: 'Все равно завершить', danger: true });
          return force ? finishTournament(tournamentId, true) : null;
        }
        throw err;
      }
    });
  };

  if (!info) return null;
  const isResultsOnly = info.system === 'Зачет';
  const buttonClass = 'px-4 py-2 text-sm font-medium rounded-lg disabled:opacity-50 disabled:cursor-not-allowed';

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm mb-6">
      <div className="flex flex-wrap justify-between items-start gap-3 mb-4">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Проведение и зачет</h2>
          <p className="text-sm text-gray-500">
            {SYSTEM_LABELS[info.system] || info.system} • {info.isTeam ? 'Команд' : 'Участников'} допущено: {info.approvedCount}
          </p>
        </div>
        <Link to={`/tables/${tournamentId}`} className="text-sm font-medium text-blue-600 hover:underline">Открыть таблицу →</Link>
      </div>

      {!info.judgeAssigned && (
        <div className="mb-4 p-3 text-sm text-yellow-800 bg-yellow-50 border border-yellow-200 rounded-lg">
          Не назначен главный судья. Укажите его в настройках турнира: он вводит результаты.
        </div>
      )}

      <p className="mb-4 text-sm text-gray-700">
        {isResultsOnly
          ? `Результатов внесено: ${info.resultsCount} из ${info.approvedCount}`
          : info.hasBracket
            ? `Матчей завершено: ${info.matchesFinished} из ${info.matchesTotal}`
            : 'Сетка еще не сформирована'}
      </p>

      <div className="flex flex-wrap gap-2">
        {!isResultsOnly && info.status !== 'Завершен' && (
          <button onClick={handleGenerate} disabled={busy || !info.judgeAssigned} className={`${buttonClass} text-white bg-blue-600 hover:bg-blue-700`}>
            {info.hasBracket ? 'Пересоздать сетку' : 'Сформировать сетку'}
          </button>
        )}
        <button onClick={() => run(() => recalculateStandings(tournamentId))} disabled={busy} className={`${buttonClass} text-gray-700 bg-gray-100 hover:bg-gray-200`}>
          Пересчитать таблицу
        </button>
        {info.status !== 'Завершен' && (
          <button onClick={handleFinish} disabled={busy} className={`${buttonClass} text-white bg-green-600 hover:bg-green-700`}>
            Завершить соревнование
          </button>
        )}
      </div>

      <div className="mt-6 pt-4 border-t border-gray-100">
        <p className="text-sm font-semibold text-gray-700 mb-2">Документы</p>
        <div className="flex flex-wrap gap-2">
          <DownloadButton onDownload={() => downloadApplications(tournamentId)}>📄 Заявки (Excel)</DownloadButton>
          <DownloadButton onDownload={() => downloadProtocol(tournamentId)}>🧾 Протокол (PDF)</DownloadButton>
          <DownloadButton onDownload={() => downloadResults(tournamentId)}>📊 Результаты (Excel)</DownloadButton>
          {!info.isTeam && info.status === 'Завершен' && (
            <DownloadButton onDownload={() => downloadDiplomas(tournamentId)}>🏅 Дипломы призеров (PDF)</DownloadButton>
          )}
        </div>
      </div>

      <p className="mt-4 text-xs text-gray-400">
        {isResultsOnly
          ? 'Судья вносит время или очки в панели судьи на вкладке «Зачет». Места в категориях считаются автоматически.'
          : 'Сетка формируется только из одобренных заявок, отдельно для каждой категории. Победители проходят дальше автоматически.'}
      </p>
    </div>
  );
}
