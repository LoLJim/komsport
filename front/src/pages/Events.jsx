import { useState, useEffect } from 'react';
import EventCard from '../components/EventCard';
import EventModal from '../components/EventModal';
import { getEvents } from '../api';

export default function Events() {
  const [tournaments, setTournaments] = useState([]);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchEvents = async () => {
      try {
        const data = await getEvents();
        console.log(data);
        const formatted = data.map(event => ({
          id: event.id_Соревнования,
          title: event.Название,
          startDate: event.Дата_проведения,
          endDate: event.Дата_проведения,
          location: event.Адрес || event.Место_проведения || 'Место уточняется',
          status: 'Скоро',
          // Берем вид спорта из связи, если бэкенд его вернул
          sport: event.Вид_спорта?.Название_вида || 'Спорт',
          // Реальное количество записавшихся участников (из COUNT на бэкенде)
          participants: event.registeredCount || 0,
          description: event.Описание || '',
          image: ''
        }));
        setTournaments(formatted);
      } catch (err) {
        console.error('Ошибка загрузки:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchEvents();
  }, []);

  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4 font-sans relative">
      <div className="max-w-6xl mx-auto">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">Мероприятия</h1>
          <p className="text-gray-500">Актуальные спортивные события города</p>
        </div>

        {loading ? (
           <div className="text-center py-20 text-gray-500">Загрузка мероприятий...</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {tournaments.map((tour) => (
              <EventCard 
                key={tour.id} 
                event={tour} 
                isAdminView={false} 
                onDetailsClick={(event) => setSelectedEvent(event)} 
              />
            ))}
          </div>
        )}

        {!loading && tournaments.length === 0 && (
          <div className="text-center py-20 bg-white rounded-xl border border-gray-200">
            <p className="text-gray-500">Пока нет активных мероприятий.</p>
          </div>
        )}
      </div>
      {selectedEvent && <EventModal event={selectedEvent} onClose={() => setSelectedEvent(null)} />}
    </div>
  );
}