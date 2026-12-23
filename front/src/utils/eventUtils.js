// =====================================================================
// ОБЩИЕ ФУНКЦИИ ДЛЯ СОРЕВНОВАНИЙ
// Один формат данных для всех страниц: главная, мероприятия, таблицы, админка
// =====================================================================

// Сегодняшняя дата в формате YYYY-MM-DD (по местному времени, а не UTC)
import { uploadUrl } from './uploadUtils';
const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// "2027-02-14" -> "14.02.2027"
// Разбираем строку вручную: new Date("2027-02-14") считается в UTC и может сдвинуть день
export const formatDate = (isoDate) => {
  if (!isoDate) return 'Дата уточняется';
  const [year, month, day] = isoDate.split('-');
  return `${day}.${month}.${year}`;
};

// Цвет бейджа статуса соревнования
export const getEventStatusColor = (status) => {
  if (status === 'Регистрация') return 'bg-blue-50 text-blue-600';
  if (status === 'Идет') return 'bg-orange-50 text-orange-600';
  if (status === 'Завершен') return 'bg-gray-100 text-gray-600';
  if (status === 'Черновик') return 'bg-yellow-50 text-yellow-700';
  if (status === 'Отменен') return 'bg-red-50 text-red-600';
  return 'bg-gray-100 text-gray-600';
};

// Преобразует соревнование из API (/events) в формат для карточек и модалок
export const formatEvent = (e) => {
  const isTeam = e.Формат_участия === 'Командный';
  const categories = e.Категории || [];

  return {
    id: e.id_Соревнования,
    title: e.Название,
    description: e.Описание || '',
    sport: e.Вид_спорта?.Название_вида || 'Не указан',
    sportId: e.id_Вида_Спорта,
    type: e.Тип_соревнования?.Название_типа || null,
    typeId: e.id_Типа_Соревнования,
    status: e.Статус || 'Регистрация',
    format: e.Формат_участия || 'Индивидуальный',
    isTeam,
    startDate: e.Дата_проведения,
    endDate: e.Дата_проведения,
    time: e.Время_проведения ? e.Время_проведения.slice(0, 5) : '', // "12:00:00" -> "12:00"
    deadline: e.Крайний_срок_записи || null,
    address: e.Адрес || '', // "сырое" значение — для формы редактирования
    location: e.Адрес || e.Место_проведения || 'Место уточняется', // для отображения
    // Для командных соревнований считаем команды, для индивидуальных — участников
    registered: (isTeam ? e.registeredTeams : e.registeredCount) || 0,
    maxParticipants: e.Макс_участников || 0,
    ageLimit: e.Ограничение_по_возрасту || null,
    categories: categories.map(c => c.Название),
    inclusive: categories.some(c => c.Группа_инвалидности),
    judgeId: e.id_Судьи,
    imagePath: e.Изображение || null,
    image: uploadUrl(e.Изображение)
  };
};

// Почему нельзя подать заявку (null — можно)
export const getRegistrationClosedReason = (event) => {
  if (event.status === 'Черновик') return 'Соревнование еще не опубликовано';
  if (event.status === 'Отменен') return 'Соревнование отменено';
  if (event.status === 'Завершен') return 'Соревнование завершено';
  if (event.status === 'Идет') return 'Соревнование уже идет';
  // Строки YYYY-MM-DD можно сравнивать напрямую
  if (event.deadline && event.deadline < todayISO()) return `Прием заявок закончился ${formatDate(event.deadline)}`;
  if (event.maxParticipants && event.registered >= event.maxParticipants) return 'Свободных мест нет';
  return null;
};


// Цвет бейджа статуса заявки
export const getApplicationStatusColor = (status) => {
  if (status === 'Одобрена') return 'bg-green-50 text-green-700';
  if (status === 'Отклонена') return 'bg-red-50 text-red-600';
  return 'bg-yellow-50 text-yellow-700'; // Подана
};

// Полных лет на сегодня по дате рождения YYYY-MM-DD
export const calcAge = (birthDate) => {
  if (!birthDate) return '';
  const [by, bm, bd] = birthDate.split('-').map(Number);
  const now = new Date();
  let age = now.getFullYear() - by;
  if (now.getMonth() + 1 < bm || (now.getMonth() + 1 === bm && now.getDate() < bd)) age--;
  return age;
};

// Краткое описание условий категории: "Ж, 18–35 лет, до 60 кг"
export const describeCategory = (c) => {
  const parts = [];
  if (c.Пол) parts.push(c.Пол === 'Мужской' ? 'М' : 'Ж');
  if (c.Возраст_от != null || c.Возраст_до != null) {
    parts.push(c.Возраст_до != null ? `${c.Возраст_от ?? 0}–${c.Возраст_до} лет` : `${c.Возраст_от}+ лет`);
  }
  if (c.Вес_от != null || c.Вес_до != null) {
    parts.push(c.Вес_до != null ? `${c.Вес_от ? `${c.Вес_от}–` : 'до '}${c.Вес_до} кг` : `от ${c.Вес_от} кг`);
  }
  if (c.Группа_инвалидности) parts.push(`инвалидность: ${c.Группа_инвалидности}`);
  return parts.length ? parts.join(', ') : 'без ограничений';
};
