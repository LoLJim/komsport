const { Sequelize, DataTypes } = require('sequelize');

// Подключение к БД (берем данные из переменных окружения Docker)
const sequelize = new Sequelize(
    process.env.DB_NAME, 
    process.env.DB_USER, 
    process.env.DB_PASSWORD, 
    {
        host: process.env.DB_HOST,
        dialect: 'postgres',
        logging: false, // Отключаем логи SQL для чистоты консоли
        define: {
            timestamps: false, // У нас нет полей createdAt/updatedAt
            underscored: true,
            freezeTableName: true // Запрещаем Sequelize менять названия таблиц (например, Пользователь -> Пользовательs)
        }
    }
);

// --- МОДЕЛИ (Соответствуют нашему init.sql) ---

const Пользователь = sequelize.define('Пользователь', {
    id_Пользователя: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    Логин: { type: DataTypes.STRING, unique: true, allowNull: false },
    Пароль: { type: DataTypes.STRING, allowNull: false },
    Фамилия: { type: DataTypes.STRING, allowNull: false },
    Имя: { type: DataTypes.STRING, allowNull: false },
    Отчество: DataTypes.STRING,
    Email: { type: DataTypes.STRING, allowNull: false },
    Email_Подтвержден: { type: DataTypes.BOOLEAN, defaultValue: false },
    Роль: { type: DataTypes.STRING, validate: { isIn: [['Администратор', 'Судья', 'Тренер', 'Участник']] } },
    Статус_пользователя: { type: DataTypes.STRING, defaultValue: 'Активен' },
    Дата_регистрации: { type: DataTypes.DATEONLY, defaultValue: DataTypes.NOW }
}, { tableName: 'Пользователь' });

const Участник = sequelize.define('Участник', {
    id_Участника: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    id_Пользователя: { type: DataTypes.INTEGER, unique: true },
    id_Вида_Спорта: DataTypes.INTEGER,
    Спортивный_разряд: DataTypes.STRING,
    Дата_регистрации: DataTypes.DATEONLY,
    Рост: DataTypes.INTEGER,
    Вес: DataTypes.INTEGER,
    Возраст: DataTypes.INTEGER,
    Весовая_категория: DataTypes.STRING,
    id_Тренера: DataTypes.INTEGER
}, { tableName: 'Участник' });

const Команда = sequelize.define('Команда', {
    id_Команды: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    Название: { type: DataTypes.STRING, allowNull: false },
    id_Вида_Спорта: DataTypes.INTEGER,
    id_Тренера: DataTypes.INTEGER
}, { tableName: 'Команда' });

const Соревнование = sequelize.define('Соревнование', {
    id_Соревнования: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    Название: { type: DataTypes.STRING, allowNull: false },
    Инициатор: DataTypes.STRING,
    Описание: DataTypes.TEXT,
    Место_проведения: DataTypes.STRING,
    Адрес: DataTypes.STRING,
    id_Типа_Соревнования: DataTypes.INTEGER,
    id_Вида_Спорта: DataTypes.INTEGER,
    Максимальное_количество_участников: DataTypes.INTEGER,
    Дата_проведения: DataTypes.DATEONLY,
    id_Судьи: DataTypes.INTEGER
}, { tableName: 'Соревнование' });

const Турнирная_Сетка = sequelize.define('Турнирная_Сетка', {
    id_Сетки: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    id_Соревнования: DataTypes.INTEGER,
    Уровень_вложенности: DataTypes.INTEGER,
    id_Родительской_Сетки: DataTypes.INTEGER,
    Название_этапа: DataTypes.STRING
}, { tableName: 'Турнирная_Сетка' });

const Таблица_Участников = sequelize.define('Таблица_Участников', {
    id_ТаблицаУчастника: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    id_Участника: DataTypes.INTEGER,
    Очки_участника: DataTypes.INTEGER,
    Номер_места_участника: DataTypes.INTEGER
}, { tableName: 'Таблица_Участников' });

const Таблица_Команд = sequelize.define('Таблица_Команд', {
    id_ТаблицаКоманды: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    id_Команды: DataTypes.INTEGER,
    Очки_команды: DataTypes.INTEGER,
    Номер_места_команды: DataTypes.INTEGER
}, { tableName: 'Таблица_Команд' });

// Связи для JOIN-запросов
Пользователь.hasOne(Участник, { foreignKey: 'id_Пользователя' });
Участник.belongsTo(Пользователь, { foreignKey: 'id_Пользователя' });

Соревнование.hasMany(Турнирная_Сетка, { foreignKey: 'id_Соревнования' });
Турнирная_Сетка.belongsTo(Соревнование, { foreignKey: 'id_Соревнования' });

module.exports = {
    sequelize,
    Пользователь,
    Участник,
    Команда,
    Соревнование,
    Турнирная_Сетка,
    Таблица_Участников,
    Таблица_Команд
};
