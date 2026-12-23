const { Sequelize, DataTypes } = require('sequelize');

const sequelize = new Sequelize(
    process.env.DB_NAME, 
    process.env.DB_USER, 
    process.env.DB_PASSWORD, 
    {
        host: process.env.DB_HOST,
        dialect: 'postgres',
        logging: false,
        // Короткие псевдонимы в SQL: кириллические имена во вложенных include
        // превышают лимит PostgreSQL в 63 байта и обрезаются
        minifyAliases: true,
        define: {
            timestamps: false,
            underscored: true,
            freezeTableName: true
        }
    }
);


// --- МОДЕЛИ ---

const Пользователь = sequelize.define('Пользователь', {
    id_Пользователя: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, field: 'id_Пользователя' },
    Логин: { type: DataTypes.STRING, unique: true, allowNull: false, field: 'Логин' },
    Пароль: { type: DataTypes.STRING, allowNull: false, field: 'Пароль' },
    Фамилия: { type: DataTypes.STRING, allowNull: false, field: 'Фамилия' },
    Имя: { type: DataTypes.STRING, allowNull: false, field: 'Имя' },
    Отчество: { type: DataTypes.STRING, field: 'Отчество' },
    Аватар: { type: DataTypes.STRING, field: 'Аватар' },
    Email: { type: DataTypes.STRING, allowNull: false, field: 'email' },
    Email_Подтвержден: { type: DataTypes.BOOLEAN, defaultValue: false, field: 'email_Подтвержден' },
    Роль: { type: DataTypes.STRING, validate: { isIn: [['Администратор', 'Судья', 'Тренер', 'Участник']] }, field: 'Роль' },
    Статус_пользователя: { type: DataTypes.STRING, defaultValue: 'Активен', field: 'Статус_пользователя' },
    Дата_регистрации: { type: DataTypes.DATEONLY, defaultValue: DataTypes.NOW, field: 'Дата_регистрации' }
}, { tableName: 'Пользователь' });

// Формат зачета: система проведения, тип результата и направление сортировки
const Шаблон_Таблиц = sequelize.define('Шаблон_Таблиц', {
    id_Шаблона: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, field: 'id_Шаблона' },
    Название: { type: DataTypes.STRING, allowNull: false, field: 'Название' },
    Шаблон: { type: DataTypes.TEXT, field: 'Шаблон' },
    Система: { type: DataTypes.STRING, defaultValue: 'Олимпийская', field: 'Система' },
    Тип_результата: { type: DataTypes.STRING, field: 'Тип_результата' },
    Лучше_меньше: { type: DataTypes.BOOLEAN, defaultValue: false, field: 'Лучше_меньше' }
}, { tableName: 'Шаблон_Таблиц' });

const Тип_соревнования = sequelize.define('Тип_соревнования', {
    id_Типа_Соревнования: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, field: 'id_Типа_Соревнования' },
    Название_типа: { type: DataTypes.STRING, allowNull: false, field: 'Название_типа' },
    Описание_типа: { type: DataTypes.TEXT, field: 'Описание_типа' }
}, { tableName: 'Тип_соревнования' });

// Токены подтверждения email и сброса пароля (этап 3)
const Токен_пользователя = sequelize.define('Токен_пользователя', {
    Токен: { type: DataTypes.STRING(64), primaryKey: true, field: 'Токен' },
    id_Пользователя: { type: DataTypes.INTEGER, allowNull: false, field: 'id_Пользователя' },
    Тип: { type: DataTypes.STRING, allowNull: false, field: 'Тип' },
    Истекает: { type: DataTypes.DATE, allowNull: false, field: 'Истекает' }
}, { tableName: 'Токен_пользователя' });


// НОВАЯ модель: Вид спорта
const Вид_спорта = sequelize.define('Вид_спорта', {
    id_Вида_Спорта: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, field: 'id_Вида_Спорта' },
    Название_вида: { type: DataTypes.STRING, field: 'Название_вида' },
    Описание_вида: { type: DataTypes.TEXT, field: 'Описание_вида' },
    id_Шаблона: { type: DataTypes.INTEGER, field: 'id_Шаблона' }
}, { tableName: 'Вид_спорта' });

