import { apiRequest, downloadFile } from './client';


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
 * @param {string} userData.password - Пароль (не короче 6 символов)
 * @param {string} userData.role - Роль (Участник, Тренер). Судей назначает администратор
 * @returns {Promise<Object>} { message, email } — вход выполняется после подтверждения email
 */
export const register = async (userData) => {
  return apiRequest('/register', {
    method: 'POST',
    body: JSON.stringify(userData),
  });
};

/**
 * Подтверждение email по токену из письма.
 * При успехе сервер сразу создает сессию
 * @param {string} token - Токен из ссылки
 * @returns {Promise<Object>} { message, user } (user = null, если вход невозможен)
 */
export const verifyEmail = async (token) => {
  return apiRequest('/verify-email', {
    method: 'POST',
    body: JSON.stringify({ token }),
  });
};

/**
 * Повторная отправка письма подтверждения
 * @param {string} email - Email пользователя
 */
export const resendVerification = async (email) => {
  return apiRequest('/resend-verification', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
};

/**
 * Запрос ссылки для сброса пароля
 * @param {string} email - Email пользователя
 */
export const forgotPassword = async (email) => {
  return apiRequest('/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
};

/**
 * Установка нового пароля по токену из письма
 * @param {string} token - Токен из ссылки
 * @param {string} password - Новый пароль
 */
export const resetPassword = async (token, password) => {
  return apiRequest('/reset-password', {
    method: 'POST',
    body: JSON.stringify({ token, password }),
  });
};

/**
 * Смена пароля в личном кабинете
 * @param {string} currentPassword - Текущий пароль
 * @param {string} newPassword - Новый пароль
 */
export const changePassword = async (currentPassword, newPassword) => {
  return apiRequest('/me/password', {
    method: 'PUT',
    body: JSON.stringify({ currentPassword, newPassword }),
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

// --- СПРАВОЧНИКИ ---
export const getSports = async () => {
  return apiRequest('/sports', { method: 'GET' });
};

export const getCompetitionTypes = async () => {
  return apiRequest('/competition-types', { method: 'GET' });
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
 * @param {number} tournamentData.competitionTypeId - ID типа соревнования
 * @param {string} tournamentData.format - Формат участия (Индивидуальный, Командный)
 * @param {string} tournamentData.status - Статус (Черновик, Регистрация, Идет, Завершен, Отменен)
 * @param {string} tournamentData.time - Время начала (HH:MM)
 * @param {string} tournamentData.deadline - Крайний срок записи (YYYY-MM-DD)
 * @param {string} tournamentData.description - Описание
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
* @returns {Promise<Object>} { system, resultType, isTeam, categories, teams, participants }
 */
export const getStandings = async (tournamentId) => {
  return apiRequest(`/tournaments/${tournamentId}/standings`, {
    method: 'GET',
  });
};

/**
 * Получить сетку плей-офф (этапы соревнования)
 * @returns {Promise<Object>} { system, isTeam, roots } — дерево этапов с матчами
 */
export const getBracket = async (tournamentId) => {
  return apiRequest(`/tournaments/${tournamentId}/bracket`, {
    method: 'GET',
  });
};


// --- ДОПОЛНИТЕЛЬНЫЕ МЕТОДЫ ДЛЯ АДМИНА ---

export const deleteTournament = async (id) => {
  return apiRequest(`/admin/tournaments/${id}`, { method: 'DELETE' });
};

export const updateTournament = async (id, data) => {
  return apiRequest(`/admin/tournaments/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
};

export const getUsers = async () => {
  return apiRequest('/admin/users', { method: 'GET' });
};

export const getJudges = async () => {
  return apiRequest('/admin/judges', { method: 'GET' });
};

export const getAllTeams = async () => {
  return apiRequest('/teams', { method: 'GET' });
};

// --- ДЛЯ ПРОФИЛЯ ---

export const updateProfile = async (userId, data) => {
  return apiRequest(`/profile/${userId}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
};

// --- ДЛЯ СУДЬИ ---

export const getJudgeMatches = async (judgeId) => {
  return apiRequest(`/judge/${judgeId}/matches`, { method: 'GET' });
};


// --- ЗАПИСЬ НА ТУРНИР ---
// Пользователь определяется по сессии на сервере, userId передавать не нужно
export const registerForTournament = async (tournamentId) => {
  return apiRequest(`/tournaments/${tournamentId}/register`, {
    method: 'POST',
  });
};

// =====================================================================
// 7. ПРИЕМ ЗАЯВОК
// =====================================================================

/**
 * Категории зачета соревнования
 * @param {number|string} tournamentId - ID соревнования
 */
export const getCategories = async (tournamentId) => {
  return apiRequest(`/tournaments/${tournamentId}/categories`, { method: 'GET' });
};

/**
 * Отозвать личную заявку
 * @param {number|string} tournamentId - ID соревнования
 */
export const withdrawFromTournament = async (tournamentId) => {
  return apiRequest(`/tournaments/${tournamentId}/register`, { method: 'DELETE' });
};

/**
 * Заявка команды (подает тренер или капитан)
 * @param {number|string} tournamentId - ID соревнования
 * @param {number} teamId - ID команды
 */
export const registerTeamForTournament = async (tournamentId, teamId) => {
  return apiRequest(`/tournaments/${tournamentId}/register-team`, {
    method: 'POST',
    body: JSON.stringify({ teamId }),
  });
};

/**
 * Отозвать заявку команды
 * @param {number|string} tournamentId - ID соревнования
 * @param {number} teamId - ID команды
 */
export const withdrawTeamFromTournament = async (tournamentId, teamId) => {
  return apiRequest(`/tournaments/${tournamentId}/register-team/${teamId}`, { method: 'DELETE' });
};

/**
 * Мои заявки: { participant: [...], teams: [...] }
 */
export const getMyApplications = async () => {
  return apiRequest('/me/applications', { method: 'GET' });
};

/**
 * Команды, которыми управляет текущий пользователь (тренер или капитан)
 */
export const getMyTeams = async () => {
  return apiRequest('/me/teams', { method: 'GET' });
};

// --- ЗАЯВКИ И КАТЕГОРИИ (АДМИН) ---

export const getTournamentApplications = async (tournamentId) => {
  return apiRequest(`/admin/tournaments/${tournamentId}/applications`, { method: 'GET' });
};

/**
 * @param {Object} data - { status?: 'Подана'|'Одобрена'|'Отклонена', categoryId?: number|null }
 */
export const updateParticipantApplication = async (tournamentId, participantId, data) => {
  return apiRequest(`/admin/tournaments/${tournamentId}/applications/participants/${participantId}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
};

export const updateTeamApplication = async (tournamentId, teamId, data) => {
  return apiRequest(`/admin/tournaments/${tournamentId}/applications/teams/${teamId}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
};

/**
 * @param {Object} data - { name, gender, ageFrom, ageTo, weightFrom, weightTo, disability }
 */
export const createCategory = async (tournamentId, data) => {
  return apiRequest(`/admin/tournaments/${tournamentId}/categories`, {
    method: 'POST',
    body: JSON.stringify(data),
  });
};

export const deleteCategory = async (categoryId) => {
  return apiRequest(`/admin/categories/${categoryId}`, { method: 'DELETE' });
};

export const reassignCategories = async (tournamentId) => {
  return apiRequest(`/admin/tournaments/${tournamentId}/categories/reassign`, { method: 'POST' });
};


export const getMe = async () => {
  return apiRequest('/me', { method: 'GET' });
};

export const logoutUser = async () => {
  return apiRequest('/logout', { method: 'POST' });
};

// --- ИНФОРМАЦИЯ О КОМАНДЕ (ДЕТАЛИ) ---
export const getTeamDetails = async (teamId) => {
  return apiRequest(`/teams/${teamId}/details`, { method: 'GET' });
};

// --- ИНФОРМАЦИЯ ОБ ИГРОКЕ ---
export const getPlayerDetails = async (playerId) => {
  return apiRequest(`/players/${playerId}`, { method: 'GET' });
};

// --- ПОЛУЧИТЬ ИНФОРМАЦИЮ О ТУРНИРЕ ---
export const getTournamentById = async (id) => {
  return apiRequest(`/tournaments/${id}`, { method: 'GET' });
};

// --- ИНФОРМАЦИЯ О РОЛИ ПОЛЬЗОВАТЕЛЯ ---
// export const getUserRoleInfo = async (userId) => {
//   return apiRequest(`/user/${userId}/role-info`, { method: 'GET' });
// };

export const getUserRoleInfo = async (userId) => {
  return apiRequest(`/user-role/${userId}`, { method: 'GET' });
};


export const updateMatchProtocol = async (matchId, data) => {
  return apiRequest(`/judge/matches/${matchId}/protocol`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
};

// --- УПРАВЛЕНИЕ ПОЛЬЗОВАТЕЛЯМИ (АДМИН) ---
export const updateUserStatus = async (userId, status) => {
  return apiRequest(`/admin/users/${userId}/status`, {
    method: 'PUT',
    body: JSON.stringify({ status }),
  });
};

export const adminVerifyEmail = async (userId) => {
  return apiRequest(`/admin/users/${userId}/verify-email`, { method: 'PUT' });
};

export const deleteUser = async (userId) => {
  return apiRequest(`/admin/users/${userId}`, { method: 'DELETE' });
};


/**
 * Изменить спортивный разряд участника (null — без разряда)
 */
export const updateUserRank = async (userId, rank) => {
  return apiRequest(`/admin/users/${userId}/rank`, {
    method: 'PUT',
    body: JSON.stringify({ rank }),
  });
};

/**
 * Назначить пользователя судьей
 * @param {Object} data - { sportId?: number, category?: string }
 */
export const makeJudge = async (userId, data = {}) => {
  return apiRequest(`/admin/users/${userId}/make-judge`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
};


// =====================================================================
// 8. ЗАЧЕТ, СЕТКА, РЕЗУЛЬТАТЫ
// =====================================================================

// --- АДМИН ---

export const getScoringInfo = async (tournamentId) => {
  return apiRequest(`/admin/tournaments/${tournamentId}/scoring`, { method: 'GET' });
};

export const generateBracket = async (tournamentId) => {
  return apiRequest(`/admin/tournaments/${tournamentId}/bracket/generate`, { method: 'POST' });
};

export const recalculateStandings = async (tournamentId) => {
  return apiRequest(`/admin/tournaments/${tournamentId}/recalculate`, { method: 'POST' });
};

/**
 * Завершить соревнование
 * @param {boolean} force - завершить, даже если остались несыгранные матчи
 */
export const finishTournament = async (tournamentId, force = false) => {
  return apiRequest(`/admin/tournaments/${tournamentId}/finish`, {
    method: 'POST',
    body: JSON.stringify({ force }),
  });
};

// --- СУДЬЯ ---

export const getJudgeScoringCompetitions = async () => {
  return apiRequest('/judge/scoring-competitions', { method: 'GET' });
};

export const getJudgeResults = async (tournamentId) => {
  return apiRequest(`/judge/tournaments/${tournamentId}/results`, { method: 'GET' });
};

/**
 * @param {Array<{participantId: number, result: string}>} results
 */
export const saveJudgeResults = async (tournamentId, results) => {
  return apiRequest(`/judge/tournaments/${tournamentId}/results`, {
    method: 'PUT',
    body: JSON.stringify({ results }),
  });
};


// =====================================================================
// 9. КОМАНДЫ, СОСТАВ, ПРИГЛАШЕНИЯ
// =====================================================================

// --- КОМАНДЫ (АДМИН) ---

export const getAdminTeams = async () => {
  return apiRequest('/admin/teams', { method: 'GET' });
};

export const getTrainers = async () => {
  return apiRequest('/admin/trainers', { method: 'GET' });
};

/**
 * Создать команду (администратор)
 * @param {Object} data - { name, sportId, trainerId?, description? }
 */
export const createTeam = async (data) => {
  return apiRequest('/admin/teams', { method: 'POST', body: JSON.stringify(data) });
};

/**
 * Назначить тренера команде (null — снять)
 */
export const assignTeamTrainer = async (teamId, trainerId) => {
  return apiRequest(`/admin/teams/${teamId}/trainer`, { method: 'PUT', body: JSON.stringify({ trainerId }) });
};

export const deleteTeam = async (teamId) => {
  return apiRequest(`/admin/teams/${teamId}`, { method: 'DELETE' });
};


/**
 * Изменить команду
 * @param {Object} data - { name?, description?, captainId? } (капитана меняет только тренер)
 */
export const updateTeam = async (teamId, data) => {
  return apiRequest(`/teams/${teamId}`, { method: 'PUT', body: JSON.stringify(data) });
};

export const updateTeamMember = async (teamId, participantId, role) => {
  return apiRequest(`/teams/${teamId}/members/${participantId}`, { method: 'PUT', body: JSON.stringify({ role }) });
};

/**
 * Исключить игрока или покинуть команду (если participantId — свой)
 */
export const removeTeamMember = async (teamId, participantId, reason = '') => {
  return apiRequest(`/teams/${teamId}/members/${participantId}`, { method: 'DELETE', body: JSON.stringify({ reason }) });
};

export const inviteToTeam = async (teamId, email) => {
  return apiRequest(`/teams/${teamId}/invitations`, { method: 'POST', body: JSON.stringify({ email }) });
};

export const requestToJoinTeam = async (teamId) => {
  return apiRequest(`/teams/${teamId}/join-requests`, { method: 'POST' });
};

/**
 * Приглашения и запросы: { incoming: [...], outgoing: [...] }
 */
export const getMyInvitations = async () => {
  return apiRequest('/me/invitations', { method: 'GET' });
};

export const respondToInvitation = async (invitationId, accept) => {
  return apiRequest(`/invitations/${invitationId}`, { method: 'PUT', body: JSON.stringify({ accept }) });
};

export const cancelInvitation = async (invitationId) => {
  return apiRequest(`/invitations/${invitationId}`, { method: 'DELETE' });
};

// --- ПРОФИЛЬ ТРЕНЕРА ---

export const getCoachProfile = async () => {
  return apiRequest('/me/coach', { method: 'GET' });
};

/**
 * @param {Object} data - { organization, experience, sportId }
 */
export const updateCoachProfile = async (data) => {
  return apiRequest('/me/coach', { method: 'PUT', body: JSON.stringify(data) });
};


/**
 * Таймер матча
 * @param {'start'|'pause'|'reset'} action
 * @returns {Promise<Object>} { message, timerSeconds, timerRunning, status }
 */
export const controlMatchTimer = async (matchId, action) => {
  return apiRequest(`/judge/matches/${matchId}/timer`, {
    method: 'PUT',
    body: JSON.stringify({ action }),
  });
};


// =====================================================================
// 10. ИЗОБРАЖЕНИЯ
// =====================================================================

const imageForm = (file) => {
  const form = new FormData();
  form.append('image', file);
  return form;
};

/**
 * Загрузить фото профиля
 * @returns {Promise<Object>} { message, avatar } — путь к файлу
 */
export const uploadAvatar = async (file) => {
  return apiRequest('/me/avatar', { method: 'PUT', body: imageForm(file) });
};

export const deleteAvatar = async () => {
  return apiRequest('/me/avatar', { method: 'DELETE' });
};

export const uploadTournamentImage = async (tournamentId, file) => {
  return apiRequest(`/admin/tournaments/${tournamentId}/image`, { method: 'PUT', body: imageForm(file) });
};

export const deleteTournamentImage = async (tournamentId) => {
  return apiRequest(`/admin/tournaments/${tournamentId}/image`, { method: 'DELETE' });
};



// =====================================================================
// 11. ОТЧЕТЫ И ДОКУМЕНТЫ
// =====================================================================

export const downloadApplications = (tournamentId) =>
  downloadFile(`/admin/tournaments/${tournamentId}/reports/applications`, 'Заявки.xlsx');

export const downloadProtocol = (tournamentId) =>
  downloadFile(`/reports/tournaments/${tournamentId}/protocol`, 'Протокол.pdf');

export const downloadResults = (tournamentId) =>
  downloadFile(`/reports/tournaments/${tournamentId}/results`, 'Результаты.xlsx');

export const downloadDiplomas = (tournamentId) =>
  downloadFile(`/reports/tournaments/${tournamentId}/diplomas`, 'Дипломы.pdf');

export const downloadMyDiploma = (tournamentId) =>
  downloadFile(`/me/diplomas/${tournamentId}`, 'Диплом.pdf');


// =====================================================================
// 12. ГЕНЕРАЦИЯ ОПИСАНИЙ (АДМИН)
// =====================================================================

export const getAiStatus = async () => {
  return apiRequest('/admin/ai/status', { method: 'GET' });
};

/**
 * @param {Object} data - { type: 'tournament'|'team', title, sportId, ...остальные поля формы }
 * @returns {Promise<Object>} { text }
 */
export const generateDescription = async (data) => {
  return apiRequest('/admin/ai/description', { method: 'POST', body: JSON.stringify(data) });
};


// =====================================================================
// 13. АДМИН: РАСПИСАНИЕ, ПЕРСОНАЛ, ВИДЫ СПОРТА
// =====================================================================

/**
 * @param {Array<{id: number, date: string, time: string}>} matches
 * @returns {Promise<Object>} { message, warnings }
 */
export const saveMatchSchedule = async (tournamentId, matches) => {
  return apiRequest(`/admin/tournaments/${tournamentId}/schedule`, { method: 'PUT', body: JSON.stringify({ matches }) });
};

/**
 * Создать судью или тренера
 * @param {Object} data - { role, firstName, lastName, email, password, sportId, experience, organization, category? }
 */
export const createStaff = async (data) => {
  return apiRequest('/admin/staff', { method: 'POST', body: JSON.stringify(data) });
};

export const updateJudge = async (id, data) => {
  return apiRequest(`/admin/judges/${id}`, { method: 'PUT', body: JSON.stringify(data) });
};

export const deleteJudge = async (id) => {
  return apiRequest(`/admin/judges/${id}`, { method: 'DELETE' });
};

export const updateTrainer = async (id, data) => {
  return apiRequest(`/admin/trainers/${id}`, { method: 'PUT', body: JSON.stringify(data) });
};

export const deleteTrainer = async (id) => {
  return apiRequest(`/admin/trainers/${id}`, { method: 'DELETE' });
};

export const getAdminSports = async () => {
  return apiRequest('/admin/sports', { method: 'GET' });
};

export const getTemplates = async () => {
  return apiRequest('/admin/templates', { method: 'GET' });
};

/**
 * @param {Object} data - { name, templateId, description }
 */
export const createSport = async (data) => {
  return apiRequest('/admin/sports', { method: 'POST', body: JSON.stringify(data) });
};

export const updateSport = async (id, data) => {
  return apiRequest(`/admin/sports/${id}`, { method: 'PUT', body: JSON.stringify(data) });
};

export const deleteSport = async (id) => {
  return apiRequest(`/admin/sports/${id}`, { method: 'DELETE' });
};


/**
 * Назначить участника тренером
 * @param {Object} data - { sportId, organization, experience }
 */
export const makeTrainer = async (userId, data) => {
  return apiRequest(`/admin/users/${userId}/make-trainer`, { method: 'POST', body: JSON.stringify(data) });
};
