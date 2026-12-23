const { Пользователь } = require('../models');

// Проверка, что пользователь вошёл в систему и не заблокирован.
// Кладет актуальные данные пользователя в req.user
const requireAuth = async (req, res, next) => {
    try {
        if (!req.session.userId) {
            return res.status(401).json({ error: 'Не авторизован' });
        }

        const user = await Пользователь.findByPk(req.session.userId, {
            attributes: { exclude: ['Пароль'] }
        });

        // Пользователь удален или заблокирован — сессия больше недействительна
        if (!user || user.Статус_пользователя === 'Заблокирован') {
            req.session.destroy(() => {});
            return res.status(401).json({ error: 'Сессия недействительна' });
        }

        req.user = user;
        next();
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

// Проверка роли (можно передать несколько)
const requireRole = (...roles) => [
    requireAuth,
    (req, res, next) => {
        if (!roles.includes(req.user.Роль)) {
            return res.status(403).json({ error: 'Недостаточно прав' });
        }
        next();
    }
];

// Доступ только к своим данным (параметр :userId) или для администратора
const requireSelfOrAdmin = [
    requireAuth,
    (req, res, next) => {
        const isSelf = String(req.user.id_Пользователя) === String(req.params.userId);
        if (!isSelf && req.user.Роль !== 'Администратор') {
            return res.status(403).json({ error: 'Нет доступа к чужим данным' });
        }
        next();
    }
];

module.exports = { requireAuth, requireRole, requireSelfOrAdmin };
