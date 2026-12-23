import { formatDate } from '../utils/eventUtils';

// 0.5 -> "½", 1.5 -> "1½"
export const formatScore = (value) => {
  if (value == null) return '';
  const whole = Math.trunc(value);
  const hasHalf = Math.abs(value - whole) === 0.5;
  if (!hasHalf) return String(value);
  return whole === 0 ? '½' : `${whole}½`;
};

// Карточка матча: победитель выделен жирным
export function MatchCard({ match }) {
  const finished = match.status === 'Завершен';
  const row = (side, score) => {
    const isWinner = finished && match.winner != null && match.winner === side.id;
    return (
      <div className={`flex justify-between gap-3 px-3 py-1.5 ${isWinner ? 'font-bold text-gray-900' : 'text-gray-600'}`}>
        <span className="truncate">{side.name || <span className="text-gray-400 italic">Ожидается</span>}</span>
        <span>{finished && !match.isBye ? formatScore(score) : ''}</span>
      </div>
    );
  };

  const footer = match.isBye
    ? 'Проход без соперника'
    : finished ? 'Завершен'
    : match.status === 'Идет' ? 'Идет'
    : match.date ? `${formatDate(match.date)}${match.time ? `, ${match.time}` : ''}` : 'Ожидает';

  return (
    <div className={`bg-white border rounded-lg text-sm min-w-[210px] overflow-hidden ${match.status === 'Идет' ? 'border-orange-300' : 'border-gray-200'}`}>
      {row(match.side1, match.score1)}
      <div className="border-t border-gray-100" />
      {row(match.side2, match.score2)}
      <div className="px-3 py-1 text-[11px] text-gray-400 bg-gray-50 border-t border-gray-100">{footer}</div>
    </div>
  );
}

// Этап сетки. Вложенные этапы рисуются слева, матчи этапа — справа:
// 1/4 финала -> 1/2 финала -> Финал. Глубина вложенности не ограничена
export function BracketNode({ node }) {
  return (
    <div className="flex items-center gap-8">
      {node.children.length > 0 && (
        <div className="flex flex-col gap-6">
          {node.children.map(child => <BracketNode key={child.id} node={child} />)}
        </div>
      )}
      {node.matches.length > 0 && (
        <div className="flex flex-col justify-around gap-4">
          <p className="text-xs font-semibold text-gray-500 uppercase text-center">{node.name}</p>
          {node.matches.map(m => <MatchCard key={m.id} match={m} />)}
        </div>
      )}
    </div>
  );
}
