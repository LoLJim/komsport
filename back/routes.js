const express = require('express');
const { sequelize } = require('./models'); // <-- в начале файла, если еще не импортирован

const router = express.Router();

const bcrypt = require('bcrypt');
const { requireAuth, requireRole, requireSelfOrAdmin } = require('./middleware/auth');

// Убираем пароль из объекта пользователя перед отправкой на фронт
const toSafeUser = (user) => {
    const { Пароль, ...safeUser } = user.toJSON();
    return safeUser;
};

// Возвращает id_Судьи текущего пользователя (null для администратора)
const getCurrentJudgeId = async (user) => {
    if (user.Роль === 'Администратор') return null;
    const judge = await Судья.findOne({ where: { id_Пользователя: user.id_Пользователя } });
    return judge ? judge.id_Судьи : -1; // -1 — роль "Судья", но записи нет: доступа ни к чему
};

// =====================================================================
// ЗАЩИТА ГРУПП МАРШРУТОВ (должна стоять ДО объявления самих маршрутов)
// =====================================================================
router.use('/admin', requireRole('Администратор'));
router.use('/judge', requireRole('Судья', 'Администратор'));


const { 
    Пользователь, 
    Участник, 
    Команда, 
    Соревнование, 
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
// 1. АВТОРИЗАЦИЯ И РЕГИСТРАЦИЯ (Экраны Вход и Регистрация)
// =====================================================================

router.post('/login', async (req, res) => {
    //  ... swagger-комментарии без изменений ...
    try {
        const { email, password } = req.body;
        const user = await Пользователь.findOne({ where: { Email: email } });

        // Одинаковое сообщение для "нет email" и "неверный пароль" — не подсказываем злоумышленнику
        if (!user || !(await bcrypt.compare(password, user.Пароль))) {
            return res.status(401).json({ error: 'Неверный email или пароль' });
        }
        if (user.Статус_пользователя === 'Заблокирован') {
            return res.status(403).json({ error: 'Учетная запись заблокирована. Обратитесь к администратору.' });
        }
        // Проверка Email_Подтвержден появится на этапе 3, когда заработает отправка писем
        
        // СОХРАНЯЕМ СЕССИЮ
        req.session.userId = user.id_Пользователя;
        req.session.role = user.Роль;
        
        res.json({ message: 'Успешный вход', user: toSafeUser(user) });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});



router.post('/register', async (req, res) => {
    try {
        const { firstName, lastName, email, password, role } = req.body;

        // 0. Валидация
        if (!firstName || !lastName || !email || !password) {
            return res.status(400).json({ error: 'Заполните все обязательные поля' });
        }
        if (password.length < 6) {
            return res.status(400).json({ error: 'Пароль должен быть не короче 6 символов' });
        }

        // Самостоятельно можно зарегистрироваться только участником или тренером.
        // Судей и администраторов назначает администратор
        const allowedRoles = ['Участник', 'Тренер'];
        const safeRole = allowedRoles.includes(role) ? role : 'Участник';

        const emailTaken = await Пользователь.findOne({ where: { Email: email } });
        if (emailTaken) {
            return res.status(409).json({ error: 'Пользователь с таким email уже существует' });
        }

        // Генерируем уникальный логин из email: ivan, ivan1, ivan2...
        const baseLogin = email.split('@')[0];
        let login = baseLogin;
        let suffix = 1;
        while (await Пользователь.findOne({ where: { Логин: login } })) {
            login = `${baseLogin}${suffix++}`;
        }

        const passwordHash = await bcrypt.hash(password, 10);

        // 1–2. Создаем пользователя и запись роли атомарно:
        // если второй INSERT упадет, первый откатится
        const newUser = await sequelize.transaction(async (t) => {
            const user = await Пользователь.create({
                Имя: firstName,
                Фамилия: lastName,
                Email: email,
                Пароль: passwordHash,
                Роль: safeRole,
                Логин: login
            }, { transaction: t });

            if (safeRole === 'Участник') {
                await Участник.create({ id_Пользователя: user.id_Пользователя }, { transaction: t });
            } else if (safeRole === 'Тренер') {
                await Тренер.create({ id_Пользователя: user.id_Пользователя, Спортивная_организация: 'Не указана' }, { transaction: t });
            }

            return user;
        });

        // 3. СРАЗУ АВТОРИЗУЕМ (создаем сессию)
        // На этапе 3 здесь будет отправка письма с подтверждением вместо автовхода
        req.session.userId = newUser.id_Пользователя;
        req.session.role = newUser.Роль;
        
        res.status(201).json({ message: 'Пользователь создан и авторизован', user: toSafeUser(newUser) });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});


// =====================================================================
// 2. МЕРОПРИЯТИЯ (Экран Главная)
// =====================================================================



router.get('/events', async (req, res) => {
    try {
        const events = await Соревнование.findAll({
            order: [['Дата_проведения', 'DESC']]
        });

        // Для каждого турнира считаем участников через нашу модель напрямую
        const result = await Promise.all(events.map(async (e) => {
            const count = await Участник_в_соревновании.count({
                where: { id_Соревнования: e.id_Соревнования }
            });
            return {
                ...e.toJSON(),
                registeredCount: count
            };
        }));

        res.json(result);
    } catch (error) {
        console.error('ОШИБКА EVENTS:', error);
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
                experience: 'не указан' // В БД пока нет поля стажа тренера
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
        const { title, date, address, maxParticipants, judgeId, sportTypeId } = req.body;
        
        const tournament = await Соревнование.create({
            Название: title,
            Дата_проведения: date,
            Адрес: address,
            Максимальное_количество_участников: maxParticipants,
            id_Судьи: judgeId,
            id_Вида_Спорта: sportTypeId
        });
        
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
    //  #swagger.description = 'Получение текущих позиций команд в соревновании.'
    /*  #swagger.parameters['id'] = {
            in: 'path',
            description: 'ID соревнования',
            required: true,
            type: 'integer',
            example: 1
    } */
    /*  #swagger.responses[200] = { 
            description: 'Турнирная таблица.',
            schema: [{ id_ТаблицаКоманды: 1, Очки_команды: 20, Номер_места_команды: 1, Команда: { Название: 'Спартак' } }] 
    } */
    try {
        // Обратите внимание: в идеале нужно фильтровать по id_Соревнования, 
        // но в нашей тестовой таблице нет прямой связи, поэтому отдаем всё
        const standings = await Таблица_Команд.findAll({
            include: [{
                model: Команда,
                attributes: ['Название']
            }],
            order: [['Номер_места_команды', 'ASC']]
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
        const { title, date, address, maxParticipants, judgeId, sportTypeId } = req.body;
        const tournament = await Соревнование.findByPk(req.params.id);
        if (!tournament) return res.status(404).json({ error: 'Турнир не найден' });

        await tournament.update({
            Название: title || tournament.Название,
            Дата_проведения: date || tournament.Дата_проведения,
            Адрес: address || tournament.Адрес,
            Максимальное_количество_участников: maxParticipants !== undefined ? maxParticipants : tournament.Максимальное_количество_участников,
            id_Судьи: judgeId || tournament.id_Судьи,
            id_Вида_Спорта: sportTypeId || tournament.id_Вида_Спорта
        });

        res.json({ message: 'Турнир обновлен', tournament });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

router.delete('/admin/tournaments/:id', async (req, res) => {
    //  #swagger.tags = ['Admin']
    //  #swagger.summary = 'Удалить турнир'
    try {
        const id = req.params.id;
        const tournament = await Соревнование.findByPk(id);
        if (!tournament) return res.status(404).json({ error: 'Турнир не найден' });

        // Удаляем все зависимые записи в одной транзакции:
        // либо удалится всё, либо ничего
        await sequelize.transaction(async (t) => {
            await Победители_среди_участников.destroy({ where: { id_Соревнования: id }, transaction: t });
            await Победители_среди_команд.destroy({ where: { id_Соревнования: id }, transaction: t });
            await Участник_в_соревновании.destroy({ where: { id_Соревнования: id }, transaction: t });
            await Команда_в_соревновании.destroy({ where: { id_Соревнования: id }, transaction: t });

            // Сетка ссылается сама на себя — сначала разрываем связи родитель/потомок
            await Турнирная_Сетка.update(
                { id_Родительской_Сетки: null },
                { where: { id_Соревнования: id }, transaction: t }
            );
            await Турнирная_Сетка.destroy({ where: { id_Соревнования: id }, transaction: t });

            await tournament.destroy({ transaction: t });
        });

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
            category: 'Высшая', // В БД пока нет этого поля, ставим заглушку
            experience: `${j.Возраст} лет`,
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


router.get('/me', async (req, res) => {
    try {
        if (!req.session.userId) {
            return res.status(401).json({ error: 'Не авторизован' });
        }
        const user = await Пользователь.findByPk(req.session.userId, {
            attributes: { exclude: ['Пароль'] }
        });
        res.json(user);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});


router.post('/logout', (req, res) => {
    req.session.destroy((err) => {
        if (err) return res.status(500).json({ error: 'Ошибка выхода' });
        res.clearCookie('connect.sid'); // Очищаем куки
        res.json({ message: 'Выход выполнен' });
    });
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

        const matches = await Соревнование.findAll({
            where: { id_Судьи: req.params.judgeId }
        });
        
        const formatted = matches.map(m => ({
            id: m.id_Соревнования,
            tournament: m.Название,
            location: m.Адрес || 'Не указано',
            date: m.Дата_проведения,
            time: m.Время_проведения || '00:00',
            homeTeam: 'Команда А', 
            awayTeam: 'Команда Б',
            homeScore: m.Счет_Хозяева || 0,
            awayScore: m.Счет_Гости || 0,
            timer: m.Таймер || '00:00',
            homeFouls: m.Нарушения_Хозяева || 0,
            awayFouls: m.Нарушения_Гости || 0,
            comment: m.Комментарий_Судьи || '',
            status: m.Статус_Матча || 'Ожидает'
        }));
        res.json(formatted);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

router.put('/judge/matches/:id/protocol', async (req, res) => {
    try {
        const { homeScore, awayScore, timer, homeFouls, awayFouls, comment, status } = req.body;
        const match = await Соревнование.findByPk(req.params.id);
        if (!match) return res.status(404).json({ error: 'Матч не найден' });

        // Судья может править только назначенные ему матчи
        const ownJudgeId = await getCurrentJudgeId(req.user);
        if (ownJudgeId !== null && match.id_Судьи !== ownJudgeId) {
            return res.status(403).json({ error: 'Этот матч назначен другому судье' });
        }

        await match.update({
            Счет_Хозяева: homeScore ?? match.Счет_Хозяева,
            Счет_Гости: awayScore ?? match.Счет_Гости,
            Таймер: timer ?? match.Таймер,
            Нарушения_Хозяева: homeFouls ?? match.Нарушения_Хозяева,
            Нарушения_Гости: awayFouls ?? match.Нарушения_Гости,
            Комментарий_Судьи: comment ?? match.Комментарий_Судьи,
            Статус_Матча: status ?? match.Статус_Матча
        });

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
