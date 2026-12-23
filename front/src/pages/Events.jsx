import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import EventCard from '../components/EventCard';
import EventModal from '../components/EventModal';
import SportFilter from '../components/SportFilter';
import { getEvents } from '../api';
import { formatEvent } from '../utils/eventUtils';

export default function Events() {
  const [tournaments, setTournaments] = useState([]);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [loading, setLoading] = useState(true);

  // Фильтр хранится в адресе (?sport=3): страницу можно отправить ссылкой
  const [searchParams, setSearchParams] = useSearchParams();
  const sportId = searchParams.get('sport') || '';
  const setSport = (id) => setSearchParams(id ? { sport: id } : {}, { replace: true });

  const fetchEvents = async () => {
    try {
      const data = await getEvents();
      const formatted = data.map(formatEvent);
      setTournaments(formatted);
      // Обновляем и открытую модалку, чтобы счетчик мест был актуальным
      setSelectedEvent(prev => (prev ? formatted.find(e => e.id === prev.id) || prev : prev));
    } catch (err) {
      console.error('Ошибка загрузки:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEvents();
  }, []);

  const filtered = sportId ? tournaments.filter(t => String(t.sportId) === sportId) : tournaments;

  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4 font-sans relative">
      <div className="max-w-6xl mx-auto">
        <div className="mb-6">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">Мероприятия</h1>
          <p className="text-gray-500">Актуальные спортивные события города</p>
        </div>

        {loading ? (
          <div className="text-center py-20 text-gray-500">Загрузка мероприятий...</div>
        ) : (
          <>
            <SportFilter events={tournaments} value={sportId} onChange={setSport} />

            {filtered.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filtered.map((tour) => (
                  <EventCard 
                    key={tour.id} 
                    event={tour} 
                    isAdminView={false} 
                    onDetailsClick={(event) => setSelectedEvent(event)} 
                  />
                ))}
              </div>
            ) : (
              <div className="text-center py-20 bg-white rounded-xl border border-gray-200">
                <p className="text-gray-500">
                  {tournaments.length ? 'Нет мероприятий по этому виду спорта.' : 'Пока нет активных мероприятий.'}
                </p>
                {sportId && <button onClick={() => setSport('')} className="mt-3 text-sm font-medium text-blue-600 hover:underline">Показать все</button>}
              </div>
            )}
          </>
        )}
      </div>
      {selectedEvent && <EventModal event={selectedEvent} onClose={() => setSelectedEvent(null)} onChanged={fetchEvents} />}
    </div>
  );
}
