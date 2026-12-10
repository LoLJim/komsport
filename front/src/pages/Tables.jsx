import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import EventCard from '../components/EventCard';
import { getEvents } from '../api'; // <-- Импорт API

export default function Tables() {
  const navigate = useNavigate();
  const [tournaments, setTournaments] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchEvents = async () => {
      try {
        const data = await getEvents();
        // Форматируем под формат EventCard
        const formatted = data.map(t => ({
          id: t.id_Соревнования,
          title: t.Название,
          sport: 'Футбол', 
          startDate: t.Дата_проведения,
          endDate: t.Дата_проведения,
          status: 'Скоро', 
          participants: t.Максимальное_количество_участников || 0,
          location: t.Адрес || t.Место_проведения || 'Не указано',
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
    <div className="min-h-screen bg-gray-50 py-8 px-4 font-sans">
      <div className="max-w-6xl mx-auto">
        
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">Турнирные таблицы</h1>
          <p className="text-gray-500">Выберите турнир, чтобы посмотреть таблицу и результаты</p>
        </div>

        {loading ? (
          <div className="text-center py-20 text-gray-500">Загрузка турниров...</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {tournaments.map((tour) => (
              <div key={tour.id} className="relative group">
                <EventCard 
                  event={tour} 
                  isAdminView={false} 
                  onDetailsClick={() => {}} 
                />
                {/* Ссылка-перекрытие, чтобы вся карточка была кликабельной */}
                <Link 
                  to={`/tables/${tour.id}`} 
                  className="absolute inset-0 z-10"
                  title="Посмотреть таблицу"
                ></Link>
              </div>
            ))}
          </div>
        )}

        {!loading && tournaments.length === 0 && (
          <div className="text-center py-20 bg-white rounded-xl border border-gray-200">
            <p className="text-gray-500">Пока нет доступных турниров.</p>
          </div>
        )}

      </div>
    </div>
  );
}