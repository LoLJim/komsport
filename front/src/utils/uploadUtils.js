export const MAX_IMAGE_MB = 5;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

// Путь из БД ("avatars/<uuid>.jpg") -> адрес картинки
export const uploadUrl = (path) => (path ? `/api/uploads/${path}` : '');

// Быстрая проверка до отправки (сервер все равно проверит содержимое файла)
export const validateImageFile = (file) => {
  if (!file) return 'Файл не выбран';
  if (!ALLOWED_TYPES.includes(file.type)) return 'Поддерживаются только JPG, PNG и WebP';
  if (file.size > MAX_IMAGE_MB * 1024 * 1024) return `Файл больше ${MAX_IMAGE_MB} МБ`;
  return null;
};
