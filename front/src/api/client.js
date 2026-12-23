const BASE_URL = '/api';

export const apiRequest = async (endpoint, options = {}) => {
  // Отделяем headers, чтобы ...restOptions не затер Content-Type
  const { headers, ...restOptions } = options;

  const isFormData = restOptions.body instanceof FormData;
  
  const response = await fetch(`${BASE_URL}${endpoint}`, {
    credentials: 'include', // <--- ВАЖНО: отправляем куки с сессией
    ...restOptions,
    headers: {
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      ...headers,
    },
  });

  // Сервер может вернуть не JSON (502 от прокси, HTML-страница ошибки, пустой ответ)
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!response.ok) {
    const error = new Error(data?.error || `Ошибка сервера (${response.status})`);
    error.status = response.status; // 401 — не авторизован, 403 — нет прав, 404 — не найдено
    error.code = data?.code; // машинный код ошибки, например EMAIL_NOT_VERIFIED
    throw error;
  }

  return data;
};


// Скачивание файла (PDF, Excel) с проверкой ошибок.
// Имя файла берется из заголовка Content-Disposition
export const downloadFile = async (endpoint, fallbackName = 'document') => {
  const response = await fetch(`${BASE_URL}${endpoint}`, { credentials: 'include' });

  if (!response.ok) {
    let message = null;
    try {
      message = (await response.json()).error;
    } catch {
      message = null;
    }
    const error = new Error(message || `Ошибка сервера (${response.status})`);
    error.status = response.status;
    throw error;
  }

  const disposition = response.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  const name = match ? decodeURIComponent(match[1]) : fallbackName;

  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
