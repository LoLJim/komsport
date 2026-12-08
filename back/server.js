const express = require('express');
const cors = require('cors');
const { sequelize } = require('./models');
const apiRoutes = require('./routes');
const swaggerUi = require('swagger-ui-express');

const swaggerDocument = require('./swagger_output.json');


const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json()); // Позволяет принимать JSON в теле запроса

// Подключение маршрутов
app.use('/api', apiRoutes);

app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));


// Проверка работы сервера
app.get('/', (req, res) => {
    res.send('API системы "Комспорт" работает!');
});

// Запуск сервера
async function startServer() {
    try {
        // Проверка подключения к БД
        await sequelize.authenticate();
        console.log('✅ Подключение к PostgreSQL успешно.');
        
        app.listen(PORT, () => {
            console.log(`🚀 Сервер запущен на порту ${PORT}`);
        });
    } catch (error) {
        console.error('❌ Ошибка подключения к БД:', error);
    }
}

startServer();
