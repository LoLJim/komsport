const express = require('express');
const { UPLOAD_ROOT } = require('./upload');
const cors = require('cors');
const session = require('express-session');
const pgSession = require('connect-pg-simple')(session);
const morgan = require('morgan');
const { sequelize } = require('./models');
const apiRoutes = require('./routes');
const swaggerUi = require('swagger-ui-express');
let swaggerDocument;
try {
    swaggerDocument = require('./swagger_output.json');
} catch (e) {
    console.warn('⚠️ swagger_output.json не найден. Swagger UI будет пустым. Запустите `node swagger_gen.js` для генерации.');
    swaggerDocument = {
        openapi: '3.0.0',
        info: { title: 'API системы "Компорт" (dev)', version: '1.0.0' },
        paths: {}
    };
}

const app = express();
const PORT = process.env.PORT || 3000;

// CORS (разрешаем отправку куки)
app.use(cors({
    origin: true, // Разрешаем все источники (для разработки)
    credentials: true // ВАЖНО: разрешаем браузеру передавать Cookie
}));

app.use(express.json());
app.use(morgan('dev'));

// Настройка сессий (хранение в PostgreSQL)
app.use(session({
    store: new pgSession({
        conObject: {
            connectionString: `postgres://${process.env.DB_USER}:${process.env.DB_PASSWORD}@${process.env.DB_HOST}:5432/${process.env.DB_NAME}`,
        },
        createTableIfMissing: true // Автоматически создаст таблицу 'session' в БД
    }),
    secret: 'super-secret-key-12345', // В реальном проекте брать из .env
    resave: false,
    saveUninitialized: false,
    cookie: { 
        maxAge: 30 * 24 * 60 * 60 * 1000, // 30 дней
        httpOnly: true
    }
}));


// Загруженные изображения. nosniff — браузер не будет пытаться выполнить файл как скрипт
app.use('/api/uploads', express.static(UPLOAD_ROOT, {
    maxAge: '7d',
    setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff')
}));
// Маршруты
app.use('/api', apiRoutes);
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));

app.get('/', (req, res) => {
    res.send('API системы "Комспорт" работает!');
});

async function connectWithRetry(attempts = 15, delayMs = 2000) {
    for (let i = 1; i <= attempts; i++) {
        try {
            await sequelize.authenticate();
            console.log('✅ Подключение к PostgreSQL успешно.');
            return;
        } catch (error) {
            console.warn(`⏳ БД недоступна (попытка ${i}/${attempts}): ${error.message}`);
            if (i === attempts) {
                console.error('❌ Не удалось подключиться к БД:', error);
                process.exit(1); // ненулевой код → nodemon перезапустит
            }
            await new Promise(r => setTimeout(r, delayMs));
        }
    }
}

async function startServer() {
    await connectWithRetry();
    app.listen(PORT, () => {
        console.log(`🚀 Сервер запущен на порту ${PORT}`);
    });
}

startServer();
