import { apiRequest } from './client';

// =====================================================================
// 1. АВТОРИЗАЦИЯ И РЕГИСТРАЦИЯ
// =====================================================================

/**
 * Вход в систему
 * @param {string} email - Email пользователя
 * @param {string} password - Пароль
 * @returns {Promise<Object>} Объект с сообщением и данными пользователя
 */
export const login = async (email, password) => {
  return apiRequest('/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
};

/**
 * Регистрация нового пользователя
 * @param {Object} userData - Данные для регистрации
 * @param {string} userData.firstName - Имя
 * @param {string} userData.lastName - Фамилия
 * @param {string} userData.email - Email
 * @param {string} userData.password - Пароль
 * @param {string} userData.role - Роль (Участник, Судья, Тренер)
 * @returns {Promise<Object>} Объект с сообщением и созданным пользователем
 */
export const register = async (userData) => {
  return apiRequest('/register', {
    method: 'POST',
    body: JSON.stringify(userData),
  });
};

// =====================================================================
// 2. МЕРОПРИЯТИЯ (Соревнования)
// =====================================================================

/**
 * Получить список ближайших мероприятий
 * @returns {Promise<Array>} Массив соревнований
 */
export const getEvents = async () => {
  return apiRequest('/events', {
    method: 'GET',
  });
};

// =====================================================================
// 3. ЛИЧНЫЙ КАБИНЕТ
// =====================================================================

/**
 * Получить профиль участника по ID пользователя
 * @param {number|string} userId - ID пользователя
 * @returns {Promise<Object>} Данные профиля (Пользователь + Участник)
 */
export const getProfile = async (userId) => {
  return apiRequest(`/profile/${userId}`, {
    method: 'GET',
  });
};

// =====================================================================
// 4. КОМАНДЫ
// =====================================================================

/**
 * Получить информацию о команде по ID
 * @param {number|string} teamId - ID команды
 * @returns {Promise<Object>} Данные команды
 */
export const getTeam = async (teamId) => {
  return apiRequest(`/teams/${teamId}`, {
    method: 'GET',
  });
};

// =====================================================================
// 5. АДМИН-ПАНЕЛЬ
// =====================================================================

/**
 * Создать новый турнир (только для администратора)
 * @param {Object} tournamentData - Данные турнира
 * @param {string} tournamentData.title - Название турнира
 * @param {string} tournamentData.date - Дата проведения (YYYY-MM-DD)
 * @param {string} tournamentData.address - Адрес
 * @param {number} tournamentData.maxParticipants - Макс. кол-во участников
 * @param {number} tournamentData.judgeId - ID судьи
 * @param {number} tournamentData.sportTypeId - ID вида спорта
 * @returns {Promise<Object>} Созданный турнир
 */
export const createTournament = async (tournamentData) => {
  return apiRequest('/admin/tournaments', {
    method: 'POST',
    body: JSON.stringify(tournamentData),
  });
};

// =====================================================================
// 6. ТУРНИРНЫЕ ТАБЛИЦЫ И СЕТКИ
// =====================================================================

/**
 * Получить турнирную таблицу (позиции команд)
 * @param {number|string} tournamentId - ID соревнования
 * @returns {Promise<Array>} Массив с очками и местами команд
 */
export const getStandings = async (tournamentId) => {
  return apiRequest(`/tournaments/${tournamentId}/standings`, {
    method: 'GET',
  });
};

/**
 * Получить сетку плей-офф (этапы соревнования)
 * @param {number|string} tournamentId - ID соревнования
 * @returns {Promise<Array>} Массив этапов (1/4, 1/2, финал)
 */
export const getBracket = async (tournamentId) => {
  return apiRequest(`/tournaments/${tournamentId}/bracket`, {
    method: 'GET',
  });
};