const Участник = sequelize.define('Участник', {
    id_Участника: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, field: 'id_Участника' },
    id_Пользователя: { type: DataTypes.INTEGER, unique: true, field: 'id_Пользователя' },
    id_Вида_Спорта: { type: DataTypes.INTEGER, field: 'id_Вида_Спорта' },
    Пол: { type: DataTypes.STRING, field: 'Пол' },
    Спортивный_разряд: { type: DataTypes.STRING, field: 'Спортивный_разряд' },
    Дата_регистрации: { type: DataTypes.DATEONLY, field: 'Дата_регистрации' },
    Рост: { type: DataTypes.INTEGER, field: 'Рост' },
    Вес: { type: DataTypes.INTEGER, field: 'Вес' },
    Возраст: { type: DataTypes.INTEGER, field: 'Возраст' },
    Дата_рождения: { type: DataTypes.DATEONLY, field: 'Дата_рождения' },
    Группа_инвалидности: { type: DataTypes.STRING, field: 'Группа_инвалидности' },
    Весовая_категория: { type: DataTypes.STRING, field: 'Весовая_категория' },
    id_Тренера: { type: DataTypes.INTEGER, field: 'id_Тренера' }
}, { tableName: 'Участник' });

const Судья = sequelize.define('Судья', {
    id_Судьи: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, field: 'id_Судьи' },
    id_Пользователя: { type: DataTypes.INTEGER, unique: true, field: 'id_Пользователя' },
    Возраст: { type: DataTypes.INTEGER, field: 'Возраст' },
    Организация: { type: DataTypes.STRING, field: 'Организация' },
    Категория_судьи: { type: DataTypes.STRING, field: 'Категория_судьи' },
    Стаж_лет: { type: DataTypes.INTEGER, field: 'Стаж_лет' },
    id_Вида_Спорта: { type: DataTypes.INTEGER, field: 'id_Вида_Спорта' }
}, { tableName: 'Судья' });

const Тренер = sequelize.define('Тренер', {
    id_Тренера: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, field: 'id_Тренера' },
    id_Пользователя: { type: DataTypes.INTEGER, unique: true, field: 'id_Пользователя' },
    Дата_регистрации: { type: DataTypes.DATEONLY, field: 'Дата_регистрации' },
    Дата_посл_изменения_профиля: { type: DataTypes.DATEONLY, field: 'Дата_посл_изменения_профиля' },
    id_Вида_Спорта: { type: DataTypes.INTEGER, field: 'id_Вида_Спорта' },
    Спортивная_организация: { type: DataTypes.STRING, field: 'Спортивная_организация' },
    Стаж_лет: { type: DataTypes.INTEGER, field: 'Стаж_лет' }
}, { tableName: 'Тренер' });

const Команда = sequelize.define('Команда', {
    id_Команды: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, field: 'id_Команды' },
    Название: { type: DataTypes.STRING, allowNull: false, field: 'Название' },
    Описание: { type: DataTypes.TEXT, field: 'Описание' },
    id_Вида_Спорта: { type: DataTypes.INTEGER, field: 'id_Вида_Спорта' },
    id_Тренера: { type: DataTypes.INTEGER, field: 'id_Тренера' },
    id_Капитана: { type: DataTypes.INTEGER, field: 'id_Капитана' }
}, { tableName: 'Команда' });

const Соревнование = sequelize.define('Соревнование', {
    id_Соревнования: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, field: 'id_Соревнования' },
    Название: { type: DataTypes.STRING, allowNull: false, field: 'Название' },
    Инициатор: { type: DataTypes.STRING, field: 'Инициатор' },
    Описание: { type: DataTypes.TEXT, field: 'Описание' },
    Место_проведения: { type: DataTypes.STRING, field: 'Место_проведения' },
    Адрес: { type: DataTypes.STRING, field: 'Адрес' },
    Изображение: { type: DataTypes.STRING, field: 'Изображение' },
    id_Типа_Соревнования: { type: DataTypes.INTEGER, field: 'id_Типа_Соревнования' },
    id_Вида_Спорта: { type: DataTypes.INTEGER, field: 'id_Вида_Спорта' },
    Макс_участников: { type: DataTypes.INTEGER, field: 'Макс_участников' },
    Ограничение_по_возрасту: { type: DataTypes.STRING, field: 'Ограничение_по_возрасту' },
    Ограничение_по_здоровью: { type: DataTypes.TEXT, field: 'Ограничение_по_здоровью' },
    Ограничение_по_весовой_категории: { type: DataTypes.STRING, field: 'Ограничение_по_весовой_категории' },
    Ограничение_по_разряду: { type: DataTypes.STRING, field: 'Ограничение_по_разряду' },
    Дата_проведения: { type: DataTypes.DATEONLY, field: 'Дата_проведения' },
    Время_проведения: { type: DataTypes.TIME, field: 'Время_проведения' },
    Крайний_срок_записи: { type: DataTypes.DATEONLY, field: 'Крайний_срок_записи' },
    Формат_участия: { type: DataTypes.STRING, defaultValue: 'Индивидуальный', field: 'Формат_участия' },
    Статус: { type: DataTypes.STRING, defaultValue: 'Регистрация', field: 'Статус' },
    id_Судьи: { type: DataTypes.INTEGER, field: 'id_Судьи' }
}, { tableName: 'Соревнование' });

