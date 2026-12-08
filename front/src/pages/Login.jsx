import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom'; // Добавили useNavigate для редиректа
import { login } from '../api'; // Импортируем наш метод API

export default function Login() {
  // 1. Состояния для полей ввода, ошибки и загрузки
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  
  // 2. Хук для перенаправления пользователя после входа
  const navigate = useNavigate();

  // 3. Обработчик отправки формы
  const handleSubmit = async (e) => {
    e.preventDefault(); // Останавливаем перезагрузку страницы
    setError(null);     // Сбрасываем старые ошибки
    setLoading(true);   // Включаем индикатор загрузки

    try {
      const response = await login(email, password);
      
      console.log('Успешный вход:', response.user);
      
      localStorage.setItem('user', JSON.stringify(response.user));
      
      if (response.user.Роль === 'Администратор') {
        navigate('/admin'); // Если админ — идем в админку
      } else if (response.user.Роль === 'Судья') {
        navigate('/judge'); // Если судья — на страницу судьи
      } else {
        navigate('/profile'); // Все остальные (участники, тренеры) — в профиль
      }
      
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex items-center justify-center min-h-screen bg-gray-50 px-4 py-12 relative">
      
      <Link 
        to="/" 
        className="absolute top-6 right-6 text-2xl text-gray-400 hover:text-gray-700 transition-colors"
        title="Вернуться на главную"
      >
        ✕
      </Link>

      <div className="w-full max-w-md p-8 bg-white border border-gray-100 rounded-2xl shadow-sm">
        
        <div className="flex items-center gap-2 mb-8">
          <div className="flex items-center justify-center w-8 h-8 bg-blue-600 rounded-md">
            <span className="text-sm font-bold text-white">A</span>
          </div>
          <span className="text-xl font-bold text-gray-900">Компорт</span>
        </div>

        <h1 className="mb-2 text-3xl font-bold text-gray-900">Вход в систему</h1>
        <p className="mb-8 text-sm text-gray-500">
          Войдите, чтобы управлять командой, следить за турнирами и открывать новые возможности в Компорте.
        </p>

        {/* Блок вывода ошибки (если она есть) */}
        {error && (
          <div className="mb-4 p-3 text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg">
            {error}
          </div>
        )}

        {/* Форма */}
        <form className="flex flex-col gap-5" onSubmit={handleSubmit}>
          <div>
            <label className="block mb-2 text-sm font-medium text-gray-700">Email</label>
            <input 
              type="email" 
              placeholder="name@company.ru" 
              value={email} // Привязываем значение
              onChange={(e) => setEmail(e.target.value)} // Обновляем состояние при вводе
              required // Делаем поле обязательным
              className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
            />
          </div>
          <div>
            <label className="block mb-2 text-sm font-medium text-gray-700">Пароль</label>
            <input 
              type="password" 
              placeholder="••••••••" 
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
            />
          </div>

          <button 
            type="submit"
            disabled={loading} // Блокируем кнопку, пока идет запрос
            className={`w-full py-3 mt-2 font-medium text-white transition-colors rounded-lg ${
              loading ? 'bg-blue-400 cursor-not-allowed' : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            {loading ? 'Вход...' : 'Войти'} {/* Меняем текст кнопки */}
          </button>
        </form>

        <div className="flex flex-col items-center gap-4 mt-6 text-sm">
          <Link to="/forgot-password" className="font-medium text-blue-600 hover:underline">
            Забыли пароль?
          </Link>
          <div className="text-gray-500">
            Нет аккаунта? <Link to="/register" className="font-medium text-blue-600 hover:underline">Зарегистрироваться</Link>
          </div>
        </div>

      </div>
    </div>
  );
}