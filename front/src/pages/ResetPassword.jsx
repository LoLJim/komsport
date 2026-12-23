import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { resetPassword } from '../api';
import PasswordField from '../components/PasswordField';
import { validatePassword } from '../utils/passwordUtils';


export default function ResetPassword() {
  const { token } = useParams();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    const passwordError = validatePassword(password, { confirm });
    if (passwordError) return setError(passwordError);

    setLoading(true);
    try {
      const data = await resetPassword(token, password);
      // На странице входа покажется зеленое уведомление
      navigate('/login', { replace: true, state: { message: data.message } });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };
  return (
    <div className="flex items-center justify-center min-h-[80vh] bg-gray-50 px-4">
      <div className="w-full max-w-md p-8 bg-white border border-gray-100 rounded-2xl shadow-sm">
        <h2 className="mb-6 text-2xl font-bold text-gray-900">Новый пароль</h2>

        {error && (
          <div className="mb-4 p-3 text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg">
            {error}{' '}
            <Link to="/forgot-password" className="font-medium underline">Запросить новую ссылку</Link>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <PasswordField label="Новый пароль" value={password} onChange={(e) => setPassword(e.target.value)} showRules />
          <PasswordField label="Повторите пароль" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          <button
            type="submit"
            disabled={loading}
            className={`w-full py-3 mt-2 font-medium text-white rounded-lg ${loading ? 'bg-blue-400' : 'bg-blue-600 hover:bg-blue-700'}`}
          >
            {loading ? 'Сохранение...' : 'Сохранить пароль'}
          </button>
        </form>
      </div>
    </div>
  );
}
