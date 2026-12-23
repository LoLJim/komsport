import { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { getMe } from '../api';
import { getHomeByRole } from '../utils/authUtils';

// Пускает на страницу только вошедших пользователей с нужной ролью.
// Гостя отправляет на вход (и возвращает обратно после входа), чужую роль — в ее кабинет
export default function ProtectedRoute({ roles, children }) {
  const location = useLocation();
  const [state, setState] = useState({ loading: true, user: null });

  useEffect(() => {
    let active = true;
    getMe()
      .then(user => active && setState({ loading: false, user }))
      .catch(() => active && setState({ loading: false, user: null }));
    return () => { active = false; };
  }, [location.pathname]);

  if (state.loading) {
    return <div className="flex items-center justify-center min-h-screen text-gray-500">Проверка доступа...</div>;
  }
  if (!state.user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  if (roles && !roles.includes(state.user.Роль)) {
    return <Navigate to={getHomeByRole(state.user.Роль)} replace />;
  }
  return children;
}
