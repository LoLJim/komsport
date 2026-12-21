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
    Email: { type: DataTypes.STRING, allowNull: false, field: 'email' },
    Email_Подтвержден: { type: DataTypes.BOOLEAN, defaultValue: false, field: 'email_Подтвержден' },
    Роль: { type: DataTypes.STRING, validate: { isIn: [['Администратор', 'Судья', 'Тренер', 'Участник']] }, field: 'Роль' },
    Статус_пользователя: { type: DataTypes.STRING, defaultValue: 'Активен', field: 'Статус_пользователя' },
    Дата_регистрации: { type: DataTypes.DATEONLY, defaultValue: DataTypes.NOW, field: 'Дата_регистрации' }
}, { tableName: 'Пользователь' });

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
    Весовая_категория: { type: DataTypes.STRING, field: 'Весовая_категория' },
    id_Тренера: { type: DataTypes.INTEGER, field: 'id_Тренера' }
}, { tableName: 'Участник' });

const Судья = sequelize.define('Судья', {
    id_Судьи: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, field: 'id_Судьи' },
    id_Пользователя: { type: DataTypes.INTEGER, unique: true, field: 'id_Пользователя' },
    Возраст: { type: DataTypes.INTEGER, field: 'Возраст' },
    Организация: { type: DataTypes.STRING, field: 'Организация' },
    id_Вида_Спорта: { type: DataTypes.INTEGER, field: 'id_Вида_Спорта' }
}, { tableName: 'Судья' });

const Тренер = sequelize.define('Тренер', {
    id_Тренера: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, field: 'id_Тренера' },
    id_Пользователя: { type: DataTypes.INTEGER, unique: true, field: 'id_Пользователя' },
    Дата_регистрации: { type: DataTypes.DATEONLY, field: 'Дата_регистрации' },
    Дата_посл_изменения_профиля: { type: DataTypes.DATEONLY, field: 'Дата_посл_изменения_профиля' },
    id_Вида_Спорта: { type: DataTypes.INTEGER, field: 'id_Вида_Спорта' },
    Спортивная_организация: { type: DataTypes.STRING, field: 'Спортивная_организация' }
}, { tableName: 'Тренер' });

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
    id_Судьи: { type: DataTypes.INTEGER, field: 'id_Судьи' },
    Счет_Хозяева: { type: DataTypes.INTEGER, defaultValue: 0, field: 'Счет_Хозяева' },
    Счет_Гости: { type: DataTypes.INTEGER, defaultValue: 0, field: 'Счет_Гости' },
    Таймер: { type: DataTypes.STRING, defaultValue: '00:00', field: 'Таймер' },
    Нарушения_Хозяева: { type: DataTypes.INTEGER, defaultValue: 0, field: 'Нарушения_Хозяева' },
    Нарушения_Гости: { type: DataTypes.INTEGER, defaultValue: 0, field: 'Нарушения_Гости' },
    Комментарий_Судьи: { type: DataTypes.TEXT, field: 'Комментарий_Судьи' },
    Статус_Матча: { type: DataTypes.STRING, defaultValue: 'Ожидает', field: 'Статус_Матча' }
}, { tableName: 'Соревнование' });

const Турнирная_Сетка = sequelize.define('Турнирная_Сетка', {
    id_Сетки: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, field: 'id_Сетки' },
    id_Соревнования: { type: DataTypes.INTEGER, field: 'id_Соревнования' },
    Уровень_вложенности: { type: DataTypes.INTEGER, field: 'Уровень_вложенности' },
    id_Родительской_Сетки: { type: DataTypes.INTEGER, field: 'id_Родительской_Сетки' },
    Название_этапа: { type: DataTypes.STRING, field: 'Название_этапа' }
}, { tableName: 'Турнирная_Сетка' });

const Матч_Сетки = sequelize.define('Матч_Сетки', {
    id_Матча: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true, field: 'id_Матча' },
    id_Сетки: { type: DataTypes.INTEGER, field: 'id_Сетки' },
    id_Участника_1: { type: DataTypes.INTEGER, field: 'id_Участника_1' },
    id_Участника_2: { type: DataTypes.INTEGER, field: 'id_Участника_2' },
    Счет_Участника_1: { type: DataTypes.INTEGER, defaultValue: 0, field: 'Счет_Участника_1' },
    Счет_Участника_2: { type: DataTypes.INTEGER, defaultValue: 0, field: 'Счет_Участника_2' },
    Статус_Матча: { type: DataTypes.STRING, defaultValue: 'Ожидает', field: 'Статус_Матча' },
    id_Победителя: { type: DataTypes.INTEGER, field: 'id_Победителя' }
}, { tableName: 'Матч_Сетки' });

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

