// Правила пароля. Должны совпадать с validatePassword в back/routes.js
export const PASSWORD_RULES = [
  { id: 'length', label: 'Не короче 8 символов', test: (p) => p.length >= 8 },
  { id: 'letter', label: 'Хотя бы одна буква', test: (p) => /\p{L}/u.test(p) },
  { id: 'digit', label: 'Хотя бы одна цифра', test: (p) => /\d/.test(p) },
];

// bcrypt учитывает только первые 72 байта
const byteLength = (p) => new TextEncoder().encode(p).length;

// Текст первой ошибки или null
export const validatePassword = (password, { email = '', confirm, current } = {}) => {
  const failed = PASSWORD_RULES.find(rule => !rule.test(password));
  if (failed) return `Пароль: ${failed.label.toLowerCase()}`;
  if (byteLength(password) > 72) return 'Пароль слишком длинный';
  if (email && password.toLowerCase() === email.trim().toLowerCase()) return 'Пароль не должен совпадать с email';
  if (current !== undefined && password === current) return 'Новый пароль должен отличаться от текущего';
  if (confirm !== undefined && password !== confirm) return 'Пароли не совпадают';
  return null;
};
