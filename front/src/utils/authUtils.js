// Куда вести пользователя после входа, в зависимости от роли
export const getHomeByRole = (role) => {
  if (role === 'Администратор') return '/admin';
  if (role === 'Судья') return '/judge';
  return '/profile';
};
