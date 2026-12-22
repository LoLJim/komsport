const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { Op } = require('sequelize');
const { sendVerificationEmail, sendPasswordResetEmail } = require('./mailer');
const { requireAuth, requireRole, requireSelfOrAdmin } = require('./middleware/auth');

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
    Тренер,
    Вид_спорта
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
        Максимальное_количество_участников: body.maxParticipants,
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
const validatePassword = (password) => {
    if (!password || password.length < 6) return 'Пароль должен быть не короче 6 символов';
    if (password.length > 72) return 'Пароль должен быть не длиннее 72 символов'; // ограничение bcrypt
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
    const max = competition.Максимальное_количество_участников;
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
        const { firstName, lastName, password, role } = req.body;
        const email = normalizeEmail(req.body.email);

        // 0. Валидация
        if (!firstName?.trim() || !lastName?.trim() || !email || !password) {
            return res.status(400).json({ error: 'Заполните все обязательные поля' });
        }
        if (!isValidEmail(email)) {
            return res.status(400).json({ error: 'Некорректный email' });
        }
        const passwordError = validatePassword(password);
        if (passwordError) return res.status(400).json({ error: passwordError });

        // Самостоятельно можно зарегистрироваться только участником или тренером.
        // Судей и администраторов назначает администратор
        const allowedRoles = ['Участник', 'Тренер'];
        const safeRole = allowedRoles.includes(role) ? role : 'Участник';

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
            } else if (safeRole === 'Тренер') {
                await Тренер.create({ id_Пользователя: createdUser.id_Пользователя, Спортивная_организация: 'Не указана' }, { transaction: t });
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

        const passwordError = validatePassword(password);
        if (passwordError) return res.status(400).json({ error: passwordError });

        const record = await findValidToken(token, 'Сброс_пароля');
        if (!record || !record.Пользователь) {
            return res.status(400).json({ error: 'Ссылка недействительна или устарела. Запросите новую.' });
        }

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

        const passwordError = validatePassword(newPassword);
        if (passwordError) return res.status(400).json({ error: passwordError });

        // req.user загружен без пароля — берем запись целиком
        const user = await Пользователь.findByPk(req.user.id_Пользователя);
        if (!(await bcrypt.compare(currentPassword || '', user.Пароль))) {
            return res.status(400).json({ error: 'Текущий пароль указан неверно' });
        }

        await user.update({ Пароль: await bcrypt.hash(newPassword, 10) });

        // Завершаем сессии на других устройствах, текущую оставляем
        await destroyUserSessions(user.id_Пользователя, req.sessionID);

        res.json({ message: 'Пароль изменен' });
    } catch (error) {
        res.status(500).json({ error: error.message });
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
                    attributes: ['Возраст', 'Дата_рождения', 'Спортивный_разряд', 'Вес', 'Рост', 'Пол', 'Группа_инвалидности'],
                    include: [{
                        model: Команда,
                        as: 'Команды',
                        attributes: ['id_Команды', 'Название'], // ID нужен для ссылки на страницу команды
                        through: { attributes: [] } // Скрываем поля связующей таблицы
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
                    through: { attributes: ['Роль_в_команде'] }, // Достаем роль из связующей таблицы
                    include: [{ model: Пользователь, attributes: ['Фамилия', 'Имя'] }]
                }
            ]
        });

        if (!team) {
            return res.status(404).json({ error: 'Команда не найдена' });
        }

        // Форматируем ответ для фронтенда
        const response = {
            id: team.id_Команды,
            name: team.Название,
            sport: team.Вид_спорта?.Название_вида || 'Не указан',
            subtitle: 'Любительский спортивный клуб.',
            coach: team.Тренер && team.Тренер.Пользователь ? {
                firstName: team.Тренер.Пользователь.Имя,
                lastName: team.Тренер.Пользователь.Фамилия,
                rank: team.Тренер.Спортивная_организация || 'Тренер',
                experience: team.Тренер.Стаж_лет ? `${team.Тренер.Стаж_лет} лет` : 'не указан'
            } : null,
            players: team.Участники ? team.Участники.map(p => ({
                id: p.id_Участника,
                name: `${p.Пользователь?.Фамилия || ''} ${p.Пользователь?.Имя || ''}`.trim(),
                role: p.Состоит_в_команде?.Роль_в_команде || 'Игрок',
                number: p.id_Участника, // В БД нет номера игрока, используем ID как заглушку
                avatar: `${p.Пользователь?.Имя?.[0] || ''}${p.Пользователь?.Фамилия?.[0] || ''}`
            })) : [],
            history: [] // Заготовка на будущее (пока матчей в БД нет)
        };

        res.json(response);
    } catch (error) {
        console.error('Ошибка получения деталей команды:', error);
        res.status(500).json({ error: error.message });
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
                    attributes: ['Фамилия', 'Имя', 'Отчество'] 
                },
                { 
                    model: Команда, 
                    as: 'Команды',
                    through: { attributes: [] } 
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

        // Форматируем ответ для фронтенда
        const response = {
            id: player.id_Участника,
            name: `${player.Пользователь?.Фамилия || ''} ${player.Пользователь?.Имя || ''}`.trim(),
            role: 'Участник',
            age: player.Возраст,
            rank: player.Спортивный_разряд || 'Не указан',
            gender: player.Пол || 'Не указан',
            height: player.Рост,
            weight: player.Вес,
            team: player.Команды?.[0]?.Название || null, // Связь many-to-many
            teamId: player.Команды?.[0]?.id_Команды || null,
            // Заготовка для истории турниров (пока нет таблиц результатов)
            tournamentsHistory: player.Соревнования?.map(t => ({
                id: t.id_Соревнования,
                title: t.Название,
                date: t.Дата_проведения,
                place: 'Участник', 
                status: 'Завершен' 
            })) || [],
            // Статистика (демо, так как нет полей голов/побед в БД)
            stats: [
                { label: "Игр сыграно", value: player.Соревнования?.length || 0 },
                { label: "Голов", value: 0 }, 
                { label: "Побед", value: 0 }, 
                { label: "Наград", value: 0 },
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
    //  #swagger.summary = 'Турнирная таблица'
    //  #swagger.description = 'Позиции команд в конкретном соревновании.'
    try {
        const standings = await Таблица_Команд.findAll({
            where: { id_Соревнования: req.params.id },
            include: [{
                model: Команда,
                attributes: ['id_Команды', 'Название']
            }],
            order: [['Номер_места_команды', 'ASC'], ['Очки_команды', 'DESC']]
        });
        res.json(standings);
    } catch (error) {
        res.status(500).json({ error: error.message });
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

router.get('/tournaments/:id/bracket', requireAuth, async (req, res) => {
    //  #swagger.tags = ['Tournaments']
    //  #swagger.summary = 'Сетка плей-офф'
    //  #swagger.description = 'Возвращает структуру вложенных турнирных сеток (1/4, 1/2, финал).'
    /*  #swagger.parameters['id'] = {
            in: 'path',
            description: 'ID соревнования',
            required: true,
            type: 'integer',
            example: 1
    } */
    /*  #swagger.responses[200] = { 
            description: 'Сетка плей-офф.',
            schema: [{ id_Сетки: 1, Уровень_вложенности: 1, Название_этапа: '1/4 финала' }] 
    } */
    try {
        const bracket = await Турнирная_Сетка.findAll({
            where: { id_Соревнования: req.params.id },
            order: [['Уровень_вложенности', 'ASC']]
        });
        res.json(bracket);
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
        await tournament.update(toTournamentFields(req.body));

        res.json({ message: 'Турнир обновлен', tournament });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

router.delete('/admin/tournaments/:id', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Удалить турнир'
    try {
        // Заявки, категории, сетка, матчи, таблицы и победители
        // удаляются каскадно на уровне БД (ON DELETE CASCADE)
        const deleted = await Соревнование.destroy({ where: { id_Соревнования: req.params.id } });
        if (!deleted) return res.status(404).json({ error: 'Турнир не найден' });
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
                maxParticipants: competition.Максимальное_количество_участников,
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
// 8. АДМИН: СПИСКИ ПОЛЬЗОВАТЕЛЕЙ, СУДЕЙ, КОМАНД
// =====================================================================

router.get('/admin/users', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Список всех пользователей'
    try {
        const users = await Пользователь.findAll({
            attributes: { exclude: ['Пароль'] } // Не отдаем пароли на фронт
        });
        res.json(users);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

router.get('/admin/judges', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Список всех судей'
    try {
        const judges = await Судья.findAll({
            include: [{ model: Пользователь, attributes: ['Фамилия', 'Имя'] }]
        });
        // Форматируем для удобства фронтенда
        const formatted = judges.map(j => ({
            id: j.id_Судьи,
            name: j.Пользователь ? `${j.Пользователь.Фамилия} ${j.Пользователь.Имя}` : 'Неизвестно',
            category: j.Категория_судьи || 'Не указана',
            experience: j.Стаж_лет ? `${j.Стаж_лет} лет` : 'Не указан',
            restrictions: 'Нет'
        }));
        res.json(formatted);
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
// 9. ПОЛЬЗОВАТЕЛЬ: ОБНОВЛЕНИЕ ПРОФИЛЯ
// =====================================================================

router.put('/profile/:userId', requireSelfOrAdmin, async (req, res) => {
    try {
        const { firstName, lastName, age, height, weight, rank, gender, teamId, birthDate, disability } = req.body;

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
                Спортивный_разряд: rank || participant.Спортивный_разряд,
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


            // 3. ОБНОВЛЯЕМ КОМАНДУ (через связующую таблицу)
            if (teamId !== undefined) {
                // Проверяем, что команда существует, иначе получим ошибку внешнего ключа
                if (teamId && !(await Команда.findByPk(teamId))) {
                    return res.status(400).json({ error: 'Команда не найдена' });
                }

                await sequelize.transaction(async (t) => {
                    // Удаляем старые связи участника с командами
                    await Состоит_в_команде.destroy({ 
                        where: { id_Участника: participant.id_Участника },
                        transaction: t
                    });

                    // Если teamId не null, создаем новую связь
                    if (teamId) {
                        await Состоит_в_команде.create({
                            id_Участника: participant.id_Участника,
                            id_Команды: teamId,
                            Роль_в_команде: 'Игрок', // Значение по умолчанию
                            Дата_прихода: new Date()
                        }, { transaction: t });
                    }
                });
            }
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
            result.participant = apps.map(a => ({ ...toItem(a), categoryName: a.Категория?.Название || null }));
        }

        const teamIds = await getManagedTeamIds(req.user);
        if (teamIds.length) {
            const apps = await Команда_в_соревновании.findAll({
                where: { id_Команды: teamIds },
                include: [competitionInclude, { model: Команда, attributes: ['Название'] }],
                order: [[Соревнование, 'Дата_проведения', 'DESC']]
            });
            result.teams = apps.map(a => ({ ...toItem(a), teamId: a.id_Команды, teamName: a.Команда?.Название }));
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

router.get('/judge/:judgeId/matches', async (req, res) => {
    try {
        const ownJudgeId = await getCurrentJudgeId(req.user);
        // Судья может смотреть только свое расписание
        if (ownJudgeId !== null && String(ownJudgeId) !== String(req.params.judgeId)) {
            return res.status(403).json({ error: 'Нет доступа к расписанию другого судьи' });
        }

        const participantInclude = (as) => ({
            model: Участник,
            as,
            attributes: ['id_Участника'],
            include: [{ model: Пользователь, attributes: ['Фамилия', 'Имя'] }]
        });

        const matches = await Матч.findAll({
            where: { id_Судьи: req.params.judgeId },
            include: [
                { model: Соревнование, attributes: ['Название', 'Адрес', 'Место_проведения'] },
                { model: Команда, as: 'Команда1', attributes: ['Название'] },
                { model: Команда, as: 'Команда2', attributes: ['Название'] },
                participantInclude('Участник1'),
                participantInclude('Участник2')
            ],
            order: [['Дата', 'ASC'], ['Время', 'ASC']]
        });
        
        const formatted = matches.map(m => ({
            id: m.id_Матча,
            tournament: m.Соревнование?.Название || 'Без названия',
            location: m.Соревнование?.Адрес || m.Соревнование?.Место_проведения || 'Не указано',
            date: m.Дата,
            time: m.Время ? m.Время.slice(0, 5) : '00:00', // "12:00:00" -> "12:00"
            homeTeam: matchSideName(m.Команда1, m.Участник1, 'Не определен'),
            awayTeam: matchSideName(m.Команда2, m.Участник2, 'Не определен'),
            homeScore: Number(m.Счет_1) || 0, // NUMERIC приходит строкой
            awayScore: Number(m.Счет_2) || 0,
            timer: m.Таймер || '00:00',
            homeFouls: m.Нарушения_1 || 0,
            awayFouls: m.Нарушения_2 || 0,
            comment: m.Комментарий_Судьи || '',
            status: m.Статус || 'Ожидает'
        }));
        res.json(formatted);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

router.put('/judge/matches/:id/protocol', async (req, res) => {
    try {
        const { homeScore, awayScore, timer, homeFouls, awayFouls, comment, status } = req.body;
        const match = await Матч.findByPk(req.params.id);
        if (!match) return res.status(404).json({ error: 'Матч не найден' });

        // Судья может править только назначенные ему матчи
        const ownJudgeId = await getCurrentJudgeId(req.user);
        if (ownJudgeId !== null && match.id_Судьи !== ownJudgeId) {
            return res.status(403).json({ error: 'Этот матч назначен другому судье' });
        }

        await match.update({
            Счет_1: homeScore ?? match.Счет_1,
            Счет_2: awayScore ?? match.Счет_2,
            Таймер: timer ?? match.Таймер,
            Нарушения_1: homeFouls ?? match.Нарушения_1,
            Нарушения_2: awayFouls ?? match.Нарушения_2,
            Комментарий_Судьи: comment ?? match.Комментарий_Судьи,
            Статус: status ?? match.Статус
        });
        // Пересчет турнирной таблицы и продвижение победителя по сетке — этап 5

        res.json({ message: 'Протокол сохранен', match });
    } catch (error) {
        console.error('Ошибка сохранения протокола:', error);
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

        res.json({ message: 'Пользователь удален' });
    } catch (error) {
        console.error('ОШИБКА УДАЛЕНИЯ:', error);
        res.status(500).json({ error: error.message });
    }
});



module.exports = router;
