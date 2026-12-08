const swaggerAutogen = require('swagger-autogen')();

const doc = {
  info: {
    title: 'API системы "Комспорт"',
    description: 'Автоматически сгенерированная документация',
  },
  host: 'localhost:3000',
  schemes: ['http'],
};

const outputFile = './swagger_output.json'; // Куда сохранить
const endpointsFiles = ['./routes.js']; // Какие файлы анализировать

// Запускаем генерацию
swaggerAutogen(outputFile, endpointsFiles, doc).then(() => {
    console.log('✅ Файл swagger_output.json сгенерирован!');
    require('./server.js'); // После генерации запускаем сервер
});
