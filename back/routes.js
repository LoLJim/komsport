const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { Op } = require('sequelize');
const { SPORT_RANKS, JUDGE_CATEGORIES } = require('./constants');
const { sendVerificationEmail, sendPasswordResetEmail } = require('./mailer');
const { loadSetup, sideKeys, matchOutcome, parseResultValue, placeIntoNext, generateBracket, recalculate } = require('./scoring');
const { singleImage, removeImage, replaceImage, clearImage } = require('./upload');
const { requireAuth, requireRole, requireSelfOrAdmin } = require('./middleware/auth');
const { buildProtocolPdf, buildDiplomaPdf, buildResultsXlsx, buildApplicationsXlsx, safeFileName } = require('./reports');
const { isAiAvailable, generateDescription } = require('./ai');


const router = express.Router();
const { 
    sequelize,
    Пользователь, 
    Токен_пользователя,
    Участник, 
    Команда, 
    Соревнование, 
    Категория,
    Матч,
    Тип_соревнования,
    Турнирная_Сетка, 
    Таблица_Команд, 
    Таблица_Участников, 
    Участник_в_соревновании,
    Команда_в_соревновании,
    Победители_среди_участников,
    Победители_среди_команд,
    Судья,
    Состоит_в_команде,
    Приглашение,
    Тренер,
    Вид_спорта,
    Шаблон_Таблиц
} = require('./models');

// =====================================================================
// ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
// =====================================================================

// Убираем пароль из объекта пользователя перед отправкой на фронт
const toSafeUser = (user) => {
    const { Пароль, ...safeUser } = user.toJSON();
    return safeUser;
};

// Переводит тело запроса формы турнира в поля модели Соревнование.
// Пустые строки превращаются в null, неуказанные поля пропускаются (для PUT)
const toTournamentFields = (body) => {
    const map = {
        Название: body.title,
        Описание: body.description,
        Инициатор: body.initiator,
        Место_проведения: body.place,
        Адрес: body.address,
        Дата_проведения: body.date,
        Время_проведения: body.time,
        Крайний_срок_записи: body.deadline,
        Макс_участников: body.maxParticipants,
        Ограничение_по_возрасту: body.ageLimit,
        id_Судьи: body.judgeId,
        id_Вида_Спорта: body.sportTypeId,
        id_Типа_Соревнования: body.competitionTypeId,
        Формат_участия: body.format,
        Статус: body.status
    };
    return Object.fromEntries(
        Object.entries(map)
            .filter(([, value]) => value !== undefined)
            .map(([key, value]) => [key, value === '' ? null : value])
    );
};

// Возвращает id_Судьи текущего пользователя (null для администратора)
const getCurrentJudgeId = async (user) => {
    if (user.Роль === 'Администратор') return null;
    const judge = await Судья.findOne({ where: { id_Пользователя: user.id_Пользователя } });
    return judge ? judge.id_Судьи : -1; // -1 — роль "Судья", но записи нет: доступа ни к чему
};

// Название стороны матча: команда (футбол) или участник (бокс, шахматы)
const matchSideName = (team, participant, fallback) => {
    if (team) return team.Название;
    if (participant?.Пользователь) return `${participant.Пользователь.Фамилия} ${participant.Пользователь.Имя}`;
    return fallback;
};

// --- Подтверждение email и восстановление пароля ---

// Сроки действия токенов и защита от спама письмами
const VERIFY_TTL_MIN = 24 * 60; // подтверждение email — 24 часа
const RESET_TTL_MIN = 60;       // сброс пароля — 1 час
const RESEND_COOLDOWN_MS = 60 * 1000; // повторное письмо — не чаще раза в минуту

// Email сравниваем без учета регистра и пробелов по краям
const normalizeEmail = (email) => String(email || '').trim().toLowerCase();
const isValidEmail = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

// Возвращает текст ошибки или null, если пароль подходит
// Возвращает текст ошибки или null, если пароль подходит. Правила совпадают с front/src/utils/passwordUtils.js
const validatePassword = (password, email = '') => {
    if (typeof password !== 'string' || password.length < 8) return 'Пароль должен быть не короче 8 символов';
    if (Buffer.byteLength(password, 'utf8') > 72) return 'Пароль слишком длинный'; // ограничение bcrypt — 72 байта
    if (!/\p{L}/u.test(password)) return 'Пароль должен содержать хотя бы одну букву';
    if (!/\d/.test(password)) return 'Пароль должен содержать хотя бы одну цифру';
    if (email && password.toLowerCase() === String(email).toLowerCase()) return 'Пароль не должен совпадать с email';
    return null;
};

// В БД хранится только хеш токена: утечка базы не дает готовых ссылок
const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

// Создает одноразовый токен. Старые токены того же типа становятся недействительными
const createUserToken = async (userId, type, ttlMinutes, transaction) => {
    // Заодно чистим все просроченные токены
    await Токен_пользователя.destroy({ where: { Истекает: { [Op.lt]: new Date() } }, transaction });
    await Токен_пользователя.destroy({ where: { id_Пользователя: userId, Тип: type }, transaction });

    const token = crypto.randomBytes(32).toString('hex');
    await Токен_пользователя.create({
        Токен: hashToken(token),
        id_Пользователя: userId,
        Тип: type,
        Истекает: new Date(Date.now() + ttlMinutes * 60 * 1000)
    }, { transaction });
    return token;
};

// Находит действующий (не просроченный) токен вместе с пользователем
const findValidToken = async (token, type) => {
    if (!token || typeof token !== 'string') return null;
    return Токен_пользователя.findOne({
        where: { Токен: hashToken(token), Тип: type, Истекает: { [Op.gt]: new Date() } },
        include: [Пользователь]
    });
};

// Можно ли отправить письмо снова (прошла ли минута с прошлого)
const canResend = async (userId, type, ttlMinutes) => {
    const last = await Токен_пользователя.findOne({ where: { id_Пользователя: userId, Тип: type } });
    if (!last) return true;
    const createdAt = new Date(last.Истекает).getTime() - ttlMinutes * 60 * 1000;
    return Date.now() - createdAt > RESEND_COOLDOWN_MS;
};

// Новая сессия при входе (защита от фиксации сессии)
const startSession = (req, user) => new Promise((resolve, reject) => {
    req.session.regenerate((err) => {
        if (err) return reject(err);
        req.session.userId = user.id_Пользователя;
        req.session.role = user.Роль;
        req.session.save((saveErr) => (saveErr ? reject(saveErr) : resolve()));
    });
});

// Завершает все сессии пользователя, кроме указанной (таблица "session" из server.js)
const destroyUserSessions = async (userId, exceptSid = null) => {
    await sequelize.query(
        `DELETE FROM "session" WHERE sess->>'userId' = :userId ${exceptSid ? 'AND sid <> :exceptSid' : ''}`,
        { replacements: { userId: String(userId), exceptSid } }
    );
};

// --- Прием заявок ---

const APPLICATION_STATUSES = ['Подана', 'Одобрена', 'Отклонена'];

// Ошибка с HTTP-статусом: выбрасывается внутри транзакции, обрабатывается в sendError
const httpError = (status, message, code) => Object.assign(new Error(message), { status, code });

const sendError = (res, error) => {
    if (error.status) return res.status(error.status).json({ error: error.message, code: error.code });
    console.error(error);
    res.status(500).json({ error: error.message });
};

// Сегодня в формате YYYY-MM-DD
const todayISO = () => new Date().toISOString().slice(0, 10);

// Полных лет на дату onDate (обе даты в формате YYYY-MM-DD)
const calcAge = (birthDate, onDate = todayISO()) => {
    if (!birthDate) return null;
    const [by, bm, bd] = birthDate.split('-').map(Number);
    const [y, m, d] = onDate.split('-').map(Number);
    let age = y - by;
    if (m < bm || (m === bm && d < bd)) age--;
    return age;
};

// Текст ограничения по возрасту в числа: "от 14 лет", "до 35", "14-18", "18+" -> { min, max }
const parseAgeLimit = (text) => {
    if (!text) return { min: null, max: null };
    const s = String(text).toLowerCase();
    const range = s.match(/(\d+)\s*[-–—]\s*(\d+)/);
    if (range) return { min: Number(range[1]), max: Number(range[2]) };
    const from = s.match(/(?:от|с)\s*(\d+)|(\d+)\s*\+/);
    const to = s.match(/до\s*(\d+)/);
    return {
        min: from ? Number(from[1] || from[2]) : null,
        max: to ? Number(to[1]) : null
    };
};

// Данные участника, нужные для проверок и выбора категории
const participantFacts = (participant, onDate) => ({
    gender: participant.Пол || null,
    // Возраст на дату соревнования; если даты рождения нет — берем указанный вручную
    age: participant.Дата_рождения ? calcAge(participant.Дата_рождения, onDate) : (participant.Возраст ?? null),
    weight: participant.Вес ?? null,
    disability: participant.Группа_инвалидности || null
});

// Значение в диапазоне [from, to]; пустая граница — без ограничения
const inRange = (value, from, to) => {
    if (from == null && to == null) return true;
    if (value == null) return false;
    return (from == null || value >= from) && (to == null || value <= to);
};

const fitsCategory = (category, facts) => {
    if (category.Пол && category.Пол !== facts.gender) return false;
    if (!inRange(facts.age, category.Возраст_от, category.Возраст_до)) return false;
    if (!inRange(facts.weight, category.Вес_от, category.Вес_до)) return false;
    if (category.Группа_инвалидности) {
        if (!facts.disability) return false;
        if (category.Группа_инвалидности !== 'Любая' && category.Группа_инвалидности !== facts.disability) return false;
    }
    return true;
};

// Сколько условий задано у категории: чем больше, тем она точнее
const categorySpecificity = (c) =>
    [c.Пол, c.Возраст_от, c.Возраст_до, c.Вес_от, c.Вес_до, c.Группа_инвалидности].filter(v => v != null).length;

// Выбирает категорию: для участников с инвалидностью — сначала инклюзивные, затем самые точные
const pickCategory = (categories, facts) => {
    const inclusive = (c) => (facts.disability && c.Группа_инвалидности ? 1 : 0);
    return categories
        .filter(c => fitsCategory(c, facts))
        .sort((a, b) =>
            inclusive(b) - inclusive(a)
            || categorySpecificity(b) - categorySpecificity(a)
            || a.id_Категории - b.id_Категории)[0] || null;
};

// Каких данных профиля не хватает для проверок этого соревнования
const missingProfileFields = (competition, categories, facts) => {
    const { min, max } = parseAgeLimit(competition.Ограничение_по_возрасту);
    const needsAge = min != null || max != null || categories.some(c => c.Возраст_от != null || c.Возраст_до != null);
    const needsGender = categories.some(c => c.Пол);
    const needsWeight = categories.some(c => c.Вес_от != null || c.Вес_до != null);

    const missing = [];
    if (needsAge && facts.age == null) missing.push('дату рождения');
    if (needsGender && !facts.gender) missing.push('пол');
    if (needsWeight && facts.weight == null) missing.push('вес');
    return missing;
};

// Можно ли сейчас подать заявку (null — можно)
const getRegistrationError = (competition, registeredCount) => {
    if (competition.Статус !== 'Регистрация') return 'Прием заявок на это соревнование закрыт';
    if (competition.Крайний_срок_записи && competition.Крайний_срок_записи < todayISO()) return 'Прием заявок закончился';
    const max = competition.Макс_участников;
    if (max && registeredCount >= max) return 'Свободных мест нет';
    return null;
};

// ID команд, которыми управляет пользователь: тренер — своими, участник — где он капитан
const getManagedTeamIds = async (user) => {
    let where = null;
    if (user.Роль === 'Тренер') {
        const trainer = await Тренер.findOne({ where: { id_Пользователя: user.id_Пользователя } });
        if (trainer) where = { id_Тренера: trainer.id_Тренера };
    } else if (user.Роль === 'Участник') {
        const participant = await Участник.findOne({ where: { id_Пользователя: user.id_Пользователя } });
        if (participant) where = { id_Капитана: participant.id_Участника };
    }
    if (!where) return [];
    const teams = await Команда.findAll({ where, attributes: ['id_Команды'] });
    return teams.map(t => t.id_Команды);
};

// Количество действующих игроков в командах: { id_Команды: число }
const countTeamMembers = async (teamIds) => {
    if (!teamIds.length) return {};
    const rows = await Состоит_в_команде.findAll({
        attributes: ['id_Команды', [sequelize.literal('COUNT(*)'), 'cnt']],
        where: { id_Команды: teamIds, Дата_ухода: null },
        group: ['id_Команды'],
        raw: true
    });
    return Object.fromEntries(rows.map(r => [r.id_Команды, Number(r.cnt)]));
};

// Перевод формы категории в поля модели с проверкой
const toCategoryFields = (body) => {
    const toIntOrNull = (v) => (v === '' || v == null ? null : Number(v));
    const fields = {
        Название: String(body.name || '').trim(),
        Пол: body.gender || null,
        Возраст_от: toIntOrNull(body.ageFrom),
        Возраст_до: toIntOrNull(body.ageTo),
        Вес_от: toIntOrNull(body.weightFrom),
        Вес_до: toIntOrNull(body.weightTo),
        Группа_инвалидности: body.disability || null
    };

    if (!fields.Название) throw httpError(400, 'Укажите название категории');
    for (const key of ['Возраст_от', 'Возраст_до', 'Вес_от', 'Вес_до']) {
        const v = fields[key];
        if (v != null && (!Number.isInteger(v) || v < 0)) throw httpError(400, 'Возраст и вес должны быть целыми неотрицательными числами');
    }
    if (fields.Возраст_от != null && fields.Возраст_до != null && fields.Возраст_от > fields.Возраст_до) {
        throw httpError(400, 'Возраст "от" больше возраста "до"');
    }
    if (fields.Вес_от != null && fields.Вес_до != null && fields.Вес_от > fields.Вес_до) {
        throw httpError(400, 'Вес "от" больше веса "до"');
    }
    return fields;
};



// --- Зачет и матчи ---

// Стороны матча с названиями (команды или участники)
const participantWithUser = (as) => ({
    model: Участник,
    as,
    attributes: ['id_Участника'],
    include: [{ model: Пользователь, attributes: ['Фамилия', 'Имя'] }]
});
const MATCH_SIDES_INCLUDE = [
    { model: Команда, as: 'Команда1', attributes: ['id_Команды', 'Название'] },
    { model: Команда, as: 'Команда2', attributes: ['id_Команды', 'Название'] },
    participantWithUser('Участник1'),
    participantWithUser('Участник2')
];

// Матч в формате для фронтенда
const formatMatch = (m, isTeam) => {
    const [k1, k2] = sideKeys(isTeam);
    return {
        id: m.id_Матча,
        number: m.Номер_в_этапе,
        side1: { id: m[k1], name: matchSideName(m.Команда1, m.Участник1, null) },
        side2: { id: m[k2], name: matchSideName(m.Команда2, m.Участник2, null) },
        score1: Number(m.Счет_1) || 0, // NUMERIC приходит строкой
        score2: Number(m.Счет_2) || 0,
        status: m.Статус,
        date: m.Дата,
        time: m.Время ? m.Время.slice(0, 5) : null,
        winner: matchOutcome(m, isTeam)?.winner ?? null,
        isBye: m.Статус === 'Завершен' && (!m[k1] || !m[k2])
    };
};

// Вносить результаты может главный судья соревнования или администратор
const assertCompetitionJudge = async (user, competition) => {
    const ownJudgeId = await getCurrentJudgeId(user);
    if (ownJudgeId !== null && competition.id_Судьи !== ownJudgeId) {
        throw httpError(403, 'Вы не назначены судьей этого соревнования');
    }
};

// Место участника в каждом соревновании: Map(id_Соревнования -> { place, total, result })
// total — число участников в той же категории («13 из 1000»)
const participantPlacements = async (participantId) => {
    const rows = await Таблица_Участников.findAll({ where: { id_Участника: participantId } });
    if (!rows.length) return new Map();

    const totals = await Таблица_Участников.findAll({
        attributes: ['id_Соревнования', 'id_Категории', [sequelize.literal('COUNT(*)'), 'cnt']],
        where: { id_Соревнования: rows.map(r => r.id_Соревнования) },
        group: ['id_Соревнования', 'id_Категории'],
        raw: true
    });
    const totalOf = (competitionId, categoryId) => Number(totals.find(t =>
        t.id_Соревнования === competitionId && (t.id_Категории ?? null) === (categoryId ?? null))?.cnt || 0);

    return new Map(rows.map(r => [r.id_Соревнования, {
        place: r.Номер_места_участника,
        total: totalOf(r.id_Соревнования, r.id_Категории),
        result: r.Результат
    }]));
};

// Места команд: Map('соревнование|команда' -> { place, total })
const teamPlacements = async (teamIds) => {
    if (!teamIds.length) return new Map();
    const rows = await Таблица_Команд.findAll({ where: { id_Команды: teamIds } });
    if (!rows.length) return new Map();

    const totals = await Таблица_Команд.findAll({
        attributes: ['id_Соревнования', [sequelize.literal('COUNT(*)'), 'cnt']],
        where: { id_Соревнования: rows.map(r => r.id_Соревнования) },
        group: ['id_Соревнования'],
        raw: true
    });
    const totalOf = (competitionId) => Number(totals.find(t => t.id_Соревнования === competitionId)?.cnt || 0);

    return new Map(rows.map(r => [`${r.id_Соревнования}|${r.id_Команды}`, {
        place: r.Номер_места_команды,
        total: totalOf(r.id_Соревнования),
        result: null
    }]));
};

const placementFields = (p) => ({ place: p?.place ?? null, placeTotal: p?.total ?? null, result: p?.result ?? null });


