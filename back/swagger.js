const swaggerJsdoc = require('swagger-jsdoc');

const options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'API системы "Комспорт"',
      version: '1.0.0',
      description: 'Документация к REST API для управления спортивными соревнованиями',
    },
    servers: [
      {
        url: 'http://localhost:3000/api',
        description: 'Локальный сервер разработки',
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
    },
  },
  // Путь к файлам, где мы будем писать комментарии-аннотации
  apis: ['./routes.js'], 
};

module.exports = swaggerJsdoc(options);
