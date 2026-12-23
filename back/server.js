const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const session = require('express-session');
const pgSession = require('connect-pg-simple')(session);
const morgan = require('morgan');
const { sequelize } = require('./models');
const apiRoutes = require('./routes');
const { UPLOAD_ROOT } = require('./upload');
const { loginLimiter, registerLimiter, emailLimiter, apiLimiter } = require('./middleware/rateLimit');

const app = express();
const PORT = process.env.PORT || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

// Защищенная кука (только по HTTPS) включается переменной окружения
const COOKIE_SECURE = process.env.COOKIE_SECURE === 'true';

if (!process.env.SESSION_SECRET) {
    if (IS_PRODUCTION) {
        console.error('❌ SESSION_SECRET не задан. Запуск в продакшене невозможен.');
        process.exit(1);
    }
    console.warn('⚠️ SESSION_SECRET не задан — используется небезопасный ключ для разработки.');
}

// За прокси (Caddy) Express должен доверять X-Forwarded-*:
// иначе не установится защищенная кука, а ограничение запросов увидит один IP на всех
const TRUST_PROXY = Number(process.env.TRUST_PROXY || (COOKIE_SECURE ? 1 : 0));
if (TRUST_PROXY) app.set('trust proxy', TRUST_PROXY);

// Заголовки безопасности. Backend отдает только JSON и картинки
app.use(helmet());

// CORS: в продакшене сайт и API на одном домене — сторонние источники запрещены.
// ALLOWED_ORIGINS — список через запятую, если API нужно открыть другому сайту
const allowedOrigins = (process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
app.use(cors({
    origin: allowedOrigins.length ? allowedOrigins : !IS_PRODUCTION, // в разработке — любой
    credentials: true // ВАЖНО: разрешаем браузеру передавать Cookie
}));

app.use(express.json({ limit: '100kb' }));
app.use(morgan(IS_PRODUCTION ? 'combined' : 'dev'));

// Проверка работоспособности (для Docker healthcheck и мониторинга)
app.get('/api/health', async (req, res) => {
    try {
        await sequelize.authenticate();
        res.json({ status: 'ok' });
    } catch {
        res.status(503).json({ status: 'db_unavailable' });
    }
});

// Загруженные изображения. nosniff — браузер не будет пытаться выполнить файл как скрипт
app.use('/api/uploads', express.static(UPLOAD_ROOT, {
    maxAge: '7d',
    setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    }
}));

// Ограничение частоты запросов
app.use('/api/login', loginLimiter);
app.use('/api/register', registerLimiter);
app.use(['/api/forgot-password', '/api/resend-verification'], emailLimiter);
app.use('/api', apiLimiter);

// Настройка сессий (хранение в PostgreSQL)
app.use(session({
    store: new pgSession({
        conObject: {
            connectionString: `postgres://${process.env.DB_USER}:${process.env.DB_PASSWORD}@${process.env.DB_HOST}:5432/${process.env.DB_NAME}`,
        },
        tableName: 'session', // На это имя опирается destroyUserSessions в routes.js
        createTableIfMissing: true // Автоматически создаст таблицу 'session' в БД
    }),
    name: 'connect.sid', // Это имя очищается в /logout
    secret: process.env.SESSION_SECRET || 'dev-secret-change-me', // Берем из переменных окружения
    resave: false,
    saveUninitialized: false,
    cookie: { 
        maxAge: 30 * 24 * 60 * 60 * 1000, // 30 дней
        httpOnly: true, // Кука недоступна из JavaScript на странице
        sameSite: 'lax', // Не отправляется при запросах с чужих сайтов (защита от CSRF)
        secure: COOKIE_SECURE // true только при работе по HTTPS
    }
}));

// Маршруты
app.use('/api', apiRoutes);

// Swagger — только в разработке: в продакшене описание API не публикуется
if (!IS_PRODUCTION) {
    const swaggerUi = require('swagger-ui-express');
    let swaggerDocument;
    try {
        swaggerDocument = require('./swagger_output.json');
    } catch (e) {
        console.warn('⚠️ swagger_output.json не найден. Запустите `node swagger_gen.js` для генерации.');
        swaggerDocument = { openapi: '3.0.0', info: { title: 'API системы "Комспорт" (dev)', version: '1.0.0' }, paths: {} };
    }
    app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));
}

app.get('/', (req, res) => {
    res.send('API системы "Комспорт" работает!');
});

// Неизвестный адрес API
app.use('/api', (req, res) => res.status(404).json({ error: 'Адрес не найден' }));

// Общий обработчик ошибок (неверный JSON, слишком большой запрос и непойманные ошибки)
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Некорректный JSON в запросе' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Слишком большой запрос' });
    console.error(err);
    res.status(500).json({ error: IS_PRODUCTION ? 'Внутренняя ошибка сервера' : err.message });
});

// PostgreSQL в Docker может стартовать позже бэкенда — пробуем подключиться несколько раз
async function connectWithRetry(retries = 10, delayMs = 3000) {
    for (let attempt = 1; attempt <= retries; attempt++) {
        try {
            await sequelize.authenticate();
            return;
        } catch (error) {
            console.warn(`⏳ БД недоступна (попытка ${attempt}/${retries}): ${error.message}`);
            if (attempt === retries) throw error;
            await new Promise(resolve => setTimeout(resolve, delayMs));
        }
    }
}

async function startServer() {
    try {
        await connectWithRetry();
        console.log('✅ Подключение к PostgreSQL успешно.');
        
        app.listen(PORT, () => {
            console.log(`🚀 Сервер запущен на порту ${PORT} (${IS_PRODUCTION ? 'production' : 'development'})`);
        });
    } catch (error) {
        console.error('❌ Ошибка подключения к БД:', error);
        // Завершаем процесс, чтобы Docker (restart: always) перезапустил контейнер
        process.exit(1);
    }
}

startServer();
