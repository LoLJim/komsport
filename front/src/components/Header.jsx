import { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { getMe, logoutUser } from '../api'; // <-- Импортируем методы API
import { getHomeByRole } from '../utils/authUtils';
import Avatar from './Avatar';
import { uploadUrl } from '../utils/uploadUtils';


export default function Header() {
  const location = useLocation();
  const navigate = useNavigate();
  
  // Состояния для пользователя и загрузки
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Функция проверки активности сессии
  useEffect(() => {
    const checkAuth = async () => {
      try {
        // Пытаемся получить данные текущего пользователя из сессии
        const data = await getMe();
        setUser(data);
      } catch (err) {
        // Если ошибка (401), значит пользователь не залогинен
        setUser(null);
      } finally {
        setLoading(false);
      }
    };

    checkAuth();
  }, [location.pathname]); // <-- ВАЖНО: проверяем сессию при каждом переходе по страницам

  // Обновляем шапку после смены фото или имени в кабинете
  useEffect(() => {
    const refresh = () => getMe().then(setUser).catch(() => {});
    window.addEventListener('profile-updated', refresh);
    return () => window.removeEventListener('profile-updated', refresh);
  }, []);


  // Обработчик выхода
  const handleLogout = async () => {
    try {
      await logoutUser(); // Уничтожаем сессию на сервере
      setUser(null); // Сбрасываем данные в шапке
      navigate('/'); // Перекидываем на главную
    } catch (err) {
      console.error('Ошибка при выходе:', err);
    }
  };

  const isActive = (path) => location.pathname === path;

  // Определяем, куда вести пользователя по клику на его имя
  const getProfileLink = () => (user ? getHomeByRole(user.Роль) : '/');

  return (
    <header className="bg-white border-b border-gray-100 sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-8 h-16 flex items-center">
        
        {/* Логотип */}
        <Link to="/" className="flex items-center gap-2">
          <span className="inline-block h-7 w-auto overflow-hidden rounded-md">
            <img
              src="/images/logo.png"
              alt="Комспорт"
              className="h-7 w-auto object-contain"
            />
          </span>
          <span className="text-lg font-bold text-gray-900">Комспорт</span>
        </Link>

        {/* Правая часть (Меню + Кнопка/Профиль) */}
        <div className="flex items-center ml-auto h-full gap-8">
          
          <nav className="hidden md:flex items-center h-full gap-6">
            <Link 
              to="/" 
              className={`h-full flex items-center border-b-2 transition-colors text-sm font-medium ${
                isActive('/') 
                  ? 'border-blue-600 text-gray-900' 
                  : 'border-transparent text-gray-500 hover:text-gray-900'
              }`}
            >
              Главная
            </Link>
            <Link 
              to="/events" 
              className={`h-full flex items-center border-b-2 transition-colors text-sm font-medium ${
                isActive('/events') 
                  ? 'border-blue-600 text-gray-900' 
                  : 'border-transparent text-gray-500 hover:text-gray-900'
              }`}
            >
              Мероприятия
            </Link>
            <Link 
              to="/tables" 
              className={`h-full flex items-center border-b-2 transition-colors text-sm font-medium ${
                isActive('/tables') 
                  ? 'border-blue-600 text-gray-900' 
                  : 'border-transparent text-gray-500 hover:text-gray-900'
              }`}
            >
              Турнирные таблицы
            </Link>
          </nav>

          {/* БЛОК АВТОРИЗАЦИИ */}
          {loading ? (
            // Пока идет проверка сессии, показываем заглушку
            <div className="w-20 h-9 bg-gray-100 animate-pulse rounded-md"></div>
          ) : user ? (
            // Если пользователь залогинен
            <div className="flex items-center gap-4">
              <Link 
                to={getProfileLink()} 
                className="text-sm font-medium text-gray-700 hover:text-blue-600 transition-colors flex items-center gap-2"
              >
               <Avatar src={uploadUrl(user.Аватар)} name={`${user.Имя} ${user.Фамилия}`} size="sm" />
                <span className="hidden sm:block">Привет, {user.Имя}!</span>
              </Link>
              
              <button 
                onClick={handleLogout}
                className="px-4 py-2 text-sm font-medium text-red-600 bg-red-50 rounded-md hover:bg-red-100 border border-red-100 transition-colors"
              >
                Выйти
              </button>
            </div>
          ) : (
            // Если сессии нет
            <Link to="/login" className="px-5 py-2 text-sm font-medium text-gray-700 transition-colors bg-gray-50 rounded-md hover:bg-gray-100 border border-gray-200">
              Войти
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
