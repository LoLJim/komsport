import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import EventCard from '../components/EventCard';
import EventModal from '../components/EventModal';
import { getEvents } from '../api'; // <-- Наш API

export default function Home() {
  const [upcomingEvents, setUpcomingEvents] = useState([]);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchEvents = async () => {
      try {
        const data = await getEvents();
        // Адаптируем поля из БД под формат EventCard
        const formatted = data.map(event => ({
          id: event.id_Соревнования,
          title: event.Название,
          startDate: event.Дата_проведения,
          location: event.Адрес || event.Место_проведения || 'Место уточняется',
          status: 'Скоро', // Заглушка
          sport: 'Спорт'
        }));
        setUpcomingEvents(formatted.slice(0, 3)); // Берем первые 3
      } catch (err) {
        console.error('Ошибка загрузки:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchEvents();
  }, []);

  return (
    <div className="min-h-screen bg-gray-50 font-sans">
      <section className="relative bg-gray-900 text-white overflow-hidden">
        <div className="absolute inset-0 bg-black/50 z-10"></div>
        <div className="absolute inset-0 bg-[url('https://images.unsplash.com/photo-1518609878373-06d740f60d8b?q=80&w=2070&auto=format&fit=crop')] bg-cover bg-center"></div>
        <div className="relative z-20 max-w-7xl mx-auto px-8 py-24 md:py-32 flex flex-col items-start">
          <h1 className="text-4xl md:text-6xl font-bold mb-4 max-w-2xl leading-tight">Кубок города по футболу 2026</h1>
          <p className="text-lg md:text-xl text-gray-200 mb-8 max-w-xl">Присоединяйтесь к главному спортивному событию года.</p>
          <Link to="/events" className="px-6 py-3.5 font-bold text-white bg-orange-500 rounded-lg hover:bg-orange-600">Зарегистрировать команду →</Link>
        </div>
      </section>

      <section className="py-16 px-4">
        <div className="max-w-7xl mx-auto">
          <div className="flex justify-between items-end mb-8">
            <div>
              <h2 className="text-2xl font-bold text-gray-900 mb-1">Ближайшие мероприятия</h2>
            </div>
            <Link to="/events" className="text-sm font-medium text-blue-600 hover:underline">Все мероприятия</Link>
          </div>

          {loading ? (
             <div className="text-center py-16 text-gray-500">Загрузка...</div>
          ) : upcomingEvents.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {upcomingEvents.map((event) => (
                <EventCard key={event.id} event={event} isAdminView={false} onDetailsClick={(ev) => setSelectedEvent(ev)} />
              ))}
            </div>
          ) : (
            <div className="text-center py-16 bg-white rounded-xl border border-gray-200"><p className="text-gray-500">Пока нет запланированных мероприятий.</p></div>
          )}
        </div>
      </section>

      {/* Блок последних результатов оставляем как есть (там статика) */}

      {selectedEvent && <EventModal event={selectedEvent} onClose={() => setSelectedEvent(null)} />}
    </div>
  );
}