// --- Команды и приглашения ---

// Пользователь из сессии для публичных маршрутов (null — гость или заблокирован)
const getSessionUser = async (req) => {
    if (!req.session?.userId) return null;
    const user = await Пользователь.findByPk(req.session.userId, { attributes: { exclude: ['Пароль'] } });
    return user && user.Статус_пользователя === 'Активен' ? user : null;
};

const getTrainer = (user) => Тренер.findOne({ where: { id_Пользователя: user.id_Пользователя } });
const getParticipant = (user) => Участник.findOne({ where: { id_Пользователя: user.id_Пользователя } });

// Управлять командой могут администратор, тренер команды и ее капитан
const canManageTeam = async (user, teamId) => {
    if (!user) return false;
    if (user.Роль === 'Администратор') return true;
    return (await getManagedTeamIds(user)).includes(Number(teamId));
};

// Капитана назначает только тренер команды (или администратор)
const isTeamTrainer = async (user, team) => {
    if (!user) return false;
    if (user.Роль === 'Администратор') return true;
    if (user.Роль !== 'Тренер') return false;
    const trainer = await getTrainer(user);
    return Boolean(trainer && team.id_Тренера === trainer.id_Тренера);
};

// Действующий игрок — без даты ухода
const ACTIVE_MEMBER = { Дата_ухода: null };

const isActiveMember = async (teamId, participantId, transaction) => Boolean(await Состоит_в_команде.findOne({
    where: { id_Команды: teamId, id_Участника: participantId, ...ACTIVE_MEMBER },
    transaction
}));

// Добавляет игрока в команду. Если он уже играл в ней раньше — восстанавливает запись
const addTeamMember = async (teamId, participantId, transaction) => {
    const fields = { Роль_в_команде: 'Игрок', Дата_прихода: todayISO(), Дата_ухода: null, Причина_ухода: null };
    const existing = await Состоит_в_команде.findOne({ where: { id_Команды: teamId, id_Участника: participantId }, transaction });
    if (existing) await existing.update(fields, { transaction });
    else await Состоит_в_команде.create({ id_Команды: teamId, id_Участника: participantId, ...fields }, { transaction });
};

// Проверка названия команды: непустое и уникальное без учета регистра
const validateTeamName = async (rawName, exceptTeamId = null) => {
    const name = String(rawName || '').trim();
    if (!name) throw httpError(400, 'Укажите название команды');
    if (name.length > 100) throw httpError(400, 'Название не длиннее 100 символов');
    const conditions = [sequelize.where(sequelize.fn('lower', sequelize.col('Название')), name.toLowerCase())];
    if (exceptTeamId) conditions.push({ id_Команды: { [Op.ne]: exceptTeamId } });
    if (await Команда.findOne({ where: { [Op.and]: conditions } })) throw httpError(409, 'Команда с таким названием уже существует');
    return name;
};

// Проверяет тренера для назначения: пусто — без тренера, иначе активный пользователь с ролью «Тренер»
const resolveTrainerId = async (rawId) => {
    if (rawId === '' || rawId == null) return null;
    const trainer = await Тренер.findByPk(Number(rawId), {
        include: [{ model: Пользователь, attributes: ['Статус_пользователя'] }]
    });
    if (!trainer || trainer.Пользователь?.Статус_пользователя !== 'Активен') {
        throw httpError(400, 'Тренер не найден или заблокирован');
    }
    return trainer.id_Тренера;
};


const INVITATION_INCLUDE = [
    { model: Команда, attributes: ['id_Команды', 'Название'] },
    participantWithUser()
];

const formatInvitation = (inv, direction) => ({
    id: inv.id_Приглашения,
    type: inv.Тип,
    direction, // incoming — ждет моего решения, outgoing — отправлено мной
    teamId: inv.id_Команды,
    teamName: inv.Команда?.Название || 'Команда',
    participantId: inv.id_Участника,
    participantName: matchSideName(null, inv.Участник, 'Участник'),
    createdAt: inv.Дата_создания
});

// --- Таймер матча ---

// Прошедшее время: накоплено до паузы + идет с момента запуска
const timerSeconds = (m) => {
    const running = m.Таймер_запущен
        ? Math.max(0, Math.floor((Date.now() - new Date(m.Таймер_запущен).getTime()) / 1000))
        : 0;
    return (m.Таймер_секунд || 0) + running;
};

