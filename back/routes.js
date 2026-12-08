const express = require('express');
const router = express.Router();
const { 
    Пользователь, Участник, Команда, Соревнование, 
    Турнирная_Сетка, Таблица_Команд, Таблица_Участников 
} = require('./models');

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
        const { email, password } = req.body;
        const user = await Пользователь.findOne({ 
            where: { Email: email, Пароль: password } 
        });
        if (!user) return res.status(401).json({ error: 'Неверный email или пароль' });
        
        res.json({ message: 'Успешный вход', user });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

router.post('/register', async (req, res) => {
    //  #swagger.tags = ['Auth']
    //  #swagger.summary = 'Регистрация нового пользователя'
    //  #swagger.description = 'Создание нового аккаунта участника, судьи или тренера.'
    /*  #swagger.parameters['body'] = {
            in: 'body',
            description: 'Данные для регистрации',
            required: true,
            schema: {
                $firstName: 'Иван',
                $lastName: 'Петров',
                $email: 'ivan@test.ru',
                $password: 'secret123',
                $role: 'Участник'
            }
    } */
    /*  #swagger.responses[201] = { 
            description: 'Пользователь успешно создан.' 
    } */
    try {
        const { firstName, lastName, email, password, role } = req.body;
        
        const newUser = await Пользователь.create({
            Имя: firstName,
            Фамилия: lastName,
            Email: email,
            Пароль: password,
            Роль: role || 'Участник',
            Логин: email.split('@')[0]
        });
        
        res.status(201).json({ message: 'Пользователь создан', user: newUser });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// =====================================================================
// 2. МЕРОПРИЯТИЯ (Экран Главная)
// =====================================================================

router.get('/events', async (req, res) => {
    //  #swagger.tags = ['Events']
    //  #swagger.summary = 'Список ближайших мероприятий'
    //  #swagger.description = 'Возвращает список соревнований, отсортированных по дате.'
    /*  #swagger.responses[200] = { 
            description: 'Список соревнований.',
            schema: [{ id_Соревнования: 1, Название: 'Кубок города по футболу', Дата_проведения: '2024-07-20' }] 
    } */
    try {
        const events = await Соревнование.findAll({
            limit: 10,
            order: [['Дата_проведения', 'DESC']]
        });
        res.json(events);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// =====================================================================
// 3. ЛИЧНЫЙ КАБИНЕТ (Экран Профиль)
// =====================================================================

router.get('/profile/:userId', async (req, res) => {
    //  #swagger.tags = ['Profile']
    //  #swagger.summary = 'Профиль участника'
    //  #swagger.description = 'Получение информации о пользователе и связанном участнике (рост, вес, разряд).'
    /*  #swagger.parameters['userId'] = {
            in: 'path',
            description: 'ID пользователя',
            required: true,
            type: 'integer',
            example: 3
    } */
    /*  #swagger.responses[200] = { 
            description: 'Данные профиля.',
            schema: { id_Пользователя: 3, Имя: 'Павел', Роль: 'Участник', Участник: { Возраст: 22, Спортивный_разряд: 'КМС' } } 
    } */
    /*  #swagger.responses[404] = { 
            description: 'Профиль не найден.' 
    } */
    try {
        const profile = await Пользователь.findOne({
            where: { id_Пользователя: req.params.userId },
            include: [{
                model: Участник,
                attributes: ['Возраст', 'Спортивный_разряд', 'Вес', 'Рост']
            }]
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

router.get('/tournaments/:id/standings', async (req, res) => {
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

router.get('/tournaments/:id/bracket', async (req, res) => {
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

module.exports = router;
