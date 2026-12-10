const { Sequelize, DataTypes } = require('sequelize');

const sequelize = new Sequelize(
    process.env.DB_NAME, 
    process.env.DB_USER, 
    process.env.DB_PASSWORD, 
    {
        host: process.env.DB_HOST,
        dialect: 'postgres',
        logging: false,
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
    Email: { type: DataTypes.STRING, allowNull: false, field: 'email' }, // В базе email строчными
    Email_Подтвержден: { type: DataTypes.BOOLEAN, defaultValue: false, field: 'email_Подтвержден' },
    Роль: { type: DataTypes.STRING, validate: { isIn: [['Администратор', 'Судья', 'Тренер', 'Участник']] }, field: 'Роль' },
    Статус_пользователя: { type: DataTypes.STRING, defaultValue: 'Активен', field: 'Статус_пользователя' },
    Дата_регистрации: { type: DataTypes.DATEONLY, defaultValue: DataTypes.NOW, field: 'Дата_регистрации' }
}, { tableName: 'Пользователь' });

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
    Весовая_категория: { type: DataTypes.STRING, field: 'Весовая_категория' },
    id_Тренера: { type: DataTypes.INTEGER, field: 'id_Тренера' }
}, { tableName: 'Участник' });

const Команда = sequelize.define('Команда', {
    id_Команды: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, field: 'id_Команды' },
    Название: { type: DataTypes.STRING, allowNull: false, field: 'Название' },
    id_Вида_Спорта: { type: DataTypes.INTEGER, field: 'id_Вида_Спорта' },
    id_Тренера: { type: DataTypes.INTEGER, field: 'id_Тренера' }
}, { tableName: 'Команда' });

const Соревнование = sequelize.define('Соревнование', {
    id_Соревнования: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, field: 'id_Соревнования' },
    Название: { type: DataTypes.STRING, allowNull: false, field: 'Название' },
    Инициатор: { type: DataTypes.STRING, field: 'Инициатор' },
    Описание: { type: DataTypes.TEXT, field: 'Описание' },
    Место_проведения: { type: DataTypes.STRING, field: 'Место_проведения' },
    Адрес: { type: DataTypes.STRING, field: 'Адрес' },
    id_Типа_Соревнования: { type: DataTypes.INTEGER, field: 'id_Типа_Соревнования' },
    id_Вида_Спорта: { type: DataTypes.INTEGER, field: 'id_Вида_Спорта' },
    Максимальное_количество_участников: { type: DataTypes.INTEGER, field: 'Максимальное_количество_участников' },
    Дата_проведения: { type: DataTypes.DATEONLY, field: 'Дата_проведения' },
    id_Судьи: { type: DataTypes.INTEGER, field: 'id_Судьи' }
}, { tableName: 'Соревнование' });

const Турнирная_Сетка = sequelize.define('Турнирная_Сетка', {
    id_Сетки: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, field: 'id_Сетки' },
    id_Соревнования: { type: DataTypes.INTEGER, field: 'id_Соревнования' },
    Уровень_вложенности: { type: DataTypes.INTEGER, field: 'Уровень_вложенности' },
    id_Родительской_Сетки: { type: DataTypes.INTEGER, field: 'id_Родительской_Сетки' },
    Название_этапа: { type: DataTypes.STRING, field: 'Название_этапа' }
}, { tableName: 'Турнирная_Сетка' });

const Таблица_Участников = sequelize.define('Таблица_Участников', {
    id_ТаблицаУчастника: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, field: 'id_ТаблицаУчастника' },
    id_Участника: { type: DataTypes.INTEGER, field: 'id_Участника' },
    Очки_участника: { type: DataTypes.INTEGER, field: 'Очки_участника' },
    Номер_места_участника: { type: DataTypes.INTEGER, field: 'Номер_места_участника' }
}, { tableName: 'Таблица_Участников' });

const Таблица_Команд = sequelize.define('Таблица_Команд', {
    id_ТаблицаКоманды: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, field: 'id_ТаблицаКоманды' },
    id_Команды: { type: DataTypes.INTEGER, field: 'id_Команды' },
    Очки_команды: { type: DataTypes.INTEGER, field: 'Очки_команды' },
    Номер_места_команды: { type: DataTypes.INTEGER, field: 'Номер_места_команды' }
}, { tableName: 'Таблица_Команд' });

// Связи
Пользователь.hasOne(Участник, { foreignKey: 'id_Пользователя' });
Участник.belongsTo(Пользователь, { foreignKey: 'id_Пользователя' });

Соревнование.hasMany(Турнирная_Сетка, { foreignKey: 'id_Соревнования' });
Турнирная_Сетка.belongsTo(Соревнование, { foreignKey: 'id_Соревнования' });

Пользователь.hasOne(Судья, { foreignKey: 'id_Пользователя' });
Судья.belongsTo(Пользователь, { foreignKey: 'id_Пользователя' });


const Судья = sequelize.define('Судья', {
    id_Судьи: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, field: 'id_Судьи' },
    id_Пользователя: { type: DataTypes.INTEGER, unique: true, field: 'id_Пользователя' },
    Возраст: { type: DataTypes.INTEGER, field: 'Возраст' },
    Организация: { type: DataTypes.STRING, field: 'Организация' },
    id_Вида_Спорта: { type: DataTypes.INTEGER, field: 'id_Вида_Спорта' }
}, { tableName: 'Судья' });

// Связующая таблица для записи на турниры
const Участник_в_соревновании = sequelize.define('Участник_в_соревновании', {
    id_Участника: { 
        type: DataTypes.INTEGER, 
        primaryKey: true,
        field: 'id_Участника' 
    },
    id_Соревнования: { 
        type: DataTypes.INTEGER, 
        primaryKey: true,
        field: 'id_Соревнования' 
    }
}, { 
    tableName: 'Участник_в_соревновании',
    timestamps: false 
});

module.exports = {
    sequelize,
    Пользователь,
    Участник,
    Команда,
    Соревнование,
    Турнирная_Сетка,
    Таблица_Участников,
    Таблица_Команд,
    Судья,
    Участник_в_соревновании
};