const Турнирная_Сетка = sequelize.define('Турнирная_Сетка', {
    id_Сетки: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, field: 'id_Сетки' },
    id_Соревнования: { type: DataTypes.INTEGER, field: 'id_Соревнования' },
    id_Категории: { type: DataTypes.INTEGER, field: 'id_Категории' },
    Уровень_вложенности: { type: DataTypes.INTEGER, field: 'Уровень_вложенности' },
    id_Родительской_Сетки: { type: DataTypes.INTEGER, field: 'id_Родительской_Сетки' },
    Название_этапа: { type: DataTypes.STRING, field: 'Название_этапа' }
}, { tableName: 'Турнирная_Сетка' });

// Категория зачета внутри соревнования (возраст, пол, вес, инвалидность)
const Категория = sequelize.define('Категория', {
    id_Категории: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, field: 'id_Категории' },
    id_Соревнования: { type: DataTypes.INTEGER, allowNull: false, field: 'id_Соревнования' },
    Название: { type: DataTypes.STRING, allowNull: false, field: 'Название' },
    Пол: { type: DataTypes.STRING, field: 'Пол' },
    Возраст_от: { type: DataTypes.INTEGER, field: 'Возраст_от' },
    Возраст_до: { type: DataTypes.INTEGER, field: 'Возраст_до' },
    Вес_от: { type: DataTypes.INTEGER, field: 'Вес_от' },
    Вес_до: { type: DataTypes.INTEGER, field: 'Вес_до' },
    Группа_инвалидности: { type: DataTypes.STRING, field: 'Группа_инвалидности' }
}, { tableName: 'Категория' });

// Матч — узел турнирной сетки
const Матч = sequelize.define('Матч', {
    id_Матча: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, field: 'id_Матча' },
    id_Соревнования: { type: DataTypes.INTEGER, allowNull: false, field: 'id_Соревнования' },
    id_Сетки: { type: DataTypes.INTEGER, field: 'id_Сетки' },
    id_Следующего_Матча: { type: DataTypes.INTEGER, field: 'id_Следующего_Матча' },
    Номер_в_этапе: { type: DataTypes.INTEGER, field: 'Номер_в_этапе' },
    id_Команды_1: { type: DataTypes.INTEGER, field: 'id_Команды_1' },
    id_Команды_2: { type: DataTypes.INTEGER, field: 'id_Команды_2' },
    id_Участника_1: { type: DataTypes.INTEGER, field: 'id_Участника_1' },
    id_Участника_2: { type: DataTypes.INTEGER, field: 'id_Участника_2' },
    // NUMERIC приходит из pg строкой ("2.0") — в маршрутах приводим к Number
    Счет_1: { type: DataTypes.DECIMAL(5, 1), defaultValue: 0, field: 'Счет_1' },
    Счет_2: { type: DataTypes.DECIMAL(5, 1), defaultValue: 0, field: 'Счет_2' },
    Нарушения_1: { type: DataTypes.INTEGER, defaultValue: 0, field: 'Нарушения_1' },
    Нарушения_2: { type: DataTypes.INTEGER, defaultValue: 0, field: 'Нарушения_2' },
    Таймер: { type: DataTypes.STRING, defaultValue: '00:00', field: 'Таймер' },
    Таймер_секунд: { type: DataTypes.INTEGER, defaultValue: 0, field: 'Таймер_секунд' },
    Таймер_запущен: { type: DataTypes.DATE, field: 'Таймер_запущен' },
    Дата: { type: DataTypes.DATEONLY, field: 'Дата' },
    Время: { type: DataTypes.TIME, field: 'Время' },
    id_Судьи: { type: DataTypes.INTEGER, field: 'id_Судьи' },
    Статус: { type: DataTypes.STRING, defaultValue: 'Ожидает', field: 'Статус' },
    Комментарий_Судьи: { type: DataTypes.TEXT, field: 'Комментарий_Судьи' }
}, { tableName: 'Матч' });


