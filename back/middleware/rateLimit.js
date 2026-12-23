const rateLimit = require('express-rate-limit');

// Ответ в формате, который уже понимает фронтенд (поле error)
const limiter = (windowMinutes, max, message, extra = {}) => rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit: max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: message },
    ...extra
});

module.exports = {
    // Вход: 10 неудачных попыток за 15 минут с одного адреса. Успешные входы не считаются
    loginLimiter: limiter(15, 10, 'Слишком много попыток входа. Повторите через 15 минут.', { skipSuccessfulRequests: true }),
    // Регистрация: 5 в час
    registerLimiter: limiter(60, 5, 'Слишком много регистраций с вашего адреса. Повторите позже.'),
    // Письма (сброс пароля, повторное подтверждение): 5 в час
    emailLimiter: limiter(60, 5, 'Слишком много запросов писем. Повторите через час.'),
    // Все остальные запросы к API: 300 в минуту
    apiLimiter: limiter(1, 300, 'Слишком много запросов. Подождите минуту.')
};
