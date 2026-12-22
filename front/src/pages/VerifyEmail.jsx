import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { verifyEmail } from '../api';
import { getHomeByRole } from '../utils/authUtils';

export default function VerifyEmail() {
  const { token } = useParams();
  const [state, setState] = useState({ status: 'loading', user: null, error: null });

  // В режиме разработки React (StrictMode) запускает эффект дважды.
  // Токен одноразовый: второй запрос получил бы "ссылка недействительна" и затер бы успех
  const requested = useRef(false);

  useEffect(() => {
    if (requested.current) return;
    requested.current = true;

    verifyEmail(token)
      .then(data => setState({ status: 'success', user: data.user, error: null }))
      .catch(err => setState({ status: 'error', user: null, error: err.message }));
  }, [token]);

  return (
    <div className="flex items-center justify-center min-h-[80vh] bg-gray-50 px-4">
      <div className="w-full max-w-md p-8 bg-white border border-gray-100 rounded-2xl shadow-sm text-center">
        {state.status === 'loading' && <p className="text-gray-500">Подтверждаем email...</p>}

        {state.status === 'success' && (
          <>
            <div className="text-5xl mb-4">✅</div>
            <h2 className="mb-3 text-2xl font-bold text-gray-900">Email подтвержден</h2>
            {state.user ? (
              <>
                <p className="mb-6 text-sm text-gray-500">Регистрация завершена, вы вошли в систему.</p>
                <Link to={getHomeByRole(state.user.Роль)} className="inline-block px-6 py-2.5 font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700">
                  Перейти в личный кабинет
                </Link>
              </>
            ) : (
              <p className="text-sm text-gray-500">Учетная запись неактивна. Обратитесь к администратору.</p>
            )}
          </>
        )}

        {state.status === 'error' && (
          <>
            <div className="text-5xl mb-4">⚠️</div>
            <h2 className="mb-3 text-2xl font-bold text-gray-900">Не удалось подтвердить</h2>
            <p className="mb-6 text-sm text-gray-500">{state.error}</p>
            <Link to="/login" className="font-medium text-blue-600 hover:underline">Перейти ко входу</Link>
          </>
        )}
      </div>
    </div>
  );
}