const Таблица_Участников = sequelize.define('Таблица_Участников', {
    id_ТаблицаУчастника: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, field: 'id_ТаблицаУчастника' },
    id_Соревнования: { type: DataTypes.INTEGER, allowNull: false, field: 'id_Соревнования' },
    id_Категории: { type: DataTypes.INTEGER, field: 'id_Категории' },
    id_Участника: { type: DataTypes.INTEGER, field: 'id_Участника' },
    Результат: { type: DataTypes.STRING, field: 'Результат' },
    Очки_участника: { type: DataTypes.DECIMAL(10, 2), field: 'Очки_участника' },
    Номер_места_участника: { type: DataTypes.INTEGER, field: 'Номер_места_участника' }
}, { tableName: 'Таблица_Участников' });

const Таблица_Команд = sequelize.define('Таблица_Команд', {
    id_ТаблицаКоманды: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, field: 'id_ТаблицаКоманды' },
    id_Соревнования: { type: DataTypes.INTEGER, allowNull: false, field: 'id_Соревнования' },
    id_Команды: { type: DataTypes.INTEGER, field: 'id_Команды' },
    Игр: { type: DataTypes.INTEGER, defaultValue: 0, field: 'Игр' },
    Побед: { type: DataTypes.INTEGER, defaultValue: 0, field: 'Побед' },
    Ничьих: { type: DataTypes.INTEGER, defaultValue: 0, field: 'Ничьих' },
    Поражений: { type: DataTypes.INTEGER, defaultValue: 0, field: 'Поражений' },
    Забито: { type: DataTypes.INTEGER, defaultValue: 0, field: 'Забито' },
    Пропущено: { type: DataTypes.INTEGER, defaultValue: 0, field: 'Пропущено' },
    Очки_команды: { type: DataTypes.INTEGER, defaultValue: 0, field: 'Очки_команды' },
    Номер_места_команды: { type: DataTypes.INTEGER, field: 'Номер_места_команды' }
}, { tableName: 'Таблица_Команд' });

const Участник_в_соревновании = sequelize.define('Участник_в_соревновании', {
    id_Участника: { type: DataTypes.INTEGER, primaryKey: true, field: 'id_Участника' },
    id_Соревнования: { type: DataTypes.INTEGER, primaryKey: true, field: 'id_Соревнования' },
    id_Категории: { type: DataTypes.INTEGER, field: 'id_Категории' },
    Статус_заявки: { type: DataTypes.STRING, defaultValue: 'Подана', field: 'Статус_заявки' },
    Дата_заявки: { type: DataTypes.DATE, defaultValue: DataTypes.NOW, field: 'Дата_заявки' }
}, { tableName: 'Участник_в_соревновании', timestamps: false });

const Состоит_в_команде = sequelize.define('Состоит_в_команде', {
    id_Команды: { type: DataTypes.INTEGER, primaryKey: true, field: 'id_Команды' },
    id_Участника: { type: DataTypes.INTEGER, primaryKey: true, field: 'id_Участника' },
    Роль_в_команде: { type: DataTypes.STRING, field: 'Роль_в_команде' },
    Дата_прихода: { type: DataTypes.DATEONLY, field: 'Дата_прихода' },
    Дата_ухода: { type: DataTypes.DATEONLY, field: 'Дата_ухода' },
    Причина_ухода: { type: DataTypes.TEXT, field: 'Причина_ухода' }
}, { tableName: 'Состоит_в_команде', timestamps: false });

