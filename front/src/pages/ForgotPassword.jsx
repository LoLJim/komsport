import { useState } from 'react';
import { Link } from 'react-router-dom';
import { forgotPassword } from '../api';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [sentMessage, setSentMessage] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const data = await forgotPassword(email);
      setSentMessage(data.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex items-center justify-center min-h-[80vh] bg-gray-50 px-4">
      <div className="w-full max-w-md p-8 bg-white border border-gray-100 rounded-2xl shadow-sm">
        <h2 className="mb-2 text-2xl font-bold text-gray-900">Восстановление пароля</h2>

        {sentMessage ? (
          <>
            <p className="mb-6 text-sm text-gray-500">{sentMessage} Ссылка действует 1 час.</p>
            <Link to="/login" className="font-medium text-blue-600 hover:underline">Вернуться ко входу</Link>
          </>
        ) : (
          <>
            <p className="mb-6 text-sm text-gray-500">Укажите email, указанный при регистрации. Мы отправим ссылку для смены пароля.</p>

            {error && <div className="mb-4 p-3 text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg">{error}</div>}

            <form onSubmit={handleSubmit} className="flex flex-col gap-4">
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
                placeholder="name@company.ru"
                className="w-full px-4 py-2.5 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="submit"
                disabled={loading}
                className={`w-full py-3 font-medium text-white rounded-lg ${loading ? 'bg-blue-400' : 'bg-blue-600 hover:bg-blue-700'}`}
              >
                {loading ? 'Отправка...' : 'Отправить ссылку'}
              </button>
            </form>

            <div className="mt-6 text-center text-sm">
              <Link to="/login" className="font-medium text-blue-600 hover:underline">Вернуться ко входу</Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
