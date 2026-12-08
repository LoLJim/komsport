const BASE_URL = '/api'; // Nginx автоматически перенаправит этот запрос на бэкенд

// Универсальная функция для запросов
export const apiRequest = async (endpoint, options = {}) => {
  const response = await fetch(`${BASE_URL}${endpoint}`, {
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
    ...options,
  });

  const data = await response.json();

  if (!response.ok) {
    // Если бэкенд вернул ошибку (401, 500 и т.д.), выбрасываем её
    throw new Error(data.error || 'Что-то пошло не так');
  }

  return data;
};