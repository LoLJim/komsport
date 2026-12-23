import { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { login } from '../api'; // <-- Наш API
import ResendVerificationButton from '../components/ResendVerificationButton';
import { getHomeByRole } from '../utils/authUtils';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [unverifiedEmail, setUnverifiedEmail] = useState(null); // для кнопки повторной отправки
  const navigate = useNavigate();
  const location = useLocation();
  const notice = location.state?.message; // сообщение с другой страницы (например, после смены пароля)

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setUnverifiedEmail(null);
    setLoading(true);

    try {
      const response = await login(email, password);
      
      // Распределение по ролям
      navigate(location.state?.from || getHomeByRole(response.user.Роль), { replace: true });
    } catch (err) {
      setError(err.message);
      if (err.code === 'EMAIL_NOT_VERIFIED') setUnverifiedEmail(email);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex items-center justify-center min-h-screen bg-gray-50 px-4 py-12 relative">
      <Link to="/" className="absolute top-6 right-6 text-2xl text-gray-400 hover:text-gray-700 transition-colors" title="Вернуться на главную">✕</Link>
      <div className="w-full max-w-md p-8 bg-white border border-gray-100 rounded-2xl shadow-sm">
        <div className="flex items-center gap-2 mb-8">
          <div className="flex items-center justify-center w-8 h-8 bg-blue-600 rounded-md"><span className="text-sm font-bold text-white">A</span></div>
          <span className="text-xl font-bold text-gray-900">Комспорт</span>
        </div>
        <h1 className="mb-2 text-3xl font-bold text-gray-900">Вход в систему</h1>
        <p className="mb-8 text-sm text-gray-500">Войдите, чтобы управлять командой, следить за турнирами и открывать новые возможности.</p>

        {notice && !error && <div className="mb-4 p-3 text-sm text-green-700 bg-green-50 border border-green-200 rounded-lg">{notice}</div>}

        {error && (
          <div className="mb-4 p-3 text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg">
            {error}
            {unverifiedEmail && <div className="mt-2"><ResendVerificationButton email={unverifiedEmail} /></div>}
          </div>
        )}

        <form className="flex flex-col gap-5" onSubmit={handleSubmit}>
          <div>
            <label className="block mb-2 text-sm font-medium text-gray-700">Email</label>
            <input 
              type="email" 
              placeholder="name@company.ru" 
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
              className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" 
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
              autoComplete="current-password"
              className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" 
            />
          </div>
          <button 
            type="submit"
            disabled={loading}
            className={`w-full py-3 mt-2 font-medium text-white transition-colors rounded-lg ${loading ? 'bg-blue-400' : 'bg-blue-600 hover:bg-blue-700'}`}
          >
            {loading ? 'Вход...' : 'Войти'}
          </button>
        </form>

        <div className="flex flex-col items-center gap-4 mt-6 text-sm">
          <Link to="/forgot-password" className="font-medium text-blue-600 hover:underline">Забыли пароль?</Link>
          <div className="text-gray-500">Нет аккаунта? <Link to="/register" className="font-medium text-blue-600 hover:underline">Зарегистрироваться</Link></div>
        </div>
      </div>
    </div>
  );
}
