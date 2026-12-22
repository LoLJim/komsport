import { useState } from 'react';
import { Link } from 'react-router-dom';
import { register } from '../api'; // <-- Наш API
import ResendVerificationButton from '../components/ResendVerificationButton';

export default function Register() {
  const [formData, setFormData] = useState({
    firstName: '', lastName: '', email: '', password: '', confirmPassword: '', role: 'Участник'
  });
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [sentTo, setSentTo] = useState(null); // email, на который отправлено письмо

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (formData.password !== formData.confirmPassword) return setError('Пароли не совпадают');
    if (!agreeTerms) return setError('Необходимо согласиться с правилами');

    setLoading(true);
    try {
      const response = await register({
        firstName: formData.firstName,
        lastName: formData.lastName,
        email: formData.email,
        password: formData.password,
        role: formData.role
      });
      
      // Вход — только после подтверждения email
      setSentTo(response.email);

    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Экран после успешной регистрации
  if (sentTo) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50 px-4 py-12">
        <div className="w-full max-w-md p-8 bg-white border border-gray-100 rounded-2xl shadow-sm text-center">
          <div className="text-5xl mb-4">📧</div>
          <h1 className="mb-3 text-2xl font-bold text-gray-900">Проверьте почту</h1>
          <p className="mb-6 text-sm text-gray-500">
            Мы отправили письмо на <span className="font-medium text-gray-900">{sentTo}</span>.
            Перейдите по ссылке из письма, чтобы завершить регистрацию. Ссылка действует 24 часа.
          </p>
          <p className="mb-6 text-xs text-gray-400">Письма нет? Проверьте папку «Спам».</p>
          <div className="flex flex-col items-center gap-4">
            <ResendVerificationButton email={sentTo} />
            <Link to="/login" className="text-sm font-medium text-gray-600 hover:underline">Перейти ко входу</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-center min-h-screen bg-gray-50 px-4 py-12 relative">
      <Link to="/" className="absolute top-6 right-6 text-2xl text-gray-400 hover:text-gray-700 transition-colors z-10">✕</Link>
      <div className="w-full max-w-md p-8 bg-white border border-gray-100 rounded-2xl shadow-sm relative">
        <div className="flex items-center gap-2 mb-8">
          <div className="flex items-center justify-center w-8 h-8 bg-blue-600 rounded-md"><span className="text-sm font-bold text-white">A</span></div>
          <span className="text-xl font-bold text-gray-900">Комспорт</span>
        </div>
        <h1 className="mb-2 text-3xl font-bold text-gray-900">Регистрация в системе</h1>
        
        {error && <div className="mb-4 p-3 text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg">{error}</div>}

        <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block mb-1.5 text-sm font-medium text-gray-700">Имя</label>
              <input name="firstName" type="text" value={formData.firstName} onChange={handleChange} required placeholder="Введите имя" className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label className="block mb-1.5 text-sm font-medium text-gray-700">Фамилия</label>
              <input name="lastName" type="text" value={formData.lastName} onChange={handleChange} required placeholder="Введите фамилию" className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500" />
            </div>
          </div>
          <div>
            <label className="block mb-1.5 text-sm font-medium text-gray-700">Email</label>
            <input name="email" type="email" value={formData.email} onChange={handleChange} required placeholder="name@company.ru" className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500" />
          </div>
          <div>
            <label className="block mb-1.5 text-sm font-medium text-gray-700">Пароль</label>
            <input name="password" type="password" value={formData.password} onChange={handleChange} required minLength={6} autoComplete="new-password" placeholder="Не короче 6 символов" className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500" />
          </div>
          <div>
            <label className="block mb-1.5 text-sm font-medium text-gray-700">Подтвердите пароль</label>
            <input name="confirmPassword" type="password" value={formData.confirmPassword} onChange={handleChange} required minLength={6} autoComplete="new-password" placeholder="••••••••" className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500" />
          </div>
          <div>
            <label className="block mb-1.5 text-sm font-medium text-gray-700">Роль</label>
            <select name="role" value={formData.role} onChange={handleChange} className="w-full px-3 py-2 bg-white border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 appearance-none">
              <option value="Участник">Участник</option>
              <option value="Тренер">Тренер (Капитан команды)</option>
            </select>
          </div>
          <div className="flex items-start gap-3 mt-2">
            <input type="checkbox" id="terms" checked={agreeTerms} onChange={(e) => setAgreeTerms(e.target.checked)} className="mt-1 w-4 h-4 text-blue-600 rounded" />
            <label htmlFor="terms" className="text-xs text-gray-500 leading-relaxed cursor-pointer">Согласен с правилами использования системы и обработкой данных.</label>
          </div>
          <button type="submit" disabled={loading} className={`w-full py-3 mt-2 font-medium text-white rounded-lg ${loading ? 'bg-blue-400' : 'bg-blue-600 hover:bg-blue-700'}`}>
            {loading ? 'Регистрация...' : 'Зарегистрироваться'}
          </button>
        </form>

        <div className="mt-6 text-center text-sm text-gray-500">
          Уже есть аккаунт? <Link to="/login" className="font-medium text-blue-600 hover:underline">Войти</Link>
        </div>
      </div>
    </div>
  );
}