// Приглашение в команду (от команды игроку) или запрос на вступление (от игрока команде)
const Приглашение = sequelize.define('Приглашение', {
    id_Приглашения: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, field: 'id_Приглашения' },
    id_Команды: { type: DataTypes.INTEGER, allowNull: false, field: 'id_Команды' },
    id_Участника: { type: DataTypes.INTEGER, allowNull: false, field: 'id_Участника' },
    Тип: { type: DataTypes.STRING, allowNull: false, field: 'Тип' },
    Статус: { type: DataTypes.STRING, defaultValue: 'Ожидает', field: 'Статус' },
    Дата_создания: { type: DataTypes.DATE, defaultValue: DataTypes.NOW, field: 'Дата_создания' }
}, { tableName: 'Приглашение', timestamps: false });


const Команда_в_соревновании = sequelize.define('Команда_в_соревновании', {
    id_Команды: { type: DataTypes.INTEGER, primaryKey: true, field: 'id_Команды' },
    id_Соревнования: { type: DataTypes.INTEGER, primaryKey: true, field: 'id_Соревнования' },
    Статус_заявки: { type: DataTypes.STRING, defaultValue: 'Подана', field: 'Статус_заявки' },
    Дата_заявки: { type: DataTypes.DATE, defaultValue: DataTypes.NOW, field: 'Дата_заявки' }
}, { tableName: 'Команда_в_соревновании', timestamps: false });

const Победители_среди_участников = sequelize.define('Победители_среди_участников', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, field: 'id' },
    id_ТаблицаУчастника: { type: DataTypes.INTEGER, field: 'id_ТаблицаУчастника' },
    id_Соревнования: { type: DataTypes.INTEGER, field: 'id_Соревнования' },
    Этап_соревнования: { type: DataTypes.STRING, field: 'Этап_соревнования' },
    id_Судьи: { type: DataTypes.INTEGER, field: 'id_Судьи' }
}, { tableName: 'Победители_среди_участников', timestamps: false });

const Победители_среди_команд = sequelize.define('Победители_среди_команд', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, field: 'id' },
    id_ТаблицаКоманды: { type: DataTypes.INTEGER, field: 'id_ТаблицаКоманды' },
    id_Соревнования: { type: DataTypes.INTEGER, field: 'id_Соревнования' },
    Этап_соревнования: { type: DataTypes.STRING, field: 'Этап_соревнования' },
    id_Судьи: { type: DataTypes.INTEGER, field: 'id_Судьи' }
}, { tableName: 'Победители_среди_команд', timestamps: false });

// =====================================================================
// АССОЦИАЦИИ (все связи между моделями)
// =====================================================================

// --- Пользователь <-> роли ---
Пользователь.hasOne(Участник, { foreignKey: 'id_Пользователя' });
Участник.belongsTo(Пользователь, { foreignKey: 'id_Пользователя' });

Пользователь.hasOne(Судья, { foreignKey: 'id_Пользователя' });
Судья.belongsTo(Пользователь, { foreignKey: 'id_Пользователя' });

Пользователь.hasOne(Тренер, { foreignKey: 'id_Пользователя' });
Тренер.belongsTo(Пользователь, { foreignKey: 'id_Пользователя' });

// --- Вид спорта ---
Вид_спорта.hasMany(Соревнование, { foreignKey: 'id_Вида_Спорта' });
Соревнование.belongsTo(Вид_спорта, { foreignKey: 'id_Вида_Спорта' });

Вид_спорта.hasMany(Участник, { foreignKey: 'id_Вида_Спорта' });
Участник.belongsTo(Вид_спорта, { foreignKey: 'id_Вида_Спорта' });

Вид_спорта.hasMany(Команда, { foreignKey: 'id_Вида_Спорта' });
Команда.belongsTo(Вид_спорта, { foreignKey: 'id_Вида_Спорта' });

Вид_спорта.hasMany(Судья, { foreignKey: 'id_Вида_Спорта' });
Судья.belongsTo(Вид_спорта, { foreignKey: 'id_Вида_Спорта' });

Вид_спорта.hasMany(Тренер, { foreignKey: 'id_Вида_Спорта' });
Тренер.belongsTo(Вид_спорта, { foreignKey: 'id_Вида_Спорта' });

// --- Тренер <-> Участник, Команда (FK id_Тренера в Участник и Команда) ---
Тренер.hasMany(Участник, { foreignKey: 'id_Тренера' });
Участник.belongsTo(Тренер, { foreignKey: 'id_Тренера' });

Тренер.hasMany(Команда, { foreignKey: 'id_Тренера' });
Команда.belongsTo(Тренер, { foreignKey: 'id_Тренера' });

