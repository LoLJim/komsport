import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { register } from '../api'; // Импортируем метод API

export default function Register() {
  // 1. Состояния для всех полей формы
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [role, setRole] = useState('Участник'); // По умолчанию
  const [agreeTerms, setAgreeTerms] = useState(false);

  // Состояния для UI
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  // 2. Обработчик отправки формы
  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    // Валидация на клиенте (чтобы не гонять запросы зря)
    if (password !== confirmPassword) {
      return setError('Пароли не совпадают');
    }
    if (!agreeTerms) {
      return setError('Необходимо согласиться с правилами');
    }

    setLoading(true);

    try {
      // Отправляем данные на бэкенд
      await register({ 
        firstName, 
        lastName, 
        email, 
        password, 
        role // Теперь здесь будет 'Участник', 'Судья' или 'Тренер'
      });
      
      // Если регистрация успешна, перекидываем на страницу входа
      alert('Регистрация прошла успешно! Теперь вы можете войти.');
      navigate('/login');
      
    } catch (err) {
      // Если бэкенд вернул ошибку (например, email уже занят)
      setError(err.message || 'Ошибка при регистрации');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex items-center justify-center min-h-screen bg-gray-50 px-4 py-12 relative">
      
      <Link 
        to="/" 
        className="absolute top-6 right-6 text-2xl text-gray-400 hover:text-gray-700 transition-colors z-10"
        title="Вернуться на главную"
      >
        ✕
      </Link>

      <div className="w-full max-w-md p-8 bg-white border border-gray-100 rounded-2xl shadow-sm relative">
        
        <div className="flex items-center gap-2 mb-8">
          <div className="flex items-center justify-center w-8 h-8 bg-blue-600 rounded-md">
            <span className="text-sm font-bold text-white">A</span>
          </div>
          <span className="text-xl font-bold text-gray-900">Компорт</span>
        </div>

        <h1 className="mb-2 text-3xl font-bold text-gray-900">Регистрация в системе</h1>
        <p className="mb-6 text-sm text-gray-500">
          Создайте аккаунт, чтобы участвовать в турнирах, управлять командой и открывать новые возможности в Компорте.
        </p>

        {/* Блок вывода ошибок */}
        {error && (
          <div className="mb-4 p-3 text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg">
            {error}
          </div>
        )}

        <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
          
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block mb-1.5 text-sm font-medium text-gray-700">Имя</label>
              <input 
                type="text" 
                placeholder="Введите имя" 
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                required
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all" 
              />
            </div>
            <div>
              <label className="block mb-1.5 text-sm font-medium text-gray-700">Фамилия</label>
              <input 
                type="text" 
                placeholder="Введите фамилию" 
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                required
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all" 
              />
            </div>
          </div>

          <div>
            <label className="block mb-1.5 text-sm font-medium text-gray-700">Email</label>
            <input 
              type="email" 
              placeholder="name@company.ru" 
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all" 
            />
          </div>

          <div>
            <label className="block mb-1.5 text-sm font-medium text-gray-700">Пароль</label>
            <input 
              type="password" 
              placeholder="••••••••" 
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all" 
            />
          </div>

          <div>
            <label className="block mb-1.5 text-sm font-medium text-gray-700">Подтвердите пароль</label>
            <input 
              type="password" 
              placeholder="••••••••" 
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all" 
            />
          </div>

          <div>
            <label className="block mb-1.5 text-sm font-medium text-gray-700">Роль</label>
            {/* ИЗМЕНЕНО: Значения value теперь на русском, как в базе данных */}
            <select 
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all appearance-none"
            >
              <option value="Участник">Участник</option>
              <option value="Тренер">Тренер (Капитан команды)</option>
              <option value="Судья">Судья</option>
            </select>
          </div>

          <div className="flex items-start gap-3 mt-2">
            <input 
              type="checkbox" 
              id="terms" 
              checked={agreeTerms}
              onChange={(e) => setAgreeTerms(e.target.checked)}
              className="mt-1 w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500 cursor-pointer" 
            />
            <label htmlFor="terms" className="text-xs text-gray-500 leading-relaxed cursor-pointer">
              Согласен с правилами использования системы и обработкой персональных данных.
            </label>
          </div>

          <button 
            type="submit"
            disabled={loading}
            className={`w-full py-3 mt-2 font-medium text-white transition-colors rounded-lg ${
              loading ? 'bg-blue-400 cursor-not-allowed' : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            {loading ? 'Регистрация...' : 'Зарегистрироваться'}
          </button>
        </form>

        <div className="text-center mt-6 text-sm">
          <Link to="/login" className="font-medium text-blue-600 hover:underline">
            Войти в систему
          </Link>
        </div>

      </div>
    </div>
  );
}