import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import EventCard from '../components/EventCard';

export default function Tables() {
  const navigate = useNavigate();
  const [tournaments, setTournaments] = useState([]);

  useEffect(() => {
    // Загружаем турниры из localStorage (те, что создал админ)
    const saved = localStorage.getItem('adminTournaments');
    if (saved) {
      setTournaments(JSON.parse(saved));
    } else {
      // Для теста, если админ ничего не создал
      setTournaments([
        { id: 1, title: 'Кубок города по футболу', sport: 'Футбол', startDate: '18 окт', endDate: '20 окт', status: 'Скоро', participants: 12, location: 'Центральный стадион', ageCategory: 'Взрослые (18+)', inclusive: 'Стандартный (без ограничений)', image: '' },
        { id: 2, title: 'Открытый турнир по баскетболу', sport: 'Баскетбол', startDate: '12 окт', endDate: '12 окт', status: 'Идет', participants: 8, location: 'Спорткомплекс Юность', ageCategory: 'Взрослые (18+)', inclusive: 'Стандартный (без ограничений)', image: '' },
      ]);
    }
  }, []);

  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4 font-sans">
      <div className="max-w-6xl mx-auto">
        
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900 mb-2">Турнирные таблицы</h1>
          <p className="text-gray-500">Выберите турнир, чтобы посмотреть таблицу и результаты</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {tournaments.map((tour) => (
            <div key={tour.id} className="relative group">
              <EventCard 
                event={tour} 
                isAdminView={false} 
                onDetailsClick={() => {}} // На карточке "Подробнее" ведет на страницу турнира, а не модалку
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

        {tournaments.length === 0 && (
          <div className="text-center py-20 bg-white rounded-xl border border-gray-200">
            <p className="text-gray-500">Пока нет доступных турниров.</p>
          </div>
        )}

      </div>
    </div>
  );
}