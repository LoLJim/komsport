import { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import EventCard from '../components/EventCard';
import SportFilter from '../components/SportFilter';
import { getEvents } from '../api'; // <-- API
import { formatEvent } from '../utils/eventUtils';

export default function Tables() {
  const [tournaments, setTournaments] = useState([]);
  const [loading, setLoading] = useState(true);

  // Фильтр хранится в адресе (?sport=3): после возврата со страницы таблицы он сохранится
  const [searchParams, setSearchParams] = useSearchParams();
  const sportId = searchParams.get('sport') || '';
  const setSport = (id) => setSearchParams(id ? { sport: id } : {}, { replace: true });

  useEffect(() => {
    const fetchEvents = async () => {
      try {
        const data = await getEvents();
        setTournaments(data.map(formatEvent));
      } catch (err) {
        console.error('Ошибка загрузки турниров:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchEvents();
  }, []);

  if (loading) {
    return <div className="text-center py-20 text-gray-500">Загрузка турниров...</div>;
  }

  const filtered = sportId ? tournaments.filter(t => String(t.sportId) === sportId) : tournaments;

  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4 font-sans">
      <div className="max-w-6xl mx-auto">
        
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">Турнирные таблицы</h1>
          <p className="text-gray-500">Выберите турнир, чтобы посмотреть таблицу и результаты</p>
        </div>

        <SportFilter events={tournaments} value={sportId} onChange={setSport} />

        {filtered.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filtered.map((tour) => (
              <div key={tour.id} className="relative group">
                <EventCard 
                  event={tour} 
                  isAdminView={false} 
                  onDetailsClick={() => {}} 
                />
                <Link 
                  to={`/tables/${tour.id}`} 
                  className="absolute inset-0 z-10"
                  title="Посмотреть таблицу"
                ></Link>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-20 bg-white rounded-xl border border-gray-200">
            <p className="text-gray-500">
              {tournaments.length ? 'Нет турниров по этому виду спорта.' : 'Пока нет доступных турниров.'}
            </p>
            {sportId && <button onClick={() => setSport('')} className="mt-3 text-sm font-medium text-blue-600 hover:underline">Показать все</button>}
          </div>
        )}

      </div>
    </div>
  );
}