const Участник_в_соревновании = sequelize.define('Участник_в_соревновании', {
    id_Участника: { type: DataTypes.INTEGER, primaryKey: true, field: 'id_Участника' },
    id_Соревнования: { type: DataTypes.INTEGER, primaryKey: true, field: 'id_Соревнования' }
}, { tableName: 'Участник_в_соревновании', timestamps: false });

const Состоит_в_команде = sequelize.define('Состоит_в_команде', {
    id_Команды: { type: DataTypes.INTEGER, primaryKey: true, field: 'id_Команды' },
    id_Участника: { type: DataTypes.INTEGER, primaryKey: true, field: 'id_Участника' },
    Роль_в_команде: { type: DataTypes.STRING, field: 'Роль_в_команде' },
    Дата_прихода: { type: DataTypes.DATEONLY, field: 'Дата_прихода' },
    Дата_ухода: { type: DataTypes.DATEONLY, field: 'Дата_ухода' },
    Причина_ухода: { type: DataTypes.TEXT, field: 'Причина_ухода' }
}, { tableName: 'Состоит_в_команде', timestamps: false });

const Команда_в_соревновании = sequelize.define('Команда_в_соревновании', {
    id_Команды: { type: DataTypes.INTEGER, primaryKey: true, field: 'id_Команды' },
    id_Соревнования: { type: DataTypes.INTEGER, primaryKey: true, field: 'id_Соревнования' }
}, { tableName: 'Команда_в_соревновании', timestamps: false });

const Победители_среди_участников = sequelize.define('Победители_среди_участников', {
    id_ТаблицаУчастника: { type: DataTypes.INTEGER, field: 'id_ТаблицаУчастника' },
    id_Соревнования: { type: DataTypes.INTEGER, field: 'id_Соревнования' },
    Этап_соревнования: { type: DataTypes.STRING, field: 'Этап_соревнования' },
    id_Судьи: { type: DataTypes.INTEGER, field: 'id_Судьи' }
}, { tableName: 'Победители_среди_участников', timestamps: false });

const Победители_среди_команд = sequelize.define('Победители_среди_команд', {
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
    otherKey: 'id_Команды'
});
Команда.belongsToMany(Участник, { 
    through: Состоит_в_команде, 
    foreignKey: 'id_Команды',
    otherKey: 'id_Участника'
});

// --- Соревнование <-> Команда (many-to-many через Команда_в_соревновании) ---
Соревнование.belongsToMany(Команда, { 
    through: Команда_в_соревновании, 
    foreignKey: 'id_Соревнования',
    otherKey: 'id_Команды'
});
Команда.belongsToMany(Соревнование, { 
    through: Команда_в_соревновании, 
    foreignKey: 'id_Команды',
    otherKey: 'id_Соревнования'
});

// --- Соревнование <-> Участник (many-to-many через Участник_в_соревновании) ---
// ЭТО ТО, ЧЕГО НЕ ХВАТАЛО ДЛЯ include: [Участник] в /events
Соревнование.belongsToMany(Участник, { 
    through: Участник_в_соревновании, 
    foreignKey: 'id_Соревнования',
    otherKey: 'id_Участника'
});
Участник.belongsToMany(Соревнование, { 
    through: Участник_в_соревновании, 
    foreignKey: 'id_Участника',
    otherKey: 'id_Соревнования'
});

// --- Турнирная сетка ---
Соревнование.hasMany(Турнирная_Сетка, { foreignKey: 'id_Соревнования' });
Турнирная_Сетка.belongsTo(Соревнование, { foreignKey: 'id_Соревнования' });

// --- Матчи сетки: этап <-> матчи, матчи <-> участники (с явными алиасами) ---
Турнирная_Сетка.hasMany(Матч_Сетки, { foreignKey: 'id_Сетки', as: 'Матчи' });
Матч_Сетки.belongsTo(Турнирная_Сетка, { foreignKey: 'id_Сетки', as: 'Этап' });

Матч_Сетки.belongsTo(Участник, { foreignKey: 'id_Участника_1', as: 'УчастникПервый' });
Матч_Сетки.belongsTo(Участник, { foreignKey: 'id_Участника_2', as: 'УчастникВторой' });
Матч_Сетки.belongsTo(Участник, { foreignKey: 'id_Победителя', as: 'Победитель' });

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

// --- Экспорт ---
module.exports = {
    sequelize,
    Пользователь,
    Вид_спорта,
    Участник,
    Судья,
    Тренер,
    Команда,
    Соревнование,
    Турнирная_Сетка,
    Матч_Сетки,
    Таблица_Участников,
    Таблица_Команд,
    Участник_в_соревновании,
    Состоит_в_команде,
    Команда_в_соревновании,
    Победители_среди_участников,
    Победители_среди_команд
};