// --- Судья <-> Соревнование (FK id_Судьи в Соревнование) ---
Судья.hasMany(Соревнование, { foreignKey: 'id_Судьи' });
Соревнование.belongsTo(Судья, { foreignKey: 'id_Судьи' });

// --- Участник <-> Команда (many-to-many через Состоит_в_команде) ---
Участник.belongsToMany(Команда, { 
    through: Состоит_в_команде, 
    foreignKey: 'id_Участника',
    otherKey: 'id_Команды',
    as: 'Команды'
});
Команда.belongsToMany(Участник, { 
    through: Состоит_в_команде, 
    foreignKey: 'id_Команды',
    otherKey: 'id_Участника',
    as: 'Участники'
});

// --- Соревнование <-> Команда (many-to-many через Команда_в_соревновании) ---
Соревнование.belongsToMany(Команда, { 
    through: Команда_в_соревновании, 
    foreignKey: 'id_Соревнования',
    otherKey: 'id_Команды',
    as: 'Команды'
});
Команда.belongsToMany(Соревнование, { 
    through: Команда_в_соревновании, 
    foreignKey: 'id_Команды',
    otherKey: 'id_Соревнования',
    as: 'Соревнования'
});

// --- Соревнование <-> Участник (many-to-many через Участник_в_соревновании) ---
// ЭТО ТО, ЧЕГО НЕ ХВАТАЛО ДЛЯ include: [Участник] в /events
Соревнование.belongsToMany(Участник, { 
    through: Участник_в_соревновании, 
    foreignKey: 'id_Соревнования',
    otherKey: 'id_Участника',
    as: 'Участники'
});
Участник.belongsToMany(Соревнование, { 
    through: Участник_в_соревновании, 
    foreignKey: 'id_Участника',
    otherKey: 'id_Соревнования',
    as: 'Соревнования'
});

// --- Турнирная сетка ---
Соревнование.hasMany(Турнирная_Сетка, { foreignKey: 'id_Соревнования' });
Турнирная_Сетка.belongsTo(Соревнование, { foreignKey: 'id_Соревнования' });

// --- Таблица команд <-> Команда (для include в /standings) ---
Команда.hasMany(Таблица_Команд, { foreignKey: 'id_Команды' });
Таблица_Команд.belongsTo(Команда, { foreignKey: 'id_Команды' });

// --- Таблица участников <-> Участник ---
Участник.hasMany(Таблица_Участников, { foreignKey: 'id_Участника' });
Таблица_Участников.belongsTo(Участник, { foreignKey: 'id_Участника' });

// --- Победители ---
Таблица_Участников.hasMany(Победители_среди_участников, { foreignKey: 'id_ТаблицаУчастника' });
Победители_среди_участников.belongsTo(Таблица_Участников, { foreignKey: 'id_ТаблицаУчастника' });
Соревнование.hasMany(Победители_среди_участников, { foreignKey: 'id_Соревнования' });
Победители_среди_участников.belongsTo(Соревнование, { foreignKey: 'id_Соревнования' });

Таблица_Команд.hasMany(Победители_среди_команд, { foreignKey: 'id_ТаблицаКоманды' });
Победители_среди_команд.belongsTo(Таблица_Команд, { foreignKey: 'id_ТаблицаКоманды' });
Соревнование.hasMany(Победители_среди_команд, { foreignKey: 'id_Соревнования' });
Победители_среди_команд.belongsTo(Соревнование, { foreignKey: 'id_Соревнования' });

// --- Справочники ---
Шаблон_Таблиц.hasMany(Вид_спорта, { foreignKey: 'id_Шаблона' });
Вид_спорта.belongsTo(Шаблон_Таблиц, { foreignKey: 'id_Шаблона' });

Тип_соревнования.hasMany(Соревнование, { foreignKey: 'id_Типа_Соревнования' });
Соревнование.belongsTo(Тип_соревнования, { foreignKey: 'id_Типа_Соревнования' });

Пользователь.hasMany(Токен_пользователя, { foreignKey: 'id_Пользователя' });
Токен_пользователя.belongsTo(Пользователь, { foreignKey: 'id_Пользователя' });

// --- Капитан команды ---
Команда.belongsTo(Участник, { foreignKey: 'id_Капитана', as: 'Капитан' });

// --- Категории ---
Соревнование.hasMany(Категория, { foreignKey: 'id_Соревнования', as: 'Категории' });
Категория.belongsTo(Соревнование, { foreignKey: 'id_Соревнования' });

