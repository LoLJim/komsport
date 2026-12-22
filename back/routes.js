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
                    attributes: ['Возраст', 'Спортивный_разряд', 'Вес', 'Рост', 'Пол'],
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
        const { firstName, lastName, age, height, weight, rank, gender, teamId } = req.body;
        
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
            await participant.update({
                Возраст: age ? parseInt(age) : participant.Возраст,
                Рост: height ? parseInt(height) : participant.Рост,
                Вес: weight ? parseInt(weight) : participant.Вес,
                Спортивный_разряд: rank || participant.Спортивный_разряд,
                Пол: gender || participant.Пол
            });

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
// 11. ЗАПИСЬ НА СОРЕВНОВАНИЕ
// =====================================================================

router.post('/tournaments/:id/register', requireAuth, async (req, res) => {
    //  #swagger.tags = ['Tournaments']
    //  #swagger.summary = 'Записаться на соревнование'
    //  #swagger.description = 'Добавляет текущего пользователя (участника) в список участников соревнования.'
    try {
        const { id } = req.params; // ID соревнования
        const userId = req.user.id_Пользователя; // Берем из сессии, а НЕ из тела запроса

        // 1. Проверяем, существует ли такой турнир
        const tournament = await Соревнование.findByPk(id);
        if (!tournament) {
            return res.status(404).json({ error: 'Соревнование не найдено' });
        }

        // 2. Находим Участника, привязанного к этому пользователю
        // (В нашей БД участник и пользователь - разные таблицы)
        const participant = await Участник.findOne({ where: { id_Пользователя: userId } });
        if (!participant) {
            return res.status(400).json({ error: 'Вы не зарегистрированы как Участник. Обратитесь к администратору.' });
        }

        // ... далее без изменений (проверка повторной записи и create)


        // 4. Проверяем, не записан ли уже этот участник на турнир
        const existingRegistration = await Участник_в_соревновании.findOne({
            where: { 
                id_Участника: participant.id_Участника,
                id_Соревнования: id 
            }
        });

        if (existingRegistration) {
            return res.status(400).json({ error: 'Вы уже записаны на это соревнование' });
        }

        // 5. Записываем!
        await Участник_в_соревновании.create({
            id_Участника: participant.id_Участника,
            id_Соревнования: id
        });

        res.status(201).json({ message: 'Вы успешно записаны на соревнование!' });

    } catch (error) {
        console.error(error);
        res.status(500).json({ error: error.message });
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

// Название стороны матча: команда (футбол) или участник (бокс, шахматы)
const matchSideName = (team, participant, fallback) => {
    if (team) return team.Название;
    if (participant?.Пользователь) return `${participant.Пользователь.Фамилия} ${participant.Пользователь.Имя}`;
    return fallback;
};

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