// 5400 -> "90:00" (минуты не ограничены 60, как принято в футболе)
const formatTimer = (total) =>
    `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;

// Поля для остановки таймера с сохранением набежавшего времени
const stopTimerFields = (m) => {
    const elapsed = timerSeconds(m);
    return { Таймер_секунд: elapsed, Таймер_запущен: null, Таймер: formatTimer(elapsed) };
};



// --- Отчеты ---

const DOWNLOAD_MIME = {
    pdf: 'application/pdf',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
};

// Отдает файл на скачивание. filename* — русское имя, filename — запасное латиницей
const sendDownload = (res, buffer, title, ext) => {
    const name = `${safeFileName(title)}.${ext}`;
    res.setHeader('Content-Type', DOWNLOAD_MIME[ext]);
    res.setHeader('Content-Disposition', `attachment; filename="report.${ext}"; filename*=UTF-8''${encodeURIComponent(name)}`);
    res.send(Buffer.from(buffer));
};

// Протокол и результаты: администратор или главный судья соревнования
const assertReportAccess = async (req) => {
    const competition = await Соревнование.findByPk(req.params.id);
    if (!competition) throw httpError(404, 'Соревнование не найдено');
    await assertCompetitionJudge(req.user, competition);
    return competition;
};


// --- Справочники, персонал, расписание ---

// Количество записей по полю: { значение: число }
const countBy = async (model, field) => {
    const rows = await model.findAll({
        attributes: [field, [sequelize.literal('COUNT(*)'), 'cnt']],
        where: { [field]: { [Op.ne]: null } },
        group: [field],
        raw: true
    });
    return Object.fromEntries(rows.map(r => [r[field], Number(r.cnt)]));
};

// Необязательное целое число в диапазоне (пусто — null)
const optionalInt = (value, { min = 0, max = 100, label }) => {
    if (value === '' || value == null) return null;
    const n = Number(value);
    if (!Number.isInteger(n) || n < min || n > max) throw httpError(400, `${label}: целое число от ${min} до ${max}`);
    return n;
};

const resolveSportId = async (value) => {
    if (value === '' || value == null) return null;
    const sport = await Вид_спорта.findByPk(Number(value));
    if (!sport) throw httpError(400, 'Вид спорта не найден');
    return sport.id_Вида_Спорта;
};

const validateJudgeCategory = (value) => {
    if (!value) return null;
    if (!JUDGE_CATEGORIES.includes(value)) throw httpError(400, 'Недопустимая судейская категория');
    return value;
};

// Поля судьи или тренера из формы. Неуказанные поля пропускаются (для изменения)
const staffFields = async (body, role) => {
    const fields = {};
    if (body.sportId !== undefined) fields.id_Вида_Спорта = await resolveSportId(body.sportId);
    if (body.experience !== undefined) fields.Стаж_лет = optionalInt(body.experience, { max: 80, label: 'Стаж' });
    if (body.organization !== undefined) {
        fields[role === 'Судья' ? 'Организация' : 'Спортивная_организация'] = String(body.organization || '').trim() || null;
    }
    if (role === 'Судья' && body.category !== undefined) fields.Категория_судьи = validateJudgeCategory(body.category);
    return fields;
};

// Уникальный логин из email: ivan, ivan1, ivan2...
const uniqueLogin = async (email, transaction) => {
    const base = email.split('@')[0].replace(/[^a-zA-Z0-9_.-]/g, '') || 'user';
    let login = base;
    for (let n = 1; await Пользователь.findOne({ where: { Логин: login }, transaction }); n++) login = `${base}${n}`;
    return login;
};

// После снятия роли: возвращаем другую роль пользователя или удаляем учетную запись, если ролей не осталось
const demoteOrDeleteUser = async (userId, transaction) => {
    const user = await Пользователь.findByPk(userId, { transaction });
    if (!user) return { deleted: true, avatar: null };
    const where = { where: { id_Пользователя: userId }, transaction };
    const [participant, trainer, judge] = await Promise.all([Участник.findOne(where), Тренер.findOne(where), Судья.findOne(where)]);
    const role = participant ? 'Участник' : trainer ? 'Тренер' : judge ? 'Судья' : null;
    if (role) {
        await user.update({ Роль: role }, { transaction });
        return { deleted: false, role };
    }
    await user.destroy({ transaction });
    return { deleted: true, avatar: user.Аватар };
};

// Сессии пользователя после смены роли больше не нужны, фото удаленного — тоже
const afterRoleRemoved = async (userId, result) => {
    await destroyUserSessions(userId);
    if (result.deleted) await removeImage(result.avatar);
};

// Дата и время матча в строку для сравнения: "2027-04-12T09:30"
const stamp = (date, time) => (date ? `${String(date).slice(0, 10)}T${(time || '00:00').slice(0, 5)}` : null);
// "2027-04-12T09:30" -> "12.04.2027 09:30"
const formatStamp = (value) => {
    const [date, time] = value.split('T');
    return `${date.split('-').reverse().join('.')} ${time}`;
};


// =====================================================================
// ЗАЩИТА ГРУПП МАРШРУТОВ (должна стоять ДО объявления самих маршрутов)
// =====================================================================
router.use('/admin', requireRole('Администратор'));
router.use('/judge', requireRole('Судья', 'Администратор'));

// =====================================================================
// 1. АВТОРИЗАЦИЯ И РЕГИСТРАЦИЯ (Экраны Вход и Регистрация)
// =====================================================================

router.post('/login', async (req, res) => {
    //  #swagger.tags = ['Auth']
    //  #swagger.summary = 'Вход в систему'
    //  #swagger.description = 'Авторизация пользователя по email и паролю.'
    /*  #swagger.parameters['body'] = {
            in: 'body',
            description: 'Учетные данные пользователя',
            required: true,
            schema: {
                $email: 'pavel@mail.ru',
                $password: 'user_pass'
            }
    } */
    /*  #swagger.responses[200] = { 
            description: 'Успешный вход. Возвращает данные пользователя.',
            schema: { message: 'Успешный вход', user: { id_Пользователя: 3, Имя: 'Павел', Роль: 'Участник' } } 
    } */
    /*  #swagger.responses[401] = { 
            description: 'Неверный email или пароль.' 
    } */
    try {
        const email = normalizeEmail(req.body.email);
        const { password } = req.body;
        const user = await Пользователь.findOne({ where: { Email: email } });

        // Одинаковое сообщение для "нет email" и "неверный пароль" — не подсказываем злоумышленнику
        if (!user || user.Статус_пользователя === 'Удален' || !(await bcrypt.compare(password || '', user.Пароль))) {
            return res.status(401).json({ error: 'Неверный email или пароль' });
        }
        if (user.Статус_пользователя === 'Заблокирован') {
            return res.status(403).json({ error: 'Учетная запись заблокирована. Обратитесь к администратору.' });
        }
        if (!user.Email_Подтвержден) {
            // code нужен фронтенду, чтобы показать кнопку повторной отправки письма
            return res.status(403).json({ error: 'Подтвердите email по ссылке из письма', code: 'EMAIL_NOT_VERIFIED' });
        }
        
        // СОХРАНЯЕМ СЕССИЮ (новый идентификатор сессии при каждом входе)
        await startSession(req, user);
        
        res.json({ message: 'Успешный вход', user: toSafeUser(user) });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

router.post('/register', async (req, res) => {
    //  #swagger.tags = ['Auth']
    //  #swagger.summary = 'Регистрация (вход — после подтверждения email)'
    try {
        const { firstName, lastName, password } = req.body;
        const email = normalizeEmail(req.body.email);

        // 0. Валидация
        if (!firstName?.trim() || !lastName?.trim() || !email || !password) {
            return res.status(400).json({ error: 'Заполните все обязательные поля' });
        }
        if (!isValidEmail(email)) {
            return res.status(400).json({ error: 'Некорректный email' });
        }
        const passwordError = validatePassword(password, email);
        if (passwordError) return res.status(400).json({ error: passwordError });

        // Самостоятельно можно зарегистрироваться только участником или тренером.
        // Судей и администраторов назначает администратор
        const safeRole = 'Участник';

        const emailTaken = await Пользователь.findOne({ where: { Email: email } });
        if (emailTaken) {
            return res.status(409).json({ error: 'Пользователь с таким email уже существует. Если это вы — войдите или восстановите пароль.' });
        }

        // Генерируем уникальный логин из email: ivan, ivan1, ivan2...
        const baseLogin = email.split('@')[0];
        let login = baseLogin;
        let suffix = 1;
        while (await Пользователь.findOne({ where: { Логин: login } })) {
            login = `${baseLogin}${suffix++}`;
        }

        const passwordHash = await bcrypt.hash(password, 10);

        // 1. Пользователь, запись роли и токен подтверждения — атомарно
        const { user, token } = await sequelize.transaction(async (t) => {
            const createdUser = await Пользователь.create({
                Имя: firstName.trim(),
                Фамилия: lastName.trim(),
                Email: email,
                Пароль: passwordHash,
                Роль: safeRole,
                Логин: login,
                Email_Подтвержден: false
            }, { transaction: t });

            if (safeRole === 'Участник') {
                await Участник.create({ id_Пользователя: createdUser.id_Пользователя }, { transaction: t });
            }

            const verifyToken = await createUserToken(createdUser.id_Пользователя, 'Подтверждение', VERIFY_TTL_MIN, t);
            return { user: createdUser, token: verifyToken };
        });

        // 2. Письмо отправляем после фиксации транзакции.
        // Если почта недоступна — пользователь все равно создан и сможет запросить письмо повторно
        try {
            await sendVerificationEmail(user, token);
        } catch (mailError) {
            console.error('Ошибка отправки письма подтверждения:', mailError);
        }

        // 3. Сессию НЕ создаем: войти можно только после подтверждения email
        res.status(201).json({
            message: 'Регистрация почти завершена. Подтвердите email по ссылке из письма.',
            email: user.Email
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// =====================================================================
// 1.1. ПОДТВЕРЖДЕНИЕ EMAIL И ВОССТАНОВЛЕНИЕ ПАРОЛЯ
// =====================================================================

router.post('/verify-email', async (req, res) => {
    //  #swagger.tags = ['Auth']
    //  #swagger.summary = 'Подтверждение email по токену из письма'
    try {
        const record = await findValidToken(req.body.token, 'Подтверждение');
        if (!record || !record.Пользователь) {
            return res.status(400).json({ error: 'Ссылка недействительна или устарела. Если email уже подтвержден — просто войдите.' });
        }

        const user = record.Пользователь;
        await sequelize.transaction(async (t) => {
            await user.update({ Email_Подтвержден: true }, { transaction: t });
            await Токен_пользователя.destroy({ where: { id_Пользователя: user.id_Пользователя, Тип: 'Подтверждение' }, transaction: t });
        });

        // Заблокированного не авторизуем, хотя email подтверждаем
        if (user.Статус_пользователя !== 'Активен') {
            return res.json({ message: 'Email подтвержден', user: null });
        }

        // Сразу авторизуем — пользователь только что доказал владение почтой
        await startSession(req, user);
        res.json({ message: 'Email подтвержден', user: toSafeUser(user) });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

router.post('/resend-verification', async (req, res) => {
    //  #swagger.tags = ['Auth']
    //  #swagger.summary = 'Повторная отправка письма подтверждения'
    // Ответ всегда одинаковый — нельзя узнать, зарегистрирован ли email
    const genericMessage = 'Если аккаунт существует и еще не подтвержден, мы отправили письмо повторно.';
    try {
        const user = await Пользователь.findOne({ where: { Email: normalizeEmail(req.body.email) } });

        if (user && !user.Email_Подтвержден && user.Статус_пользователя === 'Активен'
            && await canResend(user.id_Пользователя, 'Подтверждение', VERIFY_TTL_MIN)) {
            const token = await createUserToken(user.id_Пользователя, 'Подтверждение', VERIFY_TTL_MIN);
            await sendVerificationEmail(user, token);
        }

        res.json({ message: genericMessage });
    } catch (error) {
        console.error('Ошибка повторной отправки:', error);
        res.status(500).json({ error: 'Не удалось отправить письмо. Попробуйте позже.' });
    }
});

router.post('/forgot-password', async (req, res) => {
    //  #swagger.tags = ['Auth']
    //  #swagger.summary = 'Запрос ссылки для сброса пароля'
    // Ответ всегда одинаковый — нельзя узнать, зарегистрирован ли email
    const genericMessage = 'Если аккаунт с таким email существует, мы отправили на него ссылку для смены пароля.';
    try {
        const email = normalizeEmail(req.body.email);
        if (!isValidEmail(email)) {
            return res.status(400).json({ error: 'Некорректный email' });
        }

        const user = await Пользователь.findOne({ where: { Email: email } });

        if (user && user.Статус_пользователя === 'Активен'
            && await canResend(user.id_Пользователя, 'Сброс_пароля', RESET_TTL_MIN)) {
            const token = await createUserToken(user.id_Пользователя, 'Сброс_пароля', RESET_TTL_MIN);
            await sendPasswordResetEmail(user, token);
        }

        res.json({ message: genericMessage });
    } catch (error) {
        console.error('Ошибка восстановления пароля:', error);
        res.status(500).json({ error: 'Не удалось отправить письмо. Попробуйте позже.' });
    }
});

router.post('/reset-password', async (req, res) => {
    //  #swagger.tags = ['Auth']
    //  #swagger.summary = 'Установка нового пароля по токену из письма'
    try {
        const { token, password } = req.body;
        const record = await findValidToken(token, 'Сброс_пароля');
        if (!record || !record.Пользователь) {
            return res.status(400).json({ error: 'Ссылка недействительна или устарела. Запросите новую.' });
        }
        const passwordError = validatePassword(password, record.Пользователь.Email);
        if (passwordError) return res.status(400).json({ error: passwordError });
        const user = record.Пользователь;
        const passwordHash = await bcrypt.hash(password, 10);

        await sequelize.transaction(async (t) => {
            // Переход по ссылке из письма подтверждает и владение почтой
            await user.update({ Пароль: passwordHash, Email_Подтвержден: true }, { transaction: t });
            // Все токены пользователя (и сброса, и подтверждения) больше не нужны
            await Токен_пользователя.destroy({ where: { id_Пользователя: user.id_Пользователя }, transaction: t });
        });

        // Выкидываем все сессии: если пароль был украден, злоумышленник потеряет доступ
        await destroyUserSessions(user.id_Пользователя);

        res.json({ message: 'Пароль изменен. Войдите с новым паролем.' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

router.put('/me/password', requireAuth, async (req, res) => {
    //  #swagger.tags = ['Auth']
    //  #swagger.summary = 'Смена пароля в личном кабинете'
    try {
        const { currentPassword, newPassword } = req.body;

        const passwordError = validatePassword(newPassword, req.user.Email);
        if (passwordError) return res.status(400).json({ error: passwordError });
        
        // req.user загружен без пароля — берем запись целиком
        const user = await Пользователь.findByPk(req.user.id_Пользователя);
        if (!(await bcrypt.compare(currentPassword || '', user.Пароль))) {
            return res.status(400).json({ error: 'Текущий пароль указан неверно' });
        }

        if (newPassword === currentPassword) {
            return res.status(400).json({ error: 'Новый пароль должен отличаться от текущего' });
        }

        await user.update({ Пароль: await bcrypt.hash(newPassword, 10) });

        // Завершаем сессии на других устройствах, текущую оставляем
        await destroyUserSessions(user.id_Пользователя, req.sessionID);

        res.json({ message: 'Пароль изменен' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// =====================================================================
// 1.2. ФОТО ПРОФИЛЯ
// =====================================================================

router.put('/me/avatar', requireAuth, singleImage, async (req, res) => {
    //  #swagger.tags = ['Profile']
    //  #swagger.summary = 'Загрузить фото профиля (multipart, поле image)'
    try {
        const user = await Пользователь.findByPk(req.user.id_Пользователя);
        const avatar = await replaceImage(user, 'Аватар', req.file, 'avatars');
        res.json({ message: 'Фото профиля обновлено', avatar });
    } catch (error) {
        sendError(res, error);
    }
});

router.delete('/me/avatar', requireAuth, async (req, res) => {
    //  #swagger.tags = ['Profile']
    //  #swagger.summary = 'Удалить фото профиля'
    try {
        const user = await Пользователь.findByPk(req.user.id_Пользователя);
        await clearImage(user, 'Аватар');
        res.json({ message: 'Фото профиля удалено' });
    } catch (error) {
        sendError(res, error);
    }
});


router.get('/me', requireAuth, async (req, res) => {
    //  #swagger.tags = ['Auth']
    //  #swagger.summary = 'Текущий пользователь'
    // requireAuth уже загрузил пользователя из БД (без пароля)
    // и отклонил заблокированных и удаленных
    res.json(req.user);
});

router.post('/logout', (req, res) => {
    //  #swagger.tags = ['Auth']
    //  #swagger.summary = 'Выход из системы'
    req.session.destroy((err) => {
        if (err) return res.status(500).json({ error: 'Ошибка выхода' });
        res.clearCookie('connect.sid'); // Очищаем куки
        res.json({ message: 'Выход выполнен' });
    });
});


// =====================================================================
// 2. МЕРОПРИЯТИЯ (Экран Главная)
// =====================================================================



router.get('/events', async (req, res) => {
    try {
        // Количество заявок считаем подзапросом в том же SQL — без отдельного запроса на каждый турнир
        const events = await Соревнование.findAll({
            attributes: {        
                include: [
                    [sequelize.literal(`(
                        SELECT COUNT(*)::int FROM "Участник_в_соревновании" AS u
                        WHERE u."id_Соревнования" = "Соревнование"."id_Соревнования"
                          AND u."Статус_заявки" <> 'Отклонена'
                    )`), 'registeredCount'],
                    [sequelize.literal(`(
                        SELECT COUNT(*)::int FROM "Команда_в_соревновании" AS k
                        WHERE k."id_Соревнования" = "Соревнование"."id_Соревнования"
                          AND k."Статус_заявки" <> 'Отклонена'
                    )`), 'registeredTeams']
                ]
            },
            include: [
                { model: Вид_спорта, attributes: ['id_Вида_Спорта', 'Название_вида'] },
                { model: Тип_соревнования, attributes: ['id_Типа_Соревнования', 'Название_типа'] },
                { model: Категория, as: 'Категории', attributes: ['id_Категории', 'Название', 'Группа_инвалидности'] }
            ],        
            order: [['Дата_проведения', 'DESC']]
        });

        res.json(events);
    } catch (error) {
        console.error('ОШИБКА EVENTS:', error);
        res.status(500).json({ error: error.message });
    }
});

// =====================================================================
// 2.1. СПРАВОЧНИКИ (для выпадающих списков)
// =====================================================================

router.get('/sports', async (req, res) => {
    //  #swagger.tags = ['Dictionaries']
    //  #swagger.summary = 'Список видов спорта'
    try {
        const sports = await Вид_спорта.findAll({ order: [['Название_вида', 'ASC']] });
        res.json(sports);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

router.get('/competition-types', async (req, res) => {
    //  #swagger.tags = ['Dictionaries']
    //  #swagger.summary = 'Список типов соревнований'
    try {
        const types = await Тип_соревнования.findAll({ order: [['Название_типа', 'ASC']] });
        res.json(types);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});



// =====================================================================
// 3. ЛИЧНЫЙ КАБИНЕТ (Экран Профиль)
// =====================================================================

router.get('/profile/:userId', requireSelfOrAdmin, async (req, res) => {
    try {
        const profile = await Пользователь.findOne({
            where: { id_Пользователя: req.params.userId },
            attributes: { exclude: ['Пароль'] }, // Не отдаем пароль на фронт
            include: [
                {
                    model: Участник,
                    attributes: ['id_Участника', 'Возраст', 'Дата_рождения', 'Спортивный_разряд', 'Вес', 'Рост', 'Пол', 'Группа_инвалидности'],
                    include: [{
                        model: Команда,
                        as: 'Команды',
                        attributes: ['id_Команды', 'Название', 'id_Капитана'], // капитан — для кнопок управления
                        through: { attributes: [], where: ACTIVE_MEMBER } // только действующий состав
                    }]
                }

            ]
        });
        if (!profile) return res.status(404).json({ error: 'Профиль не найден' });
        res.json(profile);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});


// =====================================================================
// 4. КОМАНДЫ (Экран Команда)
// =====================================================================

router.get('/teams/:teamId', async (req, res) => {
    //  #swagger.tags = ['Teams']
    //  #swagger.summary = 'Информация о команде'
    //  #swagger.description = 'Получение данных команды по её ID.'
    /*  #swagger.parameters['teamId'] = {
            in: 'path',
            description: 'ID команды',
            required: true,
            type: 'integer',
            example: 1
    } */
    /*  #swagger.responses[200] = { 
            description: 'Данные команды.',
            schema: { id_Команды: 1, Название: 'Спартак', id_Вида_Спорта: 1 } 
    } */
    try {
        const team = await Команда.findByPk(req.params.teamId);
        res.json(team);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});



router.get('/teams/:teamId/details', async (req, res) => {
    //  #swagger.tags = ['Teams']
    //  #swagger.summary = 'Детальная информация о команде'
    //  #swagger.description = 'Состав, тренер, история матчей и права текущего пользователя.'
    try {
        const team = await Команда.findByPk(req.params.teamId, {
            include: [
                { model: Вид_спорта, attributes: ['Название_вида'] },
                {
                    model: Тренер,
                    include: [{ model: Пользователь, attributes: ['Фамилия', 'Имя', 'Отчество'] }]
                },
                {
                    model: Участник,
                    as: 'Участники',
                    // Роль и дата прихода из связующей таблицы, только действующий состав
                    through: { attributes: ['Роль_в_команде', 'Дата_прихода'], where: ACTIVE_MEMBER },
                    include: [{ model: Пользователь, attributes: ['Фамилия', 'Имя', 'Аватар'] }]
                }
            ]
        });

        if (!team) {
            return res.status(404).json({ error: 'Команда не найдена' });
        }
        const teamId = team.id_Команды;

        // Последние сыгранные матчи команды
        const teamMatches = await Матч.findAll({
            where: {
                Статус: 'Завершен',
                id_Команды_1: { [Op.ne]: null },
                id_Команды_2: { [Op.ne]: null },
                [Op.or]: [{ id_Команды_1: teamId }, { id_Команды_2: teamId }]
            },
            include: [
                { model: Соревнование, attributes: ['Название'] },
                { model: Команда, as: 'Команда1', attributes: ['Название'] },
                { model: Команда, as: 'Команда2', attributes: ['Название'] }
            ],
            order: [['Дата', 'DESC'], ['id_Матча', 'DESC']],
            limit: 10
        });
        const history = teamMatches.map(m => {
            const isHome = m.id_Команды_1 === teamId;
            const own = Number(isHome ? m.Счет_1 : m.Счет_2);
            const opp = Number(isHome ? m.Счет_2 : m.Счет_1);
            return {
                id: m.id_Матча,
                date: m.Дата,
                tournament: m.Соревнование?.Название || '',
                opponent: (isHome ? m.Команда2 : m.Команда1)?.Название || 'Неизвестно',
                score: `${own}:${opp}`,
                result: own > opp ? 'Победа' : own === opp ? 'Ничья' : 'Поражение'
            };
        });

        const players = (team.Участники || []).map(p => ({
            id: p.id_Участника,
            name: `${p.Пользователь?.Фамилия || ''} ${p.Пользователь?.Имя || ''}`.trim(),
            role: p.Состоит_в_команде?.Роль_в_команде || 'Игрок',
            joinedAt: p.Состоит_в_команде?.Дата_прихода || null,
            isCaptain: p.id_Участника === team.id_Капитана,
            number: p.id_Участника, // В БД нет номера игрока, используем ID как заглушку
            avatar: `${p.Пользователь?.Имя?.[0] || ''}${p.Пользователь?.Фамилия?.[0] || ''}`,
            photo: p.Пользователь?.Аватар || null,
        }));

        // Кто смотрит страницу: от этого зависят кнопки управления
        const viewer = await getSessionUser(req);
        const viewerParticipant = viewer?.Роль === 'Участник' ? await getParticipant(viewer) : null;
        const isMember = Boolean(viewerParticipant) && players.some(p => p.id === viewerParticipant.id_Участника);
        const pending = viewerParticipant && !isMember
            ? await Приглашение.findOne({ where: { id_Команды: teamId, id_Участника: viewerParticipant.id_Участника, Статус: 'Ожидает' } })
            : null;

        res.json({
            id: teamId,
            name: team.Название,
            description: team.Описание || '',
            sport: team.Вид_спорта?.Название_вида || 'Не указан',
            sportId: team.id_Вида_Спорта,
            captainId: team.id_Капитана,
            coach: team.Тренер && team.Тренер.Пользователь ? {
                firstName: team.Тренер.Пользователь.Имя,
                lastName: team.Тренер.Пользователь.Фамилия,
                rank: team.Тренер.Спортивная_организация || 'Тренер',
                experience: team.Тренер.Стаж_лет ? `${team.Тренер.Стаж_лет} лет` : 'не указан'
            } : null,
            players,
            history,
            viewer: {
                canManage: await canManageTeam(viewer, teamId),
                isTrainer: await isTeamTrainer(viewer, team),
                isMember,
                participantId: viewerParticipant?.id_Участника ?? null,
                canRequestJoin: Boolean(viewerParticipant) && !isMember && !pending,
                pendingType: pending?.Тип || null
            }
        });
    } catch (error) {
        console.error('Ошибка получения деталей команды:', error);
        sendError(res, error);
    }
});



router.get('/players/:id', async (req, res) => {
    //  #swagger.tags = ['Players']
    //  #swagger.summary = 'Детальная информация об игроке'
    try {
        const player = await Участник.findByPk(req.params.id, {
            include: [
                { 
                    model: Пользователь, 
                    attributes: ['Фамилия', 'Имя', 'Отчество', 'Аватар'] 
                },
                { 
                    model: Команда, 
                    as: 'Команды',
                    through: { attributes: [], where: ACTIVE_MEMBER } 
                },
                { 
                    model: Соревнование, 
                    as: 'Соревнования',
                    through: { attributes: [] } 
                }
            ]
        });


        if (!player) {
            return res.status(404).json({ error: 'Игрок не найден' });
        }

        const pid = player.id_Участника;
        const placements = await participantPlacements(pid);
        // Сыгранные матчи (без проходов без соперника)
        const playedMatches = await Матч.findAll({
            where: {
                Статус: 'Завершен',
                id_Участника_1: { [Op.ne]: null },
                id_Участника_2: { [Op.ne]: null },
                [Op.or]: [{ id_Участника_1: pid }, { id_Участника_2: pid }]
            }
        });
        const wins = playedMatches.filter(m => matchOutcome(m, false)?.winner === pid).length;
        const medals = [...placements.values()].filter(p => p.place && p.place <= 3).length;
        // Форматируем ответ для фронтенда
        const response = {
            id: player.id_Участника,
            name: `${player.Пользователь?.Фамилия || ''} ${player.Пользователь?.Имя || ''}`.trim(),
            photo: player.Пользователь?.Аватар || null,
            role: 'Участник',
            age: player.Возраст,
            rank: player.Спортивный_разряд || 'Не указан',
            gender: player.Пол || 'Не указан',
            height: player.Рост,
            weight: player.Вес,
            team: player.Команды?.[0]?.Название || null, // Связь many-to-many
            teamId: player.Команды?.[0]?.id_Команды || null,
            tournamentsHistory: player.Соревнования?.map(t => {
                const p = placements.get(t.id_Соревнования);
                return {
                    id: t.id_Соревнования,
                    title: t.Название,
                    date: t.Дата_проведения,
                    place: p?.place ? `${p.place} из ${p.total}${p.result ? ` (${p.result})` : ''}` : 'Участник',
                    status: t.Статус
                };
            }) || [],
            stats: [
                { label: "Турниров", value: player.Соревнования?.length || 0 },
                { label: "Матчей", value: playedMatches.length },
                { label: "Побед", value: wins },
                { label: "Призовых мест", value: medals },
            ]

        };

        res.json(response);
    } catch (error) {
        console.error('Ошибка получения данных игрока:', error);
        res.status(500).json({ error: error.message });
    }
});

// =====================================================================
// 5. АДМИН-ПАНЕЛЬ (Экран Админ)
// =====================================================================

router.post('/admin/tournaments', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Создать новый турнир'
    //  #swagger.description = 'Доступно только администратору. Создает новое соревнование.'
    /*  #swagger.parameters['body'] = {
            in: 'body',
            description: 'Данные для создания турнира',
            required: true,
            schema: {
                $title: 'Кубок города по футболу',
                $date: '2024-07-20',
                $address: 'ул. Ленина, 1',
                $maxParticipants: 100,
                $judgeId: 1,
                $sportTypeId: 1
            }
    } */
    /*  #swagger.responses[201] = { 
            description: 'Турнир успешно создан.' 
    } */
    try {
        const fields = toTournamentFields(req.body);
        if (!fields.Название || !fields.Дата_проведения) {
            return res.status(400).json({ error: 'Укажите название и дату проведения' });
        }

        const tournament = await Соревнование.create(fields);
        
        res.status(201).json({ message: 'Турнир создан', tournament });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// =====================================================================
// 6. ТУРНИРНЫЕ ТАБЛИЦЫ (Экран Турнирная таблица)
// =====================================================================

router.get('/tournaments/:id/standings', requireAuth, async (req, res) => {
    //  #swagger.tags = ['Tournaments']
    //  #swagger.summary = 'Турнирная (зачетная) таблица'
    //  #swagger.description = 'Места команд или участников. У участников — с привязкой к категории.'
    try {
        const { competition, system, resultType, lowerIsBetter, isTeam } = await loadSetup(req.params.id);
        const where = { id_Соревнования: competition.id_Соревнования };
        const categories = await Категория.findAll({ where, order: [['id_Категории', 'ASC']] });

        const response = {
            system,
            resultType,
            lowerIsBetter,
            isTeam,
            categories: categories.map(c => ({ id: c.id_Категории, name: c.Название })),
            teams: [],
            participants: []
        };

        if (isTeam) {
            const rows = await Таблица_Команд.findAll({
                where,
                include: [{ model: Команда, attributes: ['Название'] }],
                order: [['Номер_места_команды', 'ASC'], ['Очки_команды', 'DESC']]
            });
            response.teams = rows.map(r => ({
                id: r.id_Команды,
                name: r.Команда?.Название || 'Неизвестная команда',
                games: r.Игр,
                wins: r.Побед,
                draws: r.Ничьих,
                losses: r.Поражений,
                goalsFor: r.Забито,
                goalsAgainst: r.Пропущено,
                points: r.Очки_команды,
                place: r.Номер_места_команды
            }));
        } else {
            const rows = await Таблица_Участников.findAll({
                where,
                include: [participantWithUser(undefined)],
                order: [['Номер_места_участника', 'ASC'], ['id_ТаблицаУчастника', 'ASC']]
            });
            response.participants = rows.map(r => ({
                id: r.id_Участника,
                name: matchSideName(null, r.Участник, 'Неизвестно'),
                categoryId: r.id_Категории,
                result: r.Результат,
                points: r.Очки_участника != null ? Number(r.Очки_участника) : null,
                place: r.Номер_места_участника
            }));
        }

        res.json(response);
    } catch (error) {
        sendError(res, error);
    }
});

router.get('/tournaments/:id/bracket', requireAuth, async (req, res) => {
    //  #swagger.tags = ['Tournaments']
    //  #swagger.summary = 'Турнирная сетка (дерево этапов с матчами)'
    try {
        const { competition, system, isTeam } = await loadSetup(req.params.id);
        const where = { id_Соревнования: competition.id_Соревнования };

        const nodes = await Турнирная_Сетка.findAll({ where, order: [['Уровень_вложенности', 'ASC'], ['id_Сетки', 'ASC']] });
        const matches = await Матч.findAll({
            where,
            include: MATCH_SIDES_INCLUDE,
            order: [['Номер_в_этапе', 'ASC'], ['id_Матча', 'ASC']]
        });

        // Собираем дерево: у каждого узла — вложенные этапы и свои матчи
        const byId = new Map(nodes.map(n => [n.id_Сетки, {
            id: n.id_Сетки,
            name: n.Название_этапа,
            level: n.Уровень_вложенности,
            categoryId: n.id_Категории,
            parentId: n.id_Родительской_Сетки,
            children: [],
            matches: []
        }]));
        for (const m of matches) byId.get(m.id_Сетки)?.matches.push(formatMatch(m, isTeam));

        const roots = [];
        for (const node of byId.values()) {
            const parent = byId.get(node.parentId);
            if (parent) parent.children.push(node);
            else roots.push(node);
        }

        res.json({ system, isTeam, roots });
    } catch (error) {
        sendError(res, error);
    }
});





router.get('/tournaments/:id', async (req, res) => {
    //  #swagger.tags = ['Tournaments']
    //  #swagger.summary = 'Информация о турнире'
    try {
        const tournament = await Соревнование.findByPk(req.params.id);
        if (!tournament) {
            return res.status(404).json({ error: 'Турнир не найден' });
        }
        res.json(tournament);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});



// =====================================================================
// 7. АДМИН: УПРАВЛЕНИЕ ТУРНИРАМИ (Редактирование и Удаление)
// =====================================================================

router.put('/admin/tournaments/:id', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Редактировать турнир'
    try {
        const tournament = await Соревнование.findByPk(req.params.id);
        if (!tournament) return res.status(404).json({ error: 'Турнир не найден' });

        // Обновляются только переданные поля
        const fields = toTournamentFields(req.body);

        // Новое начало не может быть позже уже назначенных матчей
        const newStart = stamp(
            fields.Дата_проведения !== undefined ? fields.Дата_проведения : tournament.Дата_проведения,
            fields.Время_проведения !== undefined ? fields.Время_проведения : tournament.Время_проведения
        );
        const pending = await Матч.findAll({
            where: { id_Соревнования: tournament.id_Соревнования, Статус: 'Ожидает', Дата: { [Op.ne]: null } },
            attributes: ['Дата', 'Время']
        });
        const earliest = pending.map(m => stamp(m.Дата, m.Время)).sort()[0];
        if (newStart && earliest && earliest < newStart) {
            return res.status(400).json({
                error: `Есть матчи раньше нового начала (первый — ${formatStamp(earliest)}). Сначала перенесите их в расписании.`
            });
        }

        // Обновляются только переданные поля
        await tournament.update(fields);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

router.delete('/admin/tournaments/:id', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Удалить турнир'
    try {
        const tournament = await Соревнование.findByPk(req.params.id);
        if (!tournament) return res.status(404).json({ error: 'Турнир не найден' });
        // Заявки, категории, сетка, матчи, таблицы и победители
        // удаляются каскадно на уровне БД (ON DELETE CASCADE)
        await tournament.destroy();
        await removeImage(tournament.Изображение);
        res.json({ message: 'Турнир удален' });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});


// =====================================================================
// 7.1. АДМИН: ЗАЯВКИ И КАТЕГОРИИ СОРЕВНОВАНИЯ
// =====================================================================

router.get('/admin/tournaments/:id/applications', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Заявки и категории соревнования'
    try {
        const competition = await Соревнование.findByPk(req.params.id);
        if (!competition) return res.status(404).json({ error: 'Соревнование не найдено' });
        const where = { id_Соревнования: competition.id_Соревнования };
        const onDate = competition.Дата_проведения || todayISO();

        const [categories, participantApps, teamApps] = await Promise.all([
            Категория.findAll({ where, order: [['id_Категории', 'ASC']] }),
            Участник_в_соревновании.findAll({
                where,
                include: [{
                    model: Участник,
                    include: [{ model: Пользователь, attributes: ['Фамилия', 'Имя', 'Отчество', 'Email'] }]
                }],
                order: [['Дата_заявки', 'ASC']]
            }),
            Команда_в_соревновании.findAll({
                where,
                include: [{
                    model: Команда,
                    attributes: ['id_Команды', 'Название'],
                    include: [{ model: Тренер, include: [{ model: Пользователь, attributes: ['Фамилия', 'Имя'] }] }]
                }],
                order: [['Дата_заявки', 'ASC']]
            })
        ]);

        const membersCount = await countTeamMembers(teamApps.map(a => a.id_Команды));

        res.json({
            tournament: {
                id: competition.id_Соревнования,
                title: competition.Название,
                format: competition.Формат_участия,
                status: competition.Статус,
                maxParticipants: competition.Макс_участников,
                ageLimit: competition.Ограничение_по_возрасту
            },
            categories,
            participants: participantApps.map(a => {
                const p = a.Участник;
                const facts = p ? participantFacts(p, onDate) : {};
                return {
                    id: a.id_Участника,
                    name: p?.Пользователь ? `${p.Пользователь.Фамилия} ${p.Пользователь.Имя}` : 'Неизвестно',
                    email: p?.Пользователь?.Email || '',
                    age: facts.age ?? null,
                    gender: facts.gender,
                    weight: facts.weight,
                    disability: facts.disability,
                    rank: p?.Спортивный_разряд || null,
                    categoryId: a.id_Категории,
                    status: a.Статус_заявки,
                    appliedAt: a.Дата_заявки
                };
            }),
            teams: teamApps.map(a => ({
                id: a.id_Команды,
                name: a.Команда?.Название || 'Неизвестно',
                coach: a.Команда?.Тренер?.Пользователь
                    ? `${a.Команда.Тренер.Пользователь.Фамилия} ${a.Команда.Тренер.Пользователь.Имя}`
                    : null,
                membersCount: membersCount[a.id_Команды] || 0,
                status: a.Статус_заявки,
                appliedAt: a.Дата_заявки
            }))
        });
    } catch (error) {
        sendError(res, error);
    }
});

router.put('/admin/tournaments/:id/applications/participants/:participantId', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Изменить статус или категорию личной заявки'
    try {
        const application = await Участник_в_соревновании.findOne({
            where: { id_Соревнования: req.params.id, id_Участника: req.params.participantId }
        });
        if (!application) return res.status(404).json({ error: 'Заявка не найдена' });

        const { status, categoryId } = req.body;
        const updates = {};

        if (status !== undefined) {
            if (!APPLICATION_STATUSES.includes(status)) return res.status(400).json({ error: 'Недопустимый статус заявки' });
            updates.Статус_заявки = status;
        }
        if (categoryId !== undefined) {
            if (categoryId === null || categoryId === '') {
                updates.id_Категории = null;
            } else {
                // Категория должна принадлежать этому же соревнованию
                const category = await Категория.findOne({
                    where: { id_Категории: categoryId, id_Соревнования: req.params.id }
                });
                if (!category) return res.status(400).json({ error: 'Категория не найдена в этом соревновании' });
                updates.id_Категории = category.id_Категории;
            }
        }

        await application.update(updates);
        res.json({ message: 'Заявка обновлена' });
    } catch (error) {
        sendError(res, error);
    }
});

router.put('/admin/tournaments/:id/applications/teams/:teamId', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Изменить статус заявки команды'
    try {
        const { status } = req.body;
        if (!APPLICATION_STATUSES.includes(status)) return res.status(400).json({ error: 'Недопустимый статус заявки' });

        const application = await Команда_в_соревновании.findOne({
            where: { id_Соревнования: req.params.id, id_Команды: req.params.teamId }
        });
        if (!application) return res.status(404).json({ error: 'Заявка не найдена' });

        await application.update({ Статус_заявки: status });
        res.json({ message: 'Заявка обновлена' });
    } catch (error) {
        sendError(res, error);
    }
});

router.post('/admin/tournaments/:id/categories', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Добавить категорию зачета'
    try {
        const competition = await Соревнование.findByPk(req.params.id);
        if (!competition) return res.status(404).json({ error: 'Соревнование не найдено' });

        const category = await Категория.create({
            ...toCategoryFields(req.body),
            id_Соревнования: competition.id_Соревнования
        });
        res.status(201).json({ message: 'Категория добавлена', category });
    } catch (error) {
        sendError(res, error);
    }
});

router.delete('/admin/categories/:id', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Удалить категорию зачета'
    try {
        // Заявки этой категории не удаляются: у них станет id_Категории = NULL (ON DELETE SET NULL)
        const deleted = await Категория.destroy({ where: { id_Категории: req.params.id } });
        if (!deleted) return res.status(404).json({ error: 'Категория не найдена' });
        res.json({ message: 'Категория удалена' });
    } catch (error) {
        sendError(res, error);
    }
});

router.post('/admin/tournaments/:id/categories/reassign', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Распределить заявки без категории'
    //  #swagger.description = 'Категории, выбранные вручную, не меняются.'
    try {
        const competition = await Соревнование.findByPk(req.params.id);
        if (!competition) return res.status(404).json({ error: 'Соревнование не найдено' });

        const categories = await Категория.findAll({ where: { id_Соревнования: competition.id_Соревнования } });
        const applications = await Участник_в_соревновании.findAll({
            where: {
                id_Соревнования: competition.id_Соревнования,
                id_Категории: null,
                Статус_заявки: { [Op.ne]: 'Отклонена' }
            },
            include: [Участник]
        });

        const onDate = competition.Дата_проведения || todayISO();
        let assigned = 0;
        let unmatched = 0;
        for (const application of applications) {
            const category = application.Участник
                ? pickCategory(categories, participantFacts(application.Участник, onDate))
                : null;
            if (category) {
                await application.update({ id_Категории: category.id_Категории });
                assigned++;
            } else {
                unmatched++;
            }
        }

        res.json({ message: `Распределено: ${assigned}. Не подошли ни под одну категорию: ${unmatched}`, assigned, unmatched });
    } catch (error) {
        sendError(res, error);
    }
});


// =====================================================================
// 7.2. АДМИН: ПРОВЕДЕНИЕ И ЗАЧЕТ
// =====================================================================

router.get('/admin/tournaments/:id/scoring', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Состояние зачета соревнования'
    try {
        const { competition, system, resultType, isTeam } = await loadSetup(req.params.id);
        const where = { id_Соревнования: competition.id_Соревнования };
        const approvedWhere = { ...where, Статус_заявки: 'Одобрена' };

        const [approvedCount, matchesTotal, matchesFinished, gridCount, resultsCount] = await Promise.all([
            isTeam ? Команда_в_соревновании.count({ where: approvedWhere }) : Участник_в_соревновании.count({ where: approvedWhere }),
            Матч.count({ where }),
            Матч.count({ where: { ...where, Статус: 'Завершен' } }),
            Турнирная_Сетка.count({ where }),
            Таблица_Участников.count({ where })
        ]);

        res.json({
            system,
            resultType,
            isTeam,
            status: competition.Статус,
            judgeAssigned: Boolean(competition.id_Судьи),
            approvedCount,
            matchesTotal,
            matchesFinished,
            hasBracket: gridCount > 0,
            resultsCount
        });
    } catch (error) {
        sendError(res, error);
    }
});

router.post('/admin/tournaments/:id/bracket/generate', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Сформировать сетку из одобренных заявок (жеребьевка)'
    try {
        const result = await generateBracket(req.params.id);
        res.json({ message: `Сетка сформирована: сеток ${result.groups}, матчей ${result.matches}`, ...result });
    } catch (error) {
        sendError(res, error);
    }
});

router.post('/admin/tournaments/:id/recalculate', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Пересчитать таблицу'
    try {
        await sequelize.transaction((t) => recalculate(req.params.id, t));
        res.json({ message: 'Таблица пересчитана' });
    } catch (error) {
        sendError(res, error);
    }
});

router.post('/admin/tournaments/:id/finish', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Завершить соревнование и зафиксировать победителей'
    try {
        const unfinished = await Матч.count({
            where: { id_Соревнования: req.params.id, Статус: { [Op.ne]: 'Завершен' } }
        });
        if (unfinished && !req.body?.force) {
            return res.status(409).json({
                error: `Не сыграно матчей: ${unfinished}. Все равно завершить соревнование?`,
                code: 'UNFINISHED_MATCHES'
            });
        }

        await sequelize.transaction(async (t) => {
            const competition = await Соревнование.findByPk(req.params.id, { transaction: t });
            if (!competition) throw httpError(404, 'Соревнование не найдено');
            await competition.update({ Статус: 'Завершен' }, { transaction: t });
            await recalculate(competition.id_Соревнования, t);
        });

        res.json({ message: 'Соревнование завершено, победители определены' });
    } catch (error) {
        sendError(res, error);
    }
});


router.put('/admin/tournaments/:id/image', singleImage, async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Загрузить изображение соревнования (multipart, поле image)'
    try {
        const tournament = await Соревнование.findByPk(req.params.id);
        if (!tournament) return res.status(404).json({ error: 'Турнир не найден' });
        const image = await replaceImage(tournament, 'Изображение', req.file, 'competitions');
        res.json({ message: 'Изображение загружено', image });
    } catch (error) {
        sendError(res, error);
    }
});

router.delete('/admin/tournaments/:id/image', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Удалить изображение соревнования'
    try {
        const tournament = await Соревнование.findByPk(req.params.id);
        if (!tournament) return res.status(404).json({ error: 'Турнир не найден' });
        await clearImage(tournament, 'Изображение');
        res.json({ message: 'Изображение удалено' });
    } catch (error) {
        sendError(res, error);
    }
});


// =====================================================================
// 7.3. АДМИН: РАСПИСАНИЕ МАТЧЕЙ
// =====================================================================

router.put('/admin/tournaments/:id/schedule', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Изменить дату и время матчей'
    //  #swagger.description = 'matches: [{ id, date: "YYYY-MM-DD", time: "HH:MM" }]. Не раньше начала соревнования и не раньше предыдущего этапа.'
    try {
        const items = Array.isArray(req.body.matches) ? req.body.matches : [];
        if (!items.length) return res.status(400).json({ error: 'Нет изменений' });

        const result = await sequelize.transaction(async (t) => {
            const competition = await Соревнование.findByPk(req.params.id, { transaction: t });
            if (!competition) throw httpError(404, 'Соревнование не найдено');
            if (['Завершен', 'Отменен'].includes(competition.Статус)) {
                throw httpError(400, 'Расписание завершенного или отмененного соревнования менять нельзя');
            }
            const start = stamp(competition.Дата_проведения, competition.Время_проведения);

            const matches = await Матч.findAll({
                where: { id_Соревнования: competition.id_Соревнования },
                include: [{ model: Турнирная_Сетка, attributes: ['Название_этапа'] }],
                transaction: t
            });
            const byId = new Map(matches.map(m => [m.id_Матча, m]));
            const label = (m) => `«${m.Турнирная_Сетка?.Название_этапа || 'Этап'}, матч ${m.Номер_в_этапе || m.id_Матча}»`;

            // Новое расписание поверх текущего
            const planned = new Map(matches.map(m => [m.id_Матча, stamp(m.Дата, m.Время)]));
            const changed = [];

            for (const item of items) {
                const m = byId.get(Number(item.id));
                if (!m) throw httpError(400, 'Матч не относится к этому соревнованию');
                if (!/^\d{4}-\d{2}-\d{2}$/.test(item.date || '') || !/^\d{2}:\d{2}$/.test(item.time || '')) {
                    throw httpError(400, `${label(m)}: укажите дату и время`);
                }
                const value = stamp(item.date, item.time);
                if (value === planned.get(m.id_Матча)) continue;
                if (m.Статус !== 'Ожидает') {
                    throw httpError(400, `${label(m)}: матч уже ${m.Статус === 'Идет' ? 'идет' : 'сыгран'}, время менять нельзя`);
                }
                if (start && value < start) {
                    throw httpError(400, `${label(m)}: не раньше начала соревнования (${formatStamp(start)})`);
                }
                planned.set(m.id_Матча, value);
                changed.push({ m, date: item.date, time: item.time });
            }
            if (!changed.length) return { count: 0, warnings: [] };

            // Следующий этап не раньше матчей, из которых в него выходят
            const changedIds = new Set(changed.map(c => c.m.id_Матча));
            for (const m of matches) {
                const next = m.id_Следующего_Матча ? byId.get(m.id_Следующего_Матча) : null;
                if (!next || !(changedIds.has(m.id_Матча) || changedIds.has(next.id_Матча))) continue;
                const before = planned.get(m.id_Матча);
                const after = planned.get(next.id_Матча);
                if (before && after && after < before) {
                    throw httpError(400, `${label(next)} (${formatStamp(after)}) не может начинаться раньше, чем ${label(m)} (${formatStamp(before)})`);
                }
            }

            for (const c of changed) {
                await c.m.update({ Дата: c.date, Время: c.time }, { transaction: t });
            }

            // Пересечения у одного судьи — только предупреждение (могут быть разные площадки)
            const slots = new Map();
            for (const m of matches) {
                const value = planned.get(m.id_Матча);
                if (m.Статус === 'Завершен' || !m.id_Судьи || !value) continue;
                const key = `${m.id_Судьи}|${value}`;
                slots.set(key, (slots.get(key) || 0) + 1);
            }
            const overlaps = [...slots.values()].filter(n => n > 1).length;
            const warnings = overlaps ? [`у судьи есть матчи в одно и то же время (${overlaps})`] : [];

            return { count: changed.length, warnings };
        });

        res.json({
            message: result.count ? `Расписание сохранено, изменено матчей: ${result.count}` : 'Изменений нет',
            warnings: result.warnings
        });
    } catch (error) {
        sendError(res, error);
    }
});




// =====================================================================
// 8. АДМИН: СПИСКИ ПОЛЬЗОВАТЕЛЕЙ, СУДЕЙ, КОМАНД
// =====================================================================

router.get('/admin/users', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Список всех пользователей'
    try {
        const users = await Пользователь.findAll({
            attributes: { exclude: ['Пароль'] }, // Не отдаем пароли на фронт
            include: [{ model: Участник, attributes: ['id_Участника', 'Спортивный_разряд'] }],
            order: [['Фамилия', 'ASC'], ['Имя', 'ASC']]
        });
        res.json(users);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});




router.get('/teams', async (req, res) => {
    //  #swagger.tags = ['Teams']
    //  #swagger.summary = 'Список всех команд'
    try {
        const teams = await Команда.findAll();
        res.json(teams);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// =====================================================================
// 8.1. УПРАВЛЕНИЕ КОМАНДАМИ И ПРИГЛАШЕНИЯ
// =====================================================================

router.put('/teams/:id', requireAuth, async (req, res) => {
    //  #swagger.tags = ['Teams']
    //  #swagger.summary = 'Изменить команду (название, описание, капитан)'
    try {
        const team = await Команда.findByPk(req.params.id);
        if (!team) return res.status(404).json({ error: 'Команда не найдена' });
        if (!(await canManageTeam(req.user, team.id_Команды))) {
            return res.status(403).json({ error: 'Изменять команду могут только ее тренер и капитан' });
        }

        const updates = {};
        if (req.body.name !== undefined) updates.Название = await validateTeamName(req.body.name, team.id_Команды);
        if (req.body.description !== undefined) updates.Описание = String(req.body.description).trim() || null;
        if (req.body.captainId !== undefined) {
            if (!(await isTeamTrainer(req.user, team))) {
                return res.status(403).json({ error: 'Капитана назначает тренер команды' });
            }
            const captainId = req.body.captainId ? Number(req.body.captainId) : null;
            if (captainId && !(await isActiveMember(team.id_Команды, captainId))) {
                return res.status(400).json({ error: 'Капитаном можно назначить только игрока из текущего состава' });
            }
            updates.id_Капитана = captainId;
        }

        await team.update(updates);
        res.json({ message: 'Команда обновлена' });
    } catch (error) {
        sendError(res, error);
    }
});

router.put('/teams/:id/members/:participantId', requireAuth, async (req, res) => {
    //  #swagger.tags = ['Teams']
    //  #swagger.summary = 'Изменить роль игрока в команде'
    try {
        if (!(await canManageTeam(req.user, req.params.id))) {
            return res.status(403).json({ error: 'Изменять состав могут только тренер и капитан' });
        }
        const role = String(req.body.role || '').trim();
        if (!role || role.length > 50) return res.status(400).json({ error: 'Укажите роль (до 50 символов)' });

        const membership = await Состоит_в_команде.findOne({
            where: { id_Команды: req.params.id, id_Участника: req.params.participantId, ...ACTIVE_MEMBER }
        });
        if (!membership) return res.status(404).json({ error: 'Игрок не найден в составе' });

        await membership.update({ Роль_в_команде: role });
        res.json({ message: 'Роль изменена' });
    } catch (error) {
        sendError(res, error);
    }
});

router.delete('/teams/:id/members/:participantId', requireAuth, async (req, res) => {
    //  #swagger.tags = ['Teams']
    //  #swagger.summary = 'Исключить игрока или покинуть команду'
    try {
        const teamId = Number(req.params.id);
        const participantId = Number(req.params.participantId);

        const own = await getParticipant(req.user);
        const isSelf = Boolean(own) && own.id_Участника === participantId;
        if (!isSelf && !(await canManageTeam(req.user, teamId))) {
            return res.status(403).json({ error: 'Исключать игроков могут только тренер и капитан' });
        }

        const membership = await Состоит_в_команде.findOne({
            where: { id_Команды: teamId, id_Участника: participantId, ...ACTIVE_MEMBER }
        });
        if (!membership) return res.status(404).json({ error: 'Игрок не найден в составе' });

        await sequelize.transaction(async (t) => {
            // Запись не удаляем: история выступлений игрока сохраняется
            await membership.update({
                Дата_ухода: todayISO(),
                Причина_ухода: String(req.body?.reason || '').trim() || (isSelf ? 'Покинул команду' : 'Исключен из команды')
            }, { transaction: t });
            // Ушедший капитан перестает быть капитаном
            await Команда.update({ id_Капитана: null }, { where: { id_Команды: teamId, id_Капитана: participantId }, transaction: t });
        });

        res.json({ message: isSelf ? 'Вы покинули команду' : 'Игрок исключен из команды' });
    } catch (error) {
        sendError(res, error);
    }
});

router.post('/teams/:id/invitations', requireAuth, async (req, res) => {
    //  #swagger.tags = ['Teams']
    //  #swagger.summary = 'Пригласить участника в команду по email'
    try {
        const teamId = Number(req.params.id);
        if (!(await canManageTeam(req.user, teamId))) {
            return res.status(403).json({ error: 'Приглашать игроков могут только тренер и капитан' });
        }

        const user = await Пользователь.findOne({ where: { Email: normalizeEmail(req.body.email) } });
        const participant = user && user.Роль === 'Участник' && user.Статус_пользователя === 'Активен'
            ? await getParticipant(user)
            : null;
        if (!participant) return res.status(404).json({ error: 'Участник с таким email не найден' });

        if (await isActiveMember(teamId, participant.id_Участника)) {
            return res.status(409).json({ error: 'Этот игрок уже в команде' });
        }
        const pending = await Приглашение.findOne({
            where: { id_Команды: teamId, id_Участника: participant.id_Участника, Статус: 'Ожидает' }
        });
        if (pending) {
            return res.status(409).json({
                error: pending.Тип === 'Запрос'
                    ? 'Игрок уже подал запрос в команду — примите его в разделе «Приглашения»'
                    : 'Приглашение этому игроку уже отправлено'
            });
        }

        await Приглашение.create({ id_Команды: teamId, id_Участника: participant.id_Участника, Тип: 'Приглашение' });
        res.status(201).json({ message: `Приглашение отправлено: ${user.Фамилия} ${user.Имя}` });
    } catch (error) {
        sendError(res, error);
    }
});

router.post('/teams/:id/join-requests', requireAuth, async (req, res) => {
    //  #swagger.tags = ['Teams']
    //  #swagger.summary = 'Подать запрос на вступление в команду'
    try {
        if (req.user.Роль !== 'Участник') {
            return res.status(403).json({ error: 'Запрос на вступление может подать только участник' });
        }
        const participant = await getParticipant(req.user);
        if (!participant) return res.status(400).json({ error: 'Профиль участника не найден' });

        const team = await Команда.findByPk(req.params.id);
        if (!team) return res.status(404).json({ error: 'Команда не найдена' });

        if (await isActiveMember(team.id_Команды, participant.id_Участника)) {
            return res.status(409).json({ error: 'Вы уже в этой команде' });
        }
        const pending = await Приглашение.findOne({
            where: { id_Команды: team.id_Команды, id_Участника: participant.id_Участника, Статус: 'Ожидает' }
        });
        if (pending) {
            return res.status(409).json({
                error: pending.Тип === 'Приглашение'
                    ? 'Вас уже пригласили в эту команду — примите приглашение в профиле'
                    : 'Запрос уже отправлен'
            });
        }

        await Приглашение.create({ id_Команды: team.id_Команды, id_Участника: participant.id_Участника, Тип: 'Запрос' });
        res.status(201).json({ message: 'Запрос отправлен тренеру команды' });
    } catch (error) {
        sendError(res, error);
    }
});

router.get('/me/invitations', requireAuth, async (req, res) => {
    //  #swagger.tags = ['Teams']
    //  #swagger.summary = 'Мои приглашения и запросы: входящие и отправленные'
    try {
        const pending = { Статус: 'Ожидает' };
        const order = [['Дата_создания', 'DESC']];
        const result = { incoming: [], outgoing: [] };

        // Как участник: приглашения мне (входящие) и мои запросы (отправленные)
        const participant = req.user.Роль === 'Участник' ? await getParticipant(req.user) : null;
        if (participant) {
            const mine = await Приглашение.findAll({ where: { ...pending, id_Участника: participant.id_Участника }, include: INVITATION_INCLUDE, order });
            for (const inv of mine) {
                if (inv.Тип === 'Приглашение') result.incoming.push(formatInvitation(inv, 'incoming'));
                else result.outgoing.push(formatInvitation(inv, 'outgoing'));
            }
        }

        // Как тренер или капитан: запросы в мои команды (входящие) и мои приглашения (отправленные)
        const teamIds = await getManagedTeamIds(req.user);
        if (teamIds.length) {
            const teamInvitations = await Приглашение.findAll({ where: { ...pending, id_Команды: teamIds }, include: INVITATION_INCLUDE, order });
            for (const inv of teamInvitations) {
                if (inv.Тип === 'Запрос') result.incoming.push(formatInvitation(inv, 'incoming'));
                else result.outgoing.push(formatInvitation(inv, 'outgoing'));
            }
        }

        res.json(result);
    } catch (error) {
        sendError(res, error);
    }
});

router.put('/invitations/:id', requireAuth, async (req, res) => {
    //  #swagger.tags = ['Teams']
    //  #swagger.summary = 'Принять или отклонить приглашение / запрос'
    try {
        const accept = Boolean(req.body.accept);

        const message = await sequelize.transaction(async (t) => {
            const inv = await Приглашение.findByPk(req.params.id, { transaction: t, lock: t.LOCK.UPDATE });
            if (!inv || inv.Статус !== 'Ожидает') throw httpError(404, 'Приглашение не найдено или уже обработано');

            // Приглашение принимает сам игрок, запрос — тренер или капитан команды
            if (inv.Тип === 'Приглашение') {
                const participant = await getParticipant(req.user);
                if (!participant || participant.id_Участника !== inv.id_Участника) throw httpError(403, 'Это приглашение адресовано другому игроку');
            } else if (!(await canManageTeam(req.user, inv.id_Команды))) {
                throw httpError(403, 'Запросы рассматривают тренер и капитан команды');
            }

            if (accept) await addTeamMember(inv.id_Команды, inv.id_Участника, t);
            await inv.update({ Статус: accept ? 'Принято' : 'Отклонено' }, { transaction: t });

            if (!accept) return inv.Тип === 'Приглашение' ? 'Приглашение отклонено' : 'Запрос отклонен';
            return inv.Тип === 'Приглашение' ? 'Вы вступили в команду' : 'Игрок добавлен в команду';
        });

        res.json({ message });
    } catch (error) {
        sendError(res, error);
    }
});

router.delete('/invitations/:id', requireAuth, async (req, res) => {
    //  #swagger.tags = ['Teams']
    //  #swagger.summary = 'Отменить отправленное приглашение / запрос'
    try {
        const inv = await Приглашение.findByPk(req.params.id);
        if (!inv || inv.Статус !== 'Ожидает') return res.status(404).json({ error: 'Приглашение не найдено или уже обработано' });

        // Отменяет тот, кто отправил: приглашение — команда, запрос — игрок
        if (inv.Тип === 'Приглашение') {
            if (!(await canManageTeam(req.user, inv.id_Команды))) return res.status(403).json({ error: 'Нет прав' });
        } else {
            const participant = await getParticipant(req.user);
            if (!participant || participant.id_Участника !== inv.id_Участника) return res.status(403).json({ error: 'Нет прав' });
        }

        await inv.destroy();
        res.json({ message: inv.Тип === 'Приглашение' ? 'Приглашение отменено' : 'Запрос отменен' });
    } catch (error) {
        sendError(res, error);
    }
});

// --- Профиль тренера ---

router.get('/me/coach', requireRole('Тренер'), async (req, res) => {
    //  #swagger.tags = ['Coach']
    //  #swagger.summary = 'Профиль тренера'
    try {
        const trainer = await getTrainer(req.user);
        if (!trainer) return res.status(404).json({ error: 'Профиль тренера не найден' });
        res.json({
            organization: trainer.Спортивная_организация || '',
            experience: trainer.Стаж_лет ?? '',
            sportId: trainer.id_Вида_Спорта ?? ''
        });
    } catch (error) {
        sendError(res, error);
    }
});

router.put('/me/coach', requireRole('Тренер'), async (req, res) => {
    //  #swagger.tags = ['Coach']
    //  #swagger.summary = 'Сохранить профиль тренера'
    try {
        const trainer = await getTrainer(req.user);
        if (!trainer) return res.status(404).json({ error: 'Профиль тренера не найден' });

        const { organization, experience, sportId } = req.body;
        const years = experience === '' || experience == null ? null : Number(experience);
        if (years != null && (!Number.isInteger(years) || years < 0 || years > 80)) {
            return res.status(400).json({ error: 'Стаж — целое число лет от 0 до 80' });
        }
        const sport = sportId ? Number(sportId) : null;
        if (sport && !(await Вид_спорта.findByPk(sport))) return res.status(400).json({ error: 'Вид спорта не найден' });

        await trainer.update({
            Спортивная_организация: String(organization || '').trim() || null,
            Стаж_лет: years,
            id_Вида_Спорта: sport,
            Дата_посл_изменения_профиля: todayISO()
        });
        res.json({ message: 'Профиль тренера сохранен' });
    } catch (error) {
        sendError(res, error);
    }
});

// =====================================================================
// 8.2. АДМИН: КОМАНДЫ И ТРЕНЕРЫ
// =====================================================================

router.get('/admin/teams', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Список команд с тренерами'
    try {
        const teams = await Команда.findAll({
            include: [
                { model: Вид_спорта, attributes: ['Название_вида'] },
                { model: Тренер, include: [{ model: Пользователь, attributes: ['Фамилия', 'Имя'] }] }
            ],
            order: [['Название', 'ASC']]
        });
        const counts = await countTeamMembers(teams.map(t => t.id_Команды));

        res.json(teams.map(t => ({
            id: t.id_Команды,
            name: t.Название,
            description: t.Описание || '',
            sportId: t.id_Вида_Спорта,
            sport: t.Вид_спорта?.Название_вида || null,
            trainerId: t.id_Тренера,
            trainerName: t.Тренер?.Пользователь ? `${t.Тренер.Пользователь.Фамилия} ${t.Тренер.Пользователь.Имя}` : null,
            membersCount: counts[t.id_Команды] || 0
        })));
    } catch (error) {
        sendError(res, error);
    }
});



router.post('/admin/teams', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Создать команду и (необязательно) назначить тренера'
    try {
        const name = await validateTeamName(req.body.name);
        const sportId = Number(req.body.sportId);
        if (!sportId || !(await Вид_спорта.findByPk(sportId))) {
            return res.status(400).json({ error: 'Выберите вид спорта' });
        }
        const trainerId = await resolveTrainerId(req.body.trainerId);

        const team = await Команда.create({
            Название: name,
            Описание: String(req.body.description || '').trim() || null,
            id_Вида_Спорта: sportId,
            id_Тренера: trainerId
        });
        res.status(201).json({ message: 'Команда создана', team: { id: team.id_Команды, name: team.Название } });
    } catch (error) {
        sendError(res, error);
    }
});

router.put('/admin/teams/:id/trainer', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Назначить или снять тренера команды'
    try {
        const team = await Команда.findByPk(req.params.id);
        if (!team) return res.status(404).json({ error: 'Команда не найдена' });

        const trainerId = await resolveTrainerId(req.body.trainerId);
        await team.update({ id_Тренера: trainerId });
        res.json({ message: trainerId ? 'Тренер назначен' : 'Тренер снят с команды' });
    } catch (error) {
        sendError(res, error);
    }
});

router.delete('/admin/teams/:id', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Удалить команду (только без истории выступлений)'
    try {
        const team = await Команда.findByPk(req.params.id);
        if (!team) return res.status(404).json({ error: 'Команда не найдена' });

        const teamId = team.id_Команды;
        const [applications, results, matches] = await Promise.all([
            Команда_в_соревновании.count({ where: { id_Команды: teamId } }),
            Таблица_Команд.count({ where: { id_Команды: teamId } }),
            Матч.count({ where: { [Op.or]: [{ id_Команды_1: teamId }, { id_Команды_2: teamId }] } })
        ]);
        // Удаление стерло бы заявки, таблицы и протоколы соревнований
        if (applications || results || matches) {
            return res.status(409).json({ error: 'Команда участвовала в соревнованиях: удалить ее нельзя, иначе пропадут результаты' });
        }

        // Состав и приглашения удаляются каскадно (ON DELETE CASCADE)
        await team.destroy();
        res.json({ message: 'Команда удалена' });
    } catch (error) {
        sendError(res, error);
    }
});

// =====================================================================
// 8.3. АДМИН: СУДЬИ И ТРЕНЕРЫ
// =====================================================================

router.post('/admin/staff', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Создать учетную запись судьи или тренера'
    try {
        const { role, password } = req.body;
        if (!['Судья', 'Тренер'].includes(role)) return res.status(400).json({ error: 'Роль: Судья или Тренер' });

        const firstName = String(req.body.firstName || '').trim();
        const lastName = String(req.body.lastName || '').trim();
        const email = normalizeEmail(req.body.email);
        if (!firstName || !lastName) return res.status(400).json({ error: 'Укажите имя и фамилию' });
        if (!isValidEmail(email)) return res.status(400).json({ error: 'Некорректный email' });
        const passwordError = validatePassword(password, email);
        if (passwordError) return res.status(400).json({ error: passwordError });
        if (await Пользователь.findOne({ where: { Email: email } })) {
            return res.status(409).json({ error: 'Пользователь с таким email уже существует. Назначьте его через вкладку «Пользователи».' });
        }

        const fields = await staffFields(req.body, role);
        const passwordHash = await bcrypt.hash(password, 10);

        await sequelize.transaction(async (t) => {
            const user = await Пользователь.create({
                Логин: await uniqueLogin(email, t),
                Пароль: passwordHash,
                Фамилия: lastName,
                Имя: firstName,
                Email: email,
                Email_Подтвержден: true, // учетную запись создал администратор
                Роль: role
            }, { transaction: t });

            if (role === 'Судья') {
                await Судья.create({ id_Пользователя: user.id_Пользователя, ...fields }, { transaction: t });
            } else {
                await Тренер.create({ id_Пользователя: user.id_Пользователя, Дата_регистрации: todayISO(), ...fields }, { transaction: t });
            }
        });

        res.status(201).json({ message: `${role === 'Судья' ? 'Судья' : 'Тренер'} ${lastName} ${firstName} добавлен. Сообщите ему email и пароль для входа.` });
    } catch (error) {
        sendError(res, error);
    }
});

router.get('/admin/judges', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Список судей'
    try {
        const judges = await Судья.findAll({
            include: [
                { model: Пользователь, attributes: ['Фамилия', 'Имя', 'Email', 'Статус_пользователя'] },
                { model: Вид_спорта, attributes: ['Название_вида'] }
            ],
            order: [[Пользователь, 'Фамилия', 'ASC']]
        });
        const [matchCounts, competitionCounts] = await Promise.all([countBy(Матч, 'id_Судьи'), countBy(Соревнование, 'id_Судьи')]);

        res.json(judges.map(j => ({
            id: j.id_Судьи,
            userId: j.id_Пользователя,
            name: j.Пользователь ? `${j.Пользователь.Фамилия} ${j.Пользователь.Имя}` : 'Неизвестно',
            email: j.Пользователь?.Email || '',
            active: j.Пользователь?.Статус_пользователя === 'Активен',
            sportId: j.id_Вида_Спорта,
            sport: j.Вид_спорта?.Название_вида || null,
            category: j.Категория_судьи || 'Не указана', // для старых экранов
            categoryValue: j.Категория_судьи || '',
            experienceYears: j.Стаж_лет,
            experience: j.Стаж_лет ? `${j.Стаж_лет} лет` : 'Не указан',
            organization: j.Организация || '',
            competitions: competitionCounts[j.id_Судьи] || 0,
            matches: matchCounts[j.id_Судьи] || 0
        })));
    } catch (error) {
        sendError(res, error);
    }
});

router.put('/admin/judges/:id', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Изменить вид спорта, категорию, стаж, организацию судьи'
    try {
        const judge = await Судья.findByPk(req.params.id);
        if (!judge) return res.status(404).json({ error: 'Судья не найден' });
        await judge.update(await staffFields(req.body, 'Судья'));
        res.json({ message: 'Данные судьи сохранены' });
    } catch (error) {
        sendError(res, error);
    }
});

router.delete('/admin/judges/:id', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Снять роль судьи (без назначений)'
    try {
        const judge = await Судья.findByPk(req.params.id);
        if (!judge) return res.status(404).json({ error: 'Судья не найден' });

        const where = { where: { id_Судьи: judge.id_Судьи } };
        const [competitions, matches] = await Promise.all([Соревнование.count(where), Матч.count(where)]);
        if (competitions || matches) {
            return res.status(409).json({
                error: `Судья назначен на соревнования (${competitions}) и матчи (${matches}). Снятие роли стерло бы его из протоколов: переназначьте их или заблокируйте учетную запись во вкладке «Пользователи».`
            });
        }

        const userId = judge.id_Пользователя;
        const result = await sequelize.transaction(async (t) => {
            await judge.destroy({ transaction: t });
            return demoteOrDeleteUser(userId, t);
        });
        await afterRoleRemoved(userId, result);

        res.json({ message: result.deleted ? 'Судья удален вместе с учетной записью' : `Роль судьи снята, пользователь снова: ${result.role.toLowerCase()}` });
    } catch (error) {
        sendError(res, error);
    }
});

router.get('/admin/trainers', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Активные тренеры'
    try {
        const trainers = await Тренер.findAll({
            include: [
                { model: Пользователь, attributes: ['Фамилия', 'Имя', 'Email'], where: { Статус_пользователя: 'Активен' } },
                { model: Вид_спорта, attributes: ['Название_вида'] }
            ],
            order: [[Пользователь, 'Фамилия', 'ASC']]
        });
        const teamCounts = await countBy(Команда, 'id_Тренера');

        res.json(trainers.map(t => ({
            id: t.id_Тренера,
            userId: t.id_Пользователя,
            name: `${t.Пользователь.Фамилия} ${t.Пользователь.Имя}`,
            email: t.Пользователь.Email,
            sportId: t.id_Вида_Спорта,
            sport: t.Вид_спорта?.Название_вида || null,
            organization: t.Спортивная_организация || '',
            experienceYears: t.Стаж_лет,
            teamsCount: teamCounts[t.id_Тренера] || 0
        })));
    } catch (error) {
        sendError(res, error);
    }
});

router.put('/admin/trainers/:id', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Изменить вид спорта, стаж, организацию тренера'
    try {
        const trainer = await Тренер.findByPk(req.params.id);
        if (!trainer) return res.status(404).json({ error: 'Тренер не найден' });

        const fields = await staffFields(req.body, 'Тренер');
        await trainer.update({ ...fields, Дата_посл_изменения_профиля: todayISO() });

        let message = 'Данные тренера сохранены';
        if (fields.id_Вида_Спорта) {
            const otherSport = await Команда.count({
                where: { id_Тренера: trainer.id_Тренера, id_Вида_Спорта: { [Op.ne]: fields.id_Вида_Спорта } }
            });
            if (otherSport) message += `. Команд по другому виду спорта: ${otherSport} — при необходимости назначьте им другого тренера`;
        }
        res.json({ message });
    } catch (error) {
        sendError(res, error);
    }
});

router.delete('/admin/trainers/:id', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Снять роль тренера (команды останутся без тренера)'
    try {
        const trainer = await Тренер.findByPk(req.params.id);
        if (!trainer) return res.status(404).json({ error: 'Тренер не найден' });

        const teams = await Команда.count({ where: { id_Тренера: trainer.id_Тренера } });
        const userId = trainer.id_Пользователя;
        // Команды и ученики остаются без тренера: ON DELETE SET NULL
        const result = await sequelize.transaction(async (t) => {
            await trainer.destroy({ transaction: t });
            return demoteOrDeleteUser(userId, t);
        });
        await afterRoleRemoved(userId, result);

        const base = result.deleted ? 'Тренер удален вместе с учетной записью' : `Роль тренера снята, пользователь снова: ${result.role.toLowerCase()}`;
        res.json({ message: teams ? `${base}. Команд без тренера: ${teams}` : base });
    } catch (error) {
        sendError(res, error);
    }
});


// =====================================================================
// 8.4. АДМИН: ВИДЫ СПОРТА
// =====================================================================

const validateSportName = async (rawName, exceptId = null) => {
    const name = String(rawName || '').trim();
    if (!name) throw httpError(400, 'Укажите название вида спорта');
    if (name.length > 100) throw httpError(400, 'Название не длиннее 100 символов');
    const conditions = [sequelize.where(sequelize.fn('lower', sequelize.col('Название_вида')), name.toLowerCase())];
    if (exceptId) conditions.push({ id_Вида_Спорта: { [Op.ne]: exceptId } });
    if (await Вид_спорта.findOne({ where: { [Op.and]: conditions } })) throw httpError(409, 'Такой вид спорта уже есть');
    return name;
};

const resolveTemplateId = async (value) => {
    const template = value ? await Шаблон_Таблиц.findByPk(Number(value)) : null;
    if (!template) throw httpError(400, 'Выберите систему проведения');
    return template.id_Шаблона;
};

router.get('/admin/templates', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Системы проведения (шаблоны таблиц)'
    try {
        const templates = await Шаблон_Таблиц.findAll({ order: [['id_Шаблона', 'ASC']] });
        res.json(templates.map(t => ({
            id: t.id_Шаблона,
            name: t.Название,
            system: t.Система,
            resultType: t.Тип_результата,
            lowerIsBetter: t.Лучше_меньше
        })));
    } catch (error) {
        sendError(res, error);
    }
});

router.get('/admin/sports', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Виды спорта с системой проведения и использованием'
    try {
        const field = 'id_Вида_Спорта';
        const [sports, competitions, teams, judges, trainers, participants] = await Promise.all([
            Вид_спорта.findAll({ include: [Шаблон_Таблиц], order: [['Название_вида', 'ASC']] }),
            countBy(Соревнование, field), countBy(Команда, field), countBy(Судья, field),
            countBy(Тренер, field), countBy(Участник, field)
        ]);

        res.json(sports.map(s => ({
            id: s.id_Вида_Спорта,
            name: s.Название_вида,
            description: s.Описание_вида || '',
            templateId: s.id_Шаблона,
            templateName: s.Шаблон_Таблиц?.Название || null,
            system: s.Шаблон_Таблиц?.Система || null,
            usage: {
                competitions: competitions[s.id_Вида_Спорта] || 0,
                teams: teams[s.id_Вида_Спорта] || 0,
                judges: judges[s.id_Вида_Спорта] || 0,
                trainers: trainers[s.id_Вида_Спорта] || 0,
                participants: participants[s.id_Вида_Спорта] || 0
            }
        })));
    } catch (error) {
        sendError(res, error);
    }
});

router.post('/admin/sports', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Добавить вид спорта'
    try {
        const sport = await Вид_спорта.create({
            Название_вида: await validateSportName(req.body.name),
            Описание_вида: String(req.body.description || '').trim() || null,
            id_Шаблона: await resolveTemplateId(req.body.templateId)
        });
        res.status(201).json({ message: `Вид спорта «${sport.Название_вида}» добавлен` });
    } catch (error) {
        sendError(res, error);
    }
});

router.put('/admin/sports/:id', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Изменить вид спорта'
    try {
        const sport = await Вид_спорта.findByPk(req.params.id);
        if (!sport) return res.status(404).json({ error: 'Вид спорта не найден' });

        const updates = {};
        if (req.body.name !== undefined) updates.Название_вида = await validateSportName(req.body.name, sport.id_Вида_Спорта);
        if (req.body.description !== undefined) updates.Описание_вида = String(req.body.description || '').trim() || null;
        if (req.body.templateId !== undefined) {
            const templateId = await resolveTemplateId(req.body.templateId);
            if (templateId !== sport.id_Шаблона) {
                // Смена системы пересчитала бы уже проведенные соревнования по другим правилам
                const used = await Соревнование.count({ where: { id_Вида_Спорта: sport.id_Вида_Спорта } });
                if (used) throw httpError(409, `По этому виду спорта уже есть соревнования (${used}): систему проведения менять нельзя`);
                updates.id_Шаблона = templateId;
            }
        }

        await sport.update(updates);
        res.json({ message: 'Вид спорта сохранен' });
    } catch (error) {
        sendError(res, error);
    }
});

router.delete('/admin/sports/:id', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Удалить неиспользуемый вид спорта'
    try {
        const sport = await Вид_спорта.findByPk(req.params.id);
        if (!sport) return res.status(404).json({ error: 'Вид спорта не найден' });

        const where = { where: { id_Вида_Спорта: sport.id_Вида_Спорта } };
        const [competitions, teams, judges, trainers, participants] = await Promise.all([
            Соревнование.count(where), Команда.count(where), Судья.count(where), Тренер.count(where), Участник.count(where)
        ]);
        const used = [
            competitions && `соревнований: ${competitions}`, teams && `команд: ${teams}`,
            judges && `судей: ${judges}`, trainers && `тренеров: ${trainers}`, participants && `участников: ${participants}`
        ].filter(Boolean);
        if (used.length) return res.status(409).json({ error: `Вид спорта используется (${used.join(', ')}). Удалить нельзя.` });

        await sport.destroy();
        res.json({ message: 'Вид спорта удален' });
    } catch (error) {
        sendError(res, error);
    }
});



// =====================================================================
// 9. ПОЛЬЗОВАТЕЛЬ: ОБНОВЛЕНИЕ ПРОФИЛЯ
// =====================================================================

router.put('/profile/:userId', requireSelfOrAdmin, async (req, res) => {
    try {
        const { firstName, lastName, age, height, weight, gender, birthDate, disability } = req.body;

        if (birthDate && birthDate > todayISO()) {
            return res.status(400).json({ error: 'Дата рождения не может быть в будущем' });
        }
        
        const user = await Пользователь.findByPk(req.params.userId);
        if (!user) return res.status(404).json({ error: 'Пользователь не найден' });

        // 1. Обновляем базовые данные пользователя
        await user.update({
            Имя: firstName || user.Имя,
            Фамилия: lastName || user.Фамилия,
        });

        // 2. Обновляем данные участника
        const participant = await Участник.findOne({ where: { id_Пользователя: user.id_Пользователя } });
        if (participant) {
            const updates = {
                Рост: height ? parseInt(height) : participant.Рост,
                Вес: weight ? parseInt(weight) : participant.Вес,
                Пол: gender || participant.Пол
            };
            // Возраст считаем от даты рождения — так он не устаревает
            if (birthDate !== undefined) {
                updates.Дата_рождения = birthDate || null;
                updates.Возраст = birthDate ? calcAge(birthDate) : null;
            } else if (age) {
                updates.Возраст = parseInt(age);
            }
            if (disability !== undefined) {
                updates.Группа_инвалидности = disability || null;
            }
            await participant.update(updates);   
        }

        res.json({ message: 'Профиль обновлен', user: toSafeUser(user) });

    } catch (error) {
        console.error('ОШИБКА ОБНОВЛЕНИЯ ПРОФИЛЯ:', error);
        res.status(500).json({ error: error.message });
    }
});

// =====================================================================
// 10. СУДЬЯ: РАСПИСАНИЕ МАТЧЕЙ
// =====================================================================

router.get('/judge/:judgeId/matches', async (req, res) => {
    //  #swagger.tags = ['Judge']
    //  #swagger.summary = 'Матчи судьи'
    try {
        const ownJudgeId = await getCurrentJudgeId(req.user);
        // Судья может смотреть только свое расписание
        if (ownJudgeId !== null && String(ownJudgeId) !== String(req.params.judgeId)) {
            return res.status(403).json({ error: 'Нет доступа к расписанию другого судьи' });
        }

        const matches = await Матч.findAll({
            where: { id_Судьи: req.params.judgeId },
            include: [
                {
                    model: Соревнование,
                    attributes: ['Название', 'Адрес', 'Место_проведения', 'Формат_участия'],
                    include: [{ model: Вид_спорта, attributes: ['id_Вида_Спорта'], include: [Шаблон_Таблиц] }]
                },
                { model: Турнирная_Сетка, attributes: ['Название_этапа'] },
                ...MATCH_SIDES_INCLUDE
            ],
            order: [['Дата', 'ASC'], ['Время', 'ASC'], ['Номер_в_этапе', 'ASC']]
        });

        const hasSide1 = (m) => Boolean(m.id_Команды_1 || m.id_Участника_1);
        const hasSide2 = (m) => Boolean(m.id_Команды_2 || m.id_Участника_2);

        const formatted = matches
            // Проходы без соперника судье не показываем
            .filter(m => m.Статус !== 'Завершен' || (hasSide1(m) && hasSide2(m)))
            .map(m => {
                const template = m.Соревнование?.Вид_спорта?.Шаблон_Таблиц;
                return {
                    id: m.id_Матча,
                    tournament: m.Соревнование?.Название || 'Без названия',
                    stage: m.Турнирная_Сетка?.Название_этапа || '',
                    location: m.Соревнование?.Адрес || m.Соревнование?.Место_проведения || 'Не указано',
                    date: m.Дата,
                    time: m.Время ? m.Время.slice(0, 5) : '00:00', // "12:00:00" -> "12:00"
                    homeTeam: matchSideName(m.Команда1, m.Участник1, 'Ожидается соперник'),
                    awayTeam: matchSideName(m.Команда2, m.Участник2, 'Ожидается соперник'),
                    homeScore: Number(m.Счет_1) || 0, // NUMERIC приходит строкой
                    awayScore: Number(m.Счет_2) || 0,
                    tournamentId: m.id_Соревнования,
                    timerSeconds: timerSeconds(m),
                    timerRunning: Boolean(m.Таймер_запущен),
                    homeFouls: m.Нарушения_1 || 0,
                    awayFouls: m.Нарушения_2 || 0,
                    comment: m.Комментарий_Судьи || '',
                    status: m.Статус || 'Ожидает',
                    resultType: template?.Тип_результата || 'Счет',
                    knockout: (template?.Система || 'Олимпийская') === 'Олимпийская',
                    ready: hasSide1(m) && hasSide2(m)
                };
            });
        res.json(formatted);
    } catch (error) {
        sendError(res, error);
    }
});

router.put('/judge/matches/:id/protocol', async (req, res) => {
    //  #swagger.tags = ['Judge']
    //  #swagger.summary = 'Сохранить протокол матча'
    //  #swagger.description = 'При завершении матча победитель проходит дальше, таблица пересчитывается.'
    try {
        const { homeScore, awayScore, homeFouls, awayFouls, comment, status } = req.body;
        const ownJudgeId = await getCurrentJudgeId(req.user);

        const match = await sequelize.transaction(async (t) => {
            const m = await Матч.findByPk(req.params.id, { transaction: t, lock: t.LOCK.UPDATE });
            if (!m) throw httpError(404, 'Матч не найден');
            // Судья может править только назначенные ему матчи
            if (ownJudgeId !== null && m.id_Судьи !== ownJudgeId) {
                throw httpError(403, 'Этот матч назначен другому судье');
            }

            const setup = await loadSetup(m.id_Соревнования, t);
            const [k1, k2] = sideKeys(setup.isTeam);

            const updates = {
                Счет_1: homeScore ?? m.Счет_1,
                Счет_2: awayScore ?? m.Счет_2,
                Нарушения_1: homeFouls ?? m.Нарушения_1,
                Нарушения_2: awayFouls ?? m.Нарушения_2,
                Комментарий_Судьи: comment ?? m.Комментарий_Судьи,
                Статус: status ?? m.Статус
            };

            const s1 = Number(updates.Счет_1);
            const s2 = Number(updates.Счет_2);
            if (!['Ожидает', 'Идет', 'Завершен'].includes(updates.Статус)) throw httpError(400, 'Недопустимый статус матча');
            if (Number.isNaN(s1) || Number.isNaN(s2) || s1 < 0 || s2 < 0) throw httpError(400, 'Счет должен быть неотрицательным числом');
            if (updates.Статус !== 'Ожидает' && (!m[k1] || !m[k2])) {
                throw httpError(400, 'Соперник еще не определен: дождитесь завершения предыдущего матча');
            }
            if (updates.Статус === 'Завершен') {
                if (setup.system === 'Олимпийская' && s1 === s2) {
                    throw httpError(400, 'В матче на выбывание не может быть ничьей. Укажите итоговый счет с учетом дополнительного времени или пенальти.');
                }
                if (setup.resultType === 'Очки' && !(s1 + s2 === 1 && [0, 0.5, 1].includes(s1))) {
                    throw httpError(400, 'Результат партии: 1–0, ½–½ или 0–1');
                }
            }


            // Если матч больше не идет — останавливаем таймер, сохраняя время
            if (updates.Статус !== 'Идет' && m.Таймер_запущен) {
                Object.assign(updates, stopTimerFields(m));
            }
            await m.update(updates, { transaction: t });
            if (setup.system === 'Олимпийская') await placeIntoNext(m, setup.isTeam, t);
            await recalculate(m.id_Соревнования, t);
            return m;
        });

        res.json({ message: 'Протокол сохранен', match });
    } catch (error) {
        sendError(res, error);
    }
});

router.get('/judge/scoring-competitions', async (req, res) => {
    //  #swagger.tags = ['Judge']
    //  #swagger.summary = 'Соревнования с зачетом по результату, где я главный судья'
    try {
        const ownJudgeId = await getCurrentJudgeId(req.user);
        const competitions = await Соревнование.findAll({
            where: ownJudgeId === null ? {} : { id_Судьи: ownJudgeId },
            include: [{ model: Вид_спорта, include: [Шаблон_Таблиц] }],
            order: [['Дата_проведения', 'DESC']]
        });

        res.json(competitions
            .filter(c => c.Вид_спорта?.Шаблон_Таблиц?.Система === 'Зачет')
            .map(c => ({
                id: c.id_Соревнования,
                title: c.Название,
                date: c.Дата_проведения,
                status: c.Статус,
                sport: c.Вид_спорта?.Название_вида || null,
                resultType: c.Вид_спорта?.Шаблон_Таблиц?.Тип_результата || 'Время'
            })));
    } catch (error) {
        sendError(res, error);
    }
});

router.get('/judge/tournaments/:id/results', async (req, res) => {
    //  #swagger.tags = ['Judge']
    //  #swagger.summary = 'Участники и их результаты для ввода'
    try {
        const { competition, system, resultType, lowerIsBetter } = await loadSetup(req.params.id);
        await assertCompetitionJudge(req.user, competition);
        if (system !== 'Зачет') return res.status(400).json({ error: 'В этом соревновании результаты вносятся в протоколах матчей' });

        const where = { id_Соревнования: competition.id_Соревнования };
        const categories = await Категория.findAll({ where, order: [['id_Категории', 'ASC']] });
        const applications = await Участник_в_соревновании.findAll({
            where: { ...where, Статус_заявки: 'Одобрена' },
            include: [participantWithUser(undefined)]
        });
        const rows = await Таблица_Участников.findAll({ where });

        res.json({
            tournament: { id: competition.id_Соревнования, title: competition.Название, date: competition.Дата_проведения, status: competition.Статус },
            resultType,
            lowerIsBetter,
            categories: categories.map(c => ({ id: c.id_Категории, name: c.Название })),
            participants: applications
                .map(a => {
                    const row = rows.find(r => r.id_Участника === a.id_Участника);
                    return {
                        id: a.id_Участника,
                        name: matchSideName(null, a.Участник, 'Неизвестно'),
                        categoryId: a.id_Категории,
                        result: row?.Результат || '',
                        place: row?.Номер_места_участника ?? null
                    };
                })
                .sort((x, y) => (x.place ?? Infinity) - (y.place ?? Infinity) || x.name.localeCompare(y.name))
        });
    } catch (error) {
        sendError(res, error);
    }
});

router.put('/judge/tournaments/:id/results', async (req, res) => {
    //  #swagger.tags = ['Judge']
    //  #swagger.summary = 'Сохранить результаты участников'
    //  #swagger.description = 'results: [{ participantId, result }]. Пустой результат удаляет запись, DNF/DNS/DSQ — без места.'
    try {
        const results = Array.isArray(req.body.results) ? req.body.results : [];

        await sequelize.transaction(async (t) => {
            const setup = await loadSetup(req.params.id, t);
            const { competition } = setup;
            await assertCompetitionJudge(req.user, competition);
            if (setup.system !== 'Зачет') throw httpError(400, 'В этом соревновании результаты вносятся в протоколах матчей');
            if (competition.Статус === 'Отменен') throw httpError(400, 'Соревнование отменено');

            const where = { id_Соревнования: competition.id_Соревнования };
            const approved = await Участник_в_соревновании.findAll({ where: { ...where, Статус_заявки: 'Одобрена' }, transaction: t });
            const categoryOf = new Map(approved.map(a => [a.id_Участника, a.id_Категории]));

            for (const item of results) {
                const participantId = Number(item.participantId);
                if (!categoryOf.has(participantId)) throw httpError(400, 'Участник не допущен к соревнованию');

                const text = String(item.result ?? '').trim();
                const rowWhere = { ...where, id_Участника: participantId };

                if (!text) {
                    await Таблица_Участников.destroy({ where: rowWhere, transaction: t });
                    continue;
                }

                // Сошел, не стартовал, дисквалифицирован — результат без места
                const special = ['DNF', 'DNS', 'DSQ'].includes(text.toUpperCase());
                const fields = {
                    id_Категории: categoryOf.get(participantId),
                    Результат: special ? text.toUpperCase() : text,
                    Очки_участника: special ? null : parseResultValue(text, setup.resultType)
                };

                const existing = await Таблица_Участников.findOne({ where: rowWhere, transaction: t });
                if (existing) await existing.update(fields, { transaction: t });
                else await Таблица_Участников.create({ ...rowWhere, ...fields }, { transaction: t });
            }

            await recalculate(competition.id_Соревнования, t);
        });

        res.json({ message: 'Результаты сохранены, места пересчитаны' });
    } catch (error) {
        sendError(res, error);
    }
});


router.put('/judge/matches/:id/timer', async (req, res) => {
    //  #swagger.tags = ['Judge']
    //  #swagger.summary = 'Таймер матча: старт, пауза, сброс'
    //  #swagger.description = 'action: start | pause | reset. Старт переводит матч в статус «Идет».'
    try {
        const { action } = req.body;
        if (!['start', 'pause', 'reset'].includes(action)) {
            return res.status(400).json({ error: 'Действие таймера: start, pause или reset' });
        }
        const ownJudgeId = await getCurrentJudgeId(req.user);

        const match = await sequelize.transaction(async (t) => {
            const m = await Матч.findByPk(req.params.id, { transaction: t, lock: t.LOCK.UPDATE });
            if (!m) throw httpError(404, 'Матч не найден');
            // Судья управляет только назначенными ему матчами
            if (ownJudgeId !== null && m.id_Судьи !== ownJudgeId) throw httpError(403, 'Этот матч назначен другому судье');
            if (m.Статус === 'Завершен') {
                throw httpError(400, 'Матч завершен. Чтобы продолжить отсчет, верните в протоколе статус «Идет».');
            }
            const hasSides = (m.id_Команды_1 || m.id_Участника_1) && (m.id_Команды_2 || m.id_Участника_2);
            if (!hasSides) throw httpError(400, 'Соперник еще не определен');

            if (action === 'start' && !m.Таймер_запущен) {
                await m.update({ Таймер_запущен: new Date(), Статус: 'Идет' }, { transaction: t });
            } else if (action === 'pause' && m.Таймер_запущен) {
                await m.update(stopTimerFields(m), { transaction: t });
            } else if (action === 'reset') {
                await m.update({ Таймер_секунд: 0, Таймер_запущен: null, Таймер: '00:00' }, { transaction: t });
            }
            return m;
        });

        res.json({
            message: { start: 'Таймер запущен', pause: 'Таймер на паузе', reset: 'Таймер сброшен' }[action],
            timerSeconds: timerSeconds(match),
            timerRunning: Boolean(match.Таймер_запущен),
            status: match.Статус
        });
    } catch (error) {
        sendError(res, error);
    }
});

// =====================================================================
// 11. ПРИЕМ ЗАЯВОК НА СОРЕВНОВАНИЯ
// =====================================================================

router.get('/tournaments/:id/categories', async (req, res) => {
    //  #swagger.tags = ['Tournaments']
    //  #swagger.summary = 'Категории зачета соревнования'
    try {
        const categories = await Категория.findAll({
            where: { id_Соревнования: req.params.id },
            order: [['id_Категории', 'ASC']]
        });
        res.json(categories);
    } catch (error) {
        sendError(res, error);
    }
});

router.post('/tournaments/:id/register', requireAuth, async (req, res) => {
    //  #swagger.tags = ['Tournaments']
    //  #swagger.summary = 'Личная заявка на соревнование'
    //  #swagger.description = 'Проверяет условия и автоматически определяет категорию участника.'
    try {
        if (req.user.Роль !== 'Участник') {
            return res.status(403).json({ error: 'Личную заявку может подать только участник' });
        }
        const participant = await Участник.findOne({ where: { id_Пользователя: req.user.id_Пользователя } });
        if (!participant) {
            return res.status(400).json({ error: 'Профиль участника не найден. Обратитесь к администратору.' });
        }

        const category = await sequelize.transaction(async (t) => {
            // Блокируем строку соревнования: параллельные заявки ждут, лимит мест не будет превышен
            const competition = await Соревнование.findByPk(req.params.id, { transaction: t, lock: t.LOCK.UPDATE });
            if (!competition) throw httpError(404, 'Соревнование не найдено');
            if (competition.Формат_участия === 'Командный') {
                throw httpError(400, 'Это командное соревнование: заявку подает тренер или капитан команды');
            }

            const existing = await Участник_в_соревновании.findOne({
                where: { id_Участника: participant.id_Участника, id_Соревнования: competition.id_Соревнования },
                transaction: t
            });
            if (existing) {
                throw httpError(409, existing.Статус_заявки === 'Отклонена'
                    ? 'Ваша заявка была отклонена. Обратитесь к организатору.'
                    : 'Вы уже подали заявку на это соревнование');
            }

            const registeredCount = await Участник_в_соревновании.count({
                where: { id_Соревнования: competition.id_Соревнования, Статус_заявки: { [Op.ne]: 'Отклонена' } },
                transaction: t
            });
            const closedReason = getRegistrationError(competition, registeredCount);
            if (closedReason) throw httpError(400, closedReason);

            const categories = await Категория.findAll({ where: { id_Соревнования: competition.id_Соревнования }, transaction: t });
            // Возраст считаем на дату соревнования
            const facts = participantFacts(participant, competition.Дата_проведения || todayISO());

            const missing = missingProfileFields(competition, categories, facts);
            if (missing.length) {
                throw httpError(400, `Для участия заполните в профиле: ${missing.join(', ')}`, 'PROFILE_INCOMPLETE');
            }

            const { min, max } = parseAgeLimit(competition.Ограничение_по_возрасту);
            if (min != null && facts.age < min) throw httpError(400, `Минимальный возраст участника — ${min} лет`);
            if (max != null && facts.age > max) throw httpError(400, `Максимальный возраст участника — ${max} лет`);

            let chosen = null;
            if (categories.length) {
                chosen = pickCategory(categories, facts);
                if (!chosen) throw httpError(400, 'Вы не подходите ни под одну категорию зачета этого соревнования');
            }

            await Участник_в_соревновании.create({
                id_Участника: participant.id_Участника,
                id_Соревнования: competition.id_Соревнования,
                id_Категории: chosen ? chosen.id_Категории : null,
                Статус_заявки: 'Подана'
            }, { transaction: t });

            return chosen;
        });

        res.status(201).json({
            message: category
                ? `Заявка подана. Ваша категория: ${category.Название}`
                : 'Заявка подана',
            category: category ? category.Название : null
        });
    } catch (error) {
        sendError(res, error);
    }
});

router.delete('/tournaments/:id/register', requireAuth, async (req, res) => {
    //  #swagger.tags = ['Tournaments']
    //  #swagger.summary = 'Отозвать личную заявку'
    try {
        const participant = await Участник.findOne({ where: { id_Пользователя: req.user.id_Пользователя } });
        if (!participant) return res.status(404).json({ error: 'Заявка не найдена' });

        const application = await Участник_в_соревновании.findOne({
            where: { id_Участника: participant.id_Участника, id_Соревнования: req.params.id }
        });
        if (!application) return res.status(404).json({ error: 'Заявка не найдена' });

        const competition = await Соревнование.findByPk(req.params.id);
        if (competition && competition.Статус !== 'Регистрация') {
            return res.status(400).json({ error: 'Отозвать заявку можно только до начала соревнования' });
        }

        await application.destroy();
        res.json({ message: 'Заявка отозвана' });
    } catch (error) {
        sendError(res, error);
    }
});

router.post('/tournaments/:id/register-team', requireAuth, async (req, res) => {
    //  #swagger.tags = ['Tournaments']
    //  #swagger.summary = 'Заявка команды на соревнование'
    //  #swagger.description = 'Подает тренер команды или ее капитан.'
    try {
        const teamId = Number(req.body.teamId);
        const managedIds = await getManagedTeamIds(req.user);
        if (!teamId || !managedIds.includes(teamId)) {
            return res.status(403).json({ error: 'Подать заявку может только тренер или капитан этой команды' });
        }

        await sequelize.transaction(async (t) => {
            const competition = await Соревнование.findByPk(req.params.id, { transaction: t, lock: t.LOCK.UPDATE });
            if (!competition) throw httpError(404, 'Соревнование не найдено');
            if (competition.Формат_участия !== 'Командный') {
                throw httpError(400, 'Это индивидуальное соревнование: участники подают заявки сами');
            }

            const team = await Команда.findByPk(teamId, { transaction: t });
            if (!team) throw httpError(404, 'Команда не найдена');
            if (team.id_Вида_Спорта && competition.id_Вида_Спорта && team.id_Вида_Спорта !== competition.id_Вида_Спорта) {
                throw httpError(400, 'Вид спорта команды не совпадает с видом спорта соревнования');
            }

            const existing = await Команда_в_соревновании.findOne({
                where: { id_Команды: teamId, id_Соревнования: competition.id_Соревнования },
                transaction: t
            });
            if (existing) {
                throw httpError(409, existing.Статус_заявки === 'Отклонена'
                    ? 'Заявка команды была отклонена. Обратитесь к организатору.'
                    : 'Команда уже подала заявку на это соревнование');
            }

            const registeredCount = await Команда_в_соревновании.count({
                where: { id_Соревнования: competition.id_Соревнования, Статус_заявки: { [Op.ne]: 'Отклонена' } },
                transaction: t
            });
            const closedReason = getRegistrationError(competition, registeredCount);
            if (closedReason) throw httpError(400, closedReason);

            await Команда_в_соревновании.create({
                id_Команды: teamId,
                id_Соревнования: competition.id_Соревнования,
                Статус_заявки: 'Подана'
            }, { transaction: t });
        });

        res.status(201).json({ message: 'Заявка команды подана' });
    } catch (error) {
        sendError(res, error);
    }
});

router.delete('/tournaments/:id/register-team/:teamId', requireAuth, async (req, res) => {
    //  #swagger.tags = ['Tournaments']
    //  #swagger.summary = 'Отозвать заявку команды'
    try {
        const teamId = Number(req.params.teamId);
        const managedIds = await getManagedTeamIds(req.user);
        if (!managedIds.includes(teamId)) {
            return res.status(403).json({ error: 'Отозвать заявку может только тренер или капитан этой команды' });
        }

        const application = await Команда_в_соревновании.findOne({
            where: { id_Команды: teamId, id_Соревнования: req.params.id }
        });
        if (!application) return res.status(404).json({ error: 'Заявка не найдена' });

        const competition = await Соревнование.findByPk(req.params.id);
        if (competition && competition.Статус !== 'Регистрация') {
            return res.status(400).json({ error: 'Отозвать заявку можно только до начала соревнования' });
        }

        await application.destroy();
        res.json({ message: 'Заявка команды отозвана' });
    } catch (error) {
        sendError(res, error);
    }
});

router.get('/me/applications', requireAuth, async (req, res) => {
    //  #swagger.tags = ['Tournaments']
    //  #swagger.summary = 'Мои заявки (личные и моих команд)'
    try {
        const competitionInclude = {
            model: Соревнование,
            attributes: ['id_Соревнования', 'Название', 'Дата_проведения', 'Статус', 'Адрес', 'Место_проведения'],
            include: [{ model: Вид_спорта, attributes: ['Название_вида'] }]
        };
        const toItem = (a) => ({
            tournamentId: a.id_Соревнования,
            title: a.Соревнование?.Название,
            date: a.Соревнование?.Дата_проведения,
            tournamentStatus: a.Соревнование?.Статус,
            sport: a.Соревнование?.Вид_спорта?.Название_вида || null,
            location: a.Соревнование?.Адрес || a.Соревнование?.Место_проведения || null,
            status: a.Статус_заявки,
            appliedAt: a.Дата_заявки
        });

        const result = { participant: [], teams: [] };

        const participant = await Участник.findOne({ where: { id_Пользователя: req.user.id_Пользователя } });
        if (participant) {
            const apps = await Участник_в_соревновании.findAll({
                where: { id_Участника: participant.id_Участника },
                include: [competitionInclude, { model: Категория, attributes: ['Название'] }],
                order: [[Соревнование, 'Дата_проведения', 'DESC']]
            });
            const placements = await participantPlacements(participant.id_Участника);
            result.participant = apps.map(a => ({
                ...toItem(a),
                categoryName: a.Категория?.Название || null,
                ...placementFields(placements.get(a.id_Соревнования))
            }));
        }

        const teamIds = await getManagedTeamIds(req.user);
        if (teamIds.length) {
            const apps = await Команда_в_соревновании.findAll({
                where: { id_Команды: teamIds },
                include: [competitionInclude, { model: Команда, attributes: ['Название'] }],
                order: [[Соревнование, 'Дата_проведения', 'DESC']]
            });
            const placements = await teamPlacements(teamIds);
            result.teams = apps.map(a => ({
                ...toItem(a),
                teamId: a.id_Команды,
                teamName: a.Команда?.Название,
                ...placementFields(placements.get(`${a.id_Соревнования}|${a.id_Команды}`))
            }));
        }

        res.json(result);
    } catch (error) {
        sendError(res, error);
    }
});

router.get('/me/teams', requireAuth, async (req, res) => {
    //  #swagger.tags = ['Teams']
    //  #swagger.summary = 'Команды, которыми я управляю (тренер или капитан)'
    try {
        const teamIds = await getManagedTeamIds(req.user);
        if (!teamIds.length) return res.json([]);

        const teams = await Команда.findAll({
            where: { id_Команды: teamIds },
            include: [{ model: Вид_спорта, attributes: ['Название_вида'] }],
            order: [['Название', 'ASC']]
        });
        res.json(teams.map(t => ({
            id: t.id_Команды,
            name: t.Название,
            sportId: t.id_Вида_Спорта,
            sport: t.Вид_спорта?.Название_вида || null
        })));
    } catch (error) {
        sendError(res, error);
    }
});

router.get('/user/:userId/role-info', requireSelfOrAdmin, async (req, res) => {
        try {
        const user = await Пользователь.findByPk(req.params.userId, {
            attributes: { exclude: ['Пароль'] }
        });
        if (!user) return res.status(404).json({ error: 'Пользователь не найден' });

        const roleInfo = {
            role: user.Роль,
            judgeId: null,
            teamId: null
        };

        if (user.Роль === 'Судья') {
            const judge = await Судья.findOne({ where: { id_Пользователя: user.id_Пользователя } });
            if (judge) roleInfo.judgeId = judge.id_Судьи;
        }

        res.json(roleInfo);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

router.get('/user-role/:userId', requireSelfOrAdmin, async (req, res) => {
        try {
        const user = await Пользователь.findByPk(req.params.userId);
        if (!user) return res.status(404).json({ error: 'Пользователь не найден' });

        const result = { role: user.Роль, judgeId: null, participantId: null, trainerId: null };

        if (user.Роль === 'Судья') {
            const judge = await Судья.findOne({ where: { id_Пользователя: user.id_Пользователя } });
            if (judge) result.judgeId = judge.id_Судьи;
        } else if (user.Роль === 'Участник') {
            const participant = await Участник.findOne({ where: { id_Пользователя: user.id_Пользователя } });
            if (participant) result.participantId = participant.id_Участника;
        } else if (user.Роль === 'Тренер') {
            const trainer = await Тренер.findOne({ where: { id_Пользователя: user.id_Пользователя } });
            if (trainer) result.trainerId = trainer.id_Тренера;
        }

        res.json(result);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// --- БЛОКИРОВКА / РАЗБЛОКИРОВКА ПОЛЬЗОВАТЕЛЯ ---
router.put('/admin/users/:id/status', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Изменить статус пользователя'
    try {
        const { status } = req.body; // 'Активен' или 'Заблокирован'
        if (!['Активен', 'Заблокирован'].includes(status)) {
            return res.status(400).json({ error: 'Недопустимый статус' });
        }
        if (String(req.user.id_Пользователя) === String(req.params.id)) {
            return res.status(400).json({ error: 'Нельзя изменить статус собственной учетной записи' });
        }

        const user = await Пользователь.findByPk(req.params.id);
        if (!user) return res.status(404).json({ error: 'Пользователь не найден' });

        // Активные сессии заблокированного пользователя отклонит requireAuth при следующем запросе
        await user.update({ Статус_пользователя: status });
        res.json({ message: 'Статус обновлен', user: toSafeUser(user) });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

router.put('/admin/users/:id/make-judge', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Назначить пользователя судьей'
    try {
        const user = await Пользователь.findByPk(req.params.id);
        if (!user) return res.status(404).json({ error: 'Пользователь не найден' });
        if (user.Роль === 'Судья') return res.status(400).json({ error: 'Пользователь уже судья' });
        if (user.Роль === 'Администратор') return res.status(400).json({ error: 'Администратора нельзя сделать судьей' });

        const sportId = req.body.sportId ? Number(req.body.sportId) : null;
        await sequelize.transaction(async (t) => {
            await user.update({ Роль: 'Судья' }, { transaction: t });
            await Судья.findOrCreate({
                where: { id_Пользователя: user.id_Пользователя },
                defaults: { id_Вида_Спорта: sportId, Категория_судьи: req.body.category || null },
                transaction: t
            });
        });
        res.json({ message: `${user.Фамилия} ${user.Имя} назначен судьей` });
    } catch (error) {
        sendError(res, error);
    }
});

router.post('/admin/users/:id/make-trainer', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Назначить участника тренером'
    try {
        const user = await Пользователь.findByPk(req.params.id);
        if (!user) return res.status(404).json({ error: 'Пользователь не найден' });
        if (user.Роль !== 'Участник') return res.status(400).json({ error: 'Тренером можно назначить только участника' });
        if (user.Статус_пользователя !== 'Активен') return res.status(400).json({ error: 'Учетная запись заблокирована' });

        const fields = await staffFields(req.body, 'Тренер');

        await sequelize.transaction(async (t) => {
            // Запись участника остается: история выступлений сохраняется
            const existing = await Тренер.findOne({ where: { id_Пользователя: user.id_Пользователя }, transaction: t });
            if (existing) {
                await existing.update({ ...fields, Дата_посл_изменения_профиля: todayISO() }, { transaction: t });
            } else {
                await Тренер.create({ id_Пользователя: user.id_Пользователя, Дата_регистрации: todayISO(), ...fields }, { transaction: t });
            }
            await user.update({ Роль: 'Тренер' }, { transaction: t });
        });

        // Новая роль начнет действовать при следующем входе
        await destroyUserSessions(user.id_Пользователя);

        res.json({ message: `${user.Фамилия} ${user.Имя} назначен тренером. Команды назначаются во вкладке «Команды».` });
    } catch (error) {
        sendError(res, error);
    }
});

router.put('/admin/users/:id/rank', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Изменить спортивный разряд участника'
    try {
        const rank = req.body.rank || null; // пусто — без разряда
        if (rank && !SPORT_RANKS.includes(rank)) {
            return res.status(400).json({ error: 'Недопустимый разряд' });
        }

        const participant = await Участник.findOne({ where: { id_Пользователя: req.params.id } });
        if (!participant) return res.status(404).json({ error: 'Пользователь не является участником' });

        await participant.update({ Спортивный_разряд: rank });
        res.json({ message: rank ? `Разряд изменен: ${rank}` : 'Разряд снят' });
    } catch (error) {
        sendError(res, error);
    }
});


router.put('/admin/users/:id/verify-email', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Подтвердить email пользователя вручную'
    try {
        const user = await Пользователь.findByPk(req.params.id);
        if (!user) return res.status(404).json({ error: 'Пользователь не найден' });

        await user.update({ Email_Подтвержден: true });
        await Токен_пользователя.destroy({ where: { id_Пользователя: user.id_Пользователя, Тип: 'Подтверждение' } });

        res.json({ message: 'Email подтвержден', user: toSafeUser(user) });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});



// --- УДАЛЕНИЕ ПОЛЬЗОВАТЕЛЯ (И ВСЕХ ЕГО ЗАПИСЕЙ) ---
router.delete('/admin/users/:id', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Удалить пользователя'
    try {
        const userId = req.params.id;
        if (String(req.user.id_Пользователя) === String(userId)) {
            return res.status(400).json({ error: 'Нельзя удалить собственную учетную запись' });
        }

        const user = await Пользователь.findByPk(userId);
        if (!user) return res.status(404).json({ error: 'Пользователь не найден' });

        await sequelize.transaction(async (t) => {
            // 1. Если это Участник — удаляем его связи и результаты
            const participant = await Участник.findOne({ where: { id_Пользователя: userId }, transaction: t });
            if (participant) {
                const pid = participant.id_Участника;

                // Победители ссылаются на строки таблицы результатов — удаляем их первыми
                const resultRows = await Таблица_Участников.findAll({
                    where: { id_Участника: pid },
                    attributes: ['id_ТаблицаУчастника'],
                    transaction: t
                });
                const resultIds = resultRows.map(r => r.id_ТаблицаУчастника);
                if (resultIds.length) {
                    await Победители_среди_участников.destroy({ where: { id_ТаблицаУчастника: resultIds }, transaction: t });
                }
                await Таблица_Участников.destroy({ where: { id_Участника: pid }, transaction: t });

                await Участник_в_соревновании.destroy({ where: { id_Участника: pid }, transaction: t });
                await Состоит_в_команде.destroy({ where: { id_Участника: pid }, transaction: t });
                await participant.destroy({ transaction: t });
            }

            // 2. Если это Судья — соревнования и протоколы НЕ удаляем, только снимаем судью
            const judge = await Судья.findOne({ where: { id_Пользователя: userId }, transaction: t });
            if (judge) {
                const jid = judge.id_Судьи;
                await Соревнование.update({ id_Судьи: null }, { where: { id_Судьи: jid }, transaction: t });
                await Победители_среди_участников.update({ id_Судьи: null }, { where: { id_Судьи: jid }, transaction: t });
                await Победители_среди_команд.update({ id_Судьи: null }, { where: { id_Судьи: jid }, transaction: t });
                await judge.destroy({ transaction: t });
            }

            // 3. Если это Тренер — команды и ученики остаются без тренера
            const trainer = await Тренер.findOne({ where: { id_Пользователя: userId }, transaction: t });
            if (trainer) {
                const tid = trainer.id_Тренера;
                await Участник.update({ id_Тренера: null }, { where: { id_Тренера: tid }, transaction: t });
                await Команда.update({ id_Тренера: null }, { where: { id_Тренера: tid }, transaction: t });
                await trainer.destroy({ transaction: t });
            }

            // 4. Удаляем самого пользователя
            await user.destroy({ transaction: t });
        });
        await removeImage(user.Аватар);
        res.json({ message: 'Пользователь удален' });
    } catch (error) {
        console.error('ОШИБКА УДАЛЕНИЯ:', error);
        res.status(500).json({ error: error.message });
    }
});


// =====================================================================
// 12. ОТЧЕТЫ И ДОКУМЕНТЫ
// =====================================================================

router.get('/admin/tournaments/:id/reports/applications', async (req, res) => {
    //  #swagger.tags = ['Reports']
    //  #swagger.summary = 'Список заявок (Excel). Только администратор — персональные данные'
    try {
        const { buffer, name } = await buildApplicationsXlsx(req.params.id);
        sendDownload(res, buffer, `Заявки — ${name}`, 'xlsx');
    } catch (error) {
        sendError(res, error);
    }
});

router.get('/reports/tournaments/:id/protocol', requireAuth, async (req, res) => {
    //  #swagger.tags = ['Reports']
    //  #swagger.summary = 'Итоговый протокол (PDF). Администратор или главный судья'
    try {
        await assertReportAccess(req);
        const { buffer, name } = await buildProtocolPdf(req.params.id);
        sendDownload(res, buffer, `Протокол — ${name}`, 'pdf');
    } catch (error) {
        sendError(res, error);
    }
});

router.get('/reports/tournaments/:id/results', requireAuth, async (req, res) => {
    //  #swagger.tags = ['Reports']
    //  #swagger.summary = 'Результаты по категориям (Excel). Администратор или главный судья'
    try {
        await assertReportAccess(req);
        const { buffer, name } = await buildResultsXlsx(req.params.id);
        sendDownload(res, buffer, `Результаты — ${name}`, 'xlsx');
    } catch (error) {
        sendError(res, error);
    }
});

router.get('/reports/tournaments/:id/diplomas', requireAuth, async (req, res) => {
    //  #swagger.tags = ['Reports']
    //  #swagger.summary = 'Дипломы всех призеров (PDF). Администратор или главный судья'
    try {
        await assertReportAccess(req);
        const { buffer, name } = await buildDiplomaPdf(req.params.id);
        sendDownload(res, buffer, `Дипломы — ${name}`, 'pdf');
    } catch (error) {
        sendError(res, error);
    }
});

router.get('/me/diplomas/:id', requireAuth, async (req, res) => {
    //  #swagger.tags = ['Reports']
    //  #swagger.summary = 'Мой диплом призера (PDF)'
    try {
        const participant = await getParticipant(req.user);
        if (!participant) return res.status(403).json({ error: 'Дипломы доступны участникам' });
        const { buffer, name } = await buildDiplomaPdf(req.params.id, participant.id_Участника);
        sendDownload(res, buffer, `Диплом — ${name}`, 'pdf');
    } catch (error) {
        sendError(res, error);
    }
});


// =====================================================================
// 13. АДМИН: ГЕНЕРАЦИЯ ОПИСАНИЙ (локальная модель, только в разработке)
// =====================================================================

router.get('/admin/ai/status', async (req, res) => {
    //  #swagger.tags = ['AI']
    //  #swagger.summary = 'Доступна ли генерация описаний'
    res.json({ enabled: await isAiAvailable() });
});

router.post('/admin/ai/description', async (req, res) => {
    //  #swagger.tags = ['AI']
    //  #swagger.summary = 'Сгенерировать описание соревнования или команды по заполненным полям'
    //  #swagger.description = 'type: tournament | team. Названия справочников сервер подставляет сам по ID.'
    try {
        const { type } = req.body;
        const title = String(req.body.title || '').trim();
        if (!title) return res.status(400).json({ error: 'Сначала заполните название' });

        const sport = req.body.sportId ? await Вид_спорта.findByPk(Number(req.body.sportId)) : null;
        if (!sport) return res.status(400).json({ error: 'Сначала выберите вид спорта' });

        let text;
        if (type === 'tournament') {
            const competitionType = req.body.competitionTypeId ? await Тип_соревнования.findByPk(Number(req.body.competitionTypeId)) : null;
            // При редактировании подставляем категории зачета
            const categories = req.body.tournamentId
                ? await Категория.findAll({ where: { id_Соревнования: Number(req.body.tournamentId) }, attributes: ['Название'] })
                : [];
            const date = req.body.date ? req.body.date.split('-').reverse().join('.') : null;
            const max = Number(req.body.maxParticipants) || 0;

            text = await generateDescription('Напиши описание спортивного соревнования для страницы мероприятия.', [
                ['Название', title],
                ['Вид спорта', sport.Название_вида],
                ['Тип соревнования', competitionType?.Название_типа],
                ['Формат участия', req.body.format],
                ['Дата', date],
                ['Время начала', req.body.time],
                ['Место', req.body.location],
                ['Ограничение по возрасту', req.body.ageLimit],
                ['Максимум участников', max > 0 ? max : null],
                ['Категории зачета', categories.map(c => c.Название).join(', ')]
            ]);
        } else if (type === 'team') {
            const trainer = req.body.trainerId
                ? await Тренер.findByPk(Number(req.body.trainerId), { include: [{ model: Пользователь, attributes: ['Фамилия', 'Имя'] }] })
                : null;

            text = await generateDescription('Напиши короткое описание спортивной команды для ее страницы на сайте.', [
                ['Название команды', title],
                ['Вид спорта', sport.Название_вида],
                ['Тренер', trainer?.Пользователь ? `${trainer.Пользователь.Имя} ${trainer.Пользователь.Фамилия}` : null]
            ]);
        } else {
            return res.status(400).json({ error: 'type: tournament или team' });
        }

        res.json({ text });
    } catch (error) {
        sendError(res, error);
    }
});



module.exports = router;