// --- Заявки (прямой доступ к связующей таблице, нужен для статуса и категории) ---
Участник_в_соревновании.belongsTo(Участник, { foreignKey: 'id_Участника' });
Участник_в_соревновании.belongsTo(Соревнование, { foreignKey: 'id_Соревнования' });
Участник_в_соревновании.belongsTo(Категория, { foreignKey: 'id_Категории' });
Категория.hasMany(Участник_в_соревновании, { foreignKey: 'id_Категории' });

Команда_в_соревновании.belongsTo(Команда, { foreignKey: 'id_Команды' });
Команда_в_соревновании.belongsTo(Соревнование, { foreignKey: 'id_Соревнования' });

// --- Вложенность сетки (дерево) ---
Турнирная_Сетка.hasMany(Турнирная_Сетка, { foreignKey: 'id_Родительской_Сетки', as: 'Дочерние' });
Турнирная_Сетка.belongsTo(Турнирная_Сетка, { foreignKey: 'id_Родительской_Сетки', as: 'Родитель' });

// --- Корневой узел сетки относится к категории ---
Категория.hasMany(Турнирная_Сетка, { foreignKey: 'id_Категории' });
Турнирная_Сетка.belongsTo(Категория, { foreignKey: 'id_Категории' });


// --- Матчи ---
Соревнование.hasMany(Матч, { foreignKey: 'id_Соревнования', as: 'Матчи' });
Матч.belongsTo(Соревнование, { foreignKey: 'id_Соревнования' });

Турнирная_Сетка.hasMany(Матч, { foreignKey: 'id_Сетки', as: 'Матчи' });
Матч.belongsTo(Турнирная_Сетка, { foreignKey: 'id_Сетки' });

Матч.belongsTo(Матч, { foreignKey: 'id_Следующего_Матча', as: 'СледующийМатч' });

Матч.belongsTo(Команда, { foreignKey: 'id_Команды_1', as: 'Команда1' });
Матч.belongsTo(Команда, { foreignKey: 'id_Команды_2', as: 'Команда2' });
Матч.belongsTo(Участник, { foreignKey: 'id_Участника_1', as: 'Участник1' });
Матч.belongsTo(Участник, { foreignKey: 'id_Участника_2', as: 'Участник2' });

Судья.hasMany(Матч, { foreignKey: 'id_Судьи' });
Матч.belongsTo(Судья, { foreignKey: 'id_Судьи' });

// --- Результаты привязаны к соревнованию и категории ---
Соревнование.hasMany(Таблица_Команд, { foreignKey: 'id_Соревнования' });
Таблица_Команд.belongsTo(Соревнование, { foreignKey: 'id_Соревнования' });

Соревнование.hasMany(Таблица_Участников, { foreignKey: 'id_Соревнования' });
Таблица_Участников.belongsTo(Соревнование, { foreignKey: 'id_Соревнования' });

Категория.hasMany(Таблица_Участников, { foreignKey: 'id_Категории' });
Таблица_Участников.belongsTo(Категория, { foreignKey: 'id_Категории' });

// --- Судья, зафиксировавший победителя ---
Победители_среди_участников.belongsTo(Судья, { foreignKey: 'id_Судьи' });
Победители_среди_команд.belongsTo(Судья, { foreignKey: 'id_Судьи' });

// --- Приглашения в команду ---
Команда.hasMany(Приглашение, { foreignKey: 'id_Команды' });
Приглашение.belongsTo(Команда, { foreignKey: 'id_Команды' });
Участник.hasMany(Приглашение, { foreignKey: 'id_Участника' });
Приглашение.belongsTo(Участник, { foreignKey: 'id_Участника' });

// --- Экспорт ---
module.exports = {
    sequelize,
    Пользователь,
    Токен_пользователя,
    Шаблон_Таблиц,
    Вид_спорта,
    Тип_соревнования,
    Участник,
    Судья,
    Тренер,
    Команда,
    Соревнование,
    Категория,
    Турнирная_Сетка,
    Матч,
    Таблица_Участников,
    Таблица_Команд,
    Участник_в_соревновании,
    Состоит_в_команде,
    Приглашение,
    Команда_в_соревновании,
    Победители_среди_участников,
    Победители_среди_команд
};
