# CODE REVIEW — проект «Комспорт» (komsport)

**Дата:** 21.12.2026
**Стек:** React 19 + Vite + Tailwind CSS 4 | Node.js + Express 4 + Sequelize 6 | PostgreSQL 15 | Docker Compose | Nginx
**Корень проекта:** `c:\Users\user\Desktop\komsport\komsport\`

**Проверено:** все файлы `back/` (server.js, models.js, routes.js, init.sql, Dockerfile, package.json), все файлы `front/src/` (страницы, компоненты, api), docker-compose.yml / docker-compose.dev.yml, nginx.conf, Dockerfile фронтенда и бэкенда.

**Методика:** статический анализ + эмпирическая проверка поведения Sequelize 6.37.7 и inflection 1.13.4 (запуск кода пакетов в Node.js). Приложение не запускалось (зависимости не установлены локально), поэтому runtime-проверки ограничены поведением библиотек.

**Легенда важности:**
- 🔴 **P0** — критические уязвимости и потеря данных (исправлять немедленно)
- 🟠 **P1** — баги: код работает неверно
- 🟡 **P2** — архитектура, БД, инфраструктура
- 🟢 **P3** — качество кода, рефакторинг

---

## 1. 🔴 P0 — Безопасность

### 1.1. Пароли хранятся и сравниваются в открытом виде

**Где:** `back/routes.js:47` (`where: { Email: email, Пароль: password }`), `back/routes.js:71` (запись пароля как есть), `back/init_db/init.sql:202–231` (сиды с паролями `admin_pass`, `user_pass`…).

**Риск:** любая утечка дампа БД или перехват запросов компрометирует все аккаунты.

**Исправление:** хеширование bcrypt:

```bash
cd back && npm i bcryptjs
```

```js
// back/routes.js — регистрация
const bcrypt = require('bcryptjs');
const hash = await bcrypt.hash(password, 10);
const newUser = await Пользователь.create({ ..., Пароль: hash });

// back/routes.js — вход
const user = await Пользователь.findOne({ where: { Email: email } });
if (!user) return res.status(401).json({ error: 'Неверный email или пароль' });
const ok = await bcrypt.compare(password, user.Пароль);
if (!ok) return res.status(401).json({ error: 'Неверный email или пароль' });
```

Сиды в `init.sql` после этого нужно перевести на bcrypt-хеши (сгенерировать скриптом).

### 1.2. Пароли утекают в ответы API

**Где:**
- `back/routes.js:55` — `/login` возвращает объект `user` целиком, **вместе с полем `Пароль`**;
- `back/routes.js:89` — `/register` — так же;
- `back/routes.js:129–146` — `GET /profile/:userId` — запрос без `attributes: { exclude: ['Пароль'] }`;
- `back/routes.js:748` — `PUT /admin/users/:id/status` возвращает `user` с паролем.

**Исправление:** единый хелпер безопасного DTO вместо «сырых» моделей Sequelize:

```js
// back/utils/sanitize.js
const { Пароль, ...safe } = user.get({ plain: true });
return safe;
```

```js
// пример в /login
res.json({ message: 'Успешный вход', user: sanitizeUser(user) });
```

Либо `defaultScope` на модели:

```js
const Пользователь = sequelize.define('Пользователь', { ... }, {
  tableName: 'Пользователь',
  defaultScope: { attributes: { exclude: ['Пароль'] } },
});
// а для логина явно выбирать пароль:
const user = await Пользователь.findOne({
  where: { Email: email },
  attributes: { include: ['Пароль'] },
});
```

### 1.3. Нет контроля доступа на admin/judge-эндпоинтах

**Где:** весь `back/routes.js`: `POST/PUT/DELETE /admin/tournaments*` (строки 297, 414, 437), `GET /admin/users` (453), `GET /admin/judges` (466), `PUT /admin/users/:id/status` (739), `DELETE /admin/users/:id` (755), `PUT /judge/matches/:id/protocol` (715), `GET /judge/:judgeId/matches` (687).

**Риск:** **любой неавторизованный человек** из сети может удалить всех пользователей и турниры, изменить статусы и протоколы матчей. Сессия даже не проверяется.

**Исправление:** middleware аутентификации и ролей:

```js
// back/middlewares/auth.js
const requireAuth = (req, res, next) => {
  if (!req.session.userId) return res.status(401).json({ error: 'Не авторизован' });
  next();
};

const requireRole = (...roles) => (req, res, next) => {
  if (!req.session.userId) return res.status(401).json({ error: 'Не авторизован' });
  if (!roles.includes(req.session.role)) {
    return res.status(403).json({ error: 'Доступ запрещен' });
  }
  next();
};

module.exports = { requireAuth, requireRole };
```

Применение:

```js
router.get('/admin/users', requireRole('Администратор'), async (req, res) => { ... });
router.post('/admin/tournaments', requireRole('Администратор'), ...);
router.put('/admin/tournaments/:id', requireRole('Администратор'), ...);
router.delete('/admin/tournaments/:id', requireRole('Администратор'), ...);
router.put('/admin/users/:id/status', requireRole('Администратор'), ...);
router.delete('/admin/users/:id', requireRole('Администратор'), ...);
router.put('/judge/matches/:id/protocol', requireRole('Судья'), ...);
// и внутри protocol-хендлера проверить, что матч действительно этого судьи:
// if (match.id_Судьи !== judgeIdFromRoleInfo) return res.status(403)...
```

Нюанс: `req.session.role` фиксируется при входе. Если роль пользователя изменилась — сессия устаревает. Надежнее в `requireRole` делать запрос пользователя к БД (или кэшировать на 30–60 сек).

### 1.4. Привилегированная эскалация при регистрации

**Где:** `back/routes.js:72` — `Роль: role || 'Участник'` — роль берется из тела запроса без whitelist.

**Риск:** любой может отправить `POST /api/register {"role": "Администратор", ...}` и получить админ-аккаунт.

**Исправление:**

```js
const ALLOWED_SELF_ROLES = ['Участник', 'Судья', 'Тренер'];
const role = ALLOWED_SELF_ROLES.includes(req.body.role) ? req.body.role : 'Участник';
// 'Администратор' назначается только существующим админом (отдельный защищенный эндпоинт)
```

### 1.5. Нет проверки владельца при редактировании профиля и записи на турнир

**Где:**
- `back/routes.js:502` — `PUT /profile/:userId`: любой (даже неавторизованный!) пользователь может изменить **любой** профиль по ID;
- `back/routes.js:561–612` — `POST /tournaments/:id/register`: `userId` берется из тела запроса — можно записать на турнир другого пользователя.

**Исправление:**

```js
router.put('/profile/:userId', requireAuth, async (req, res) => {
  const isSelf = String(req.params.userId) === String(req.session.userId);
  const isAdmin = req.session.role === 'Администратор';
  if (!isSelf && !isAdmin) return res.status(403).json({ error: 'Доступ запрещен' });
  ...
});

// запись на турнир — игнорируем userId из тела, берем из сессии:
router.post('/tournaments/:id/register', requireAuth, async (req, res) => {
  const userId = req.session.userId; // не req.body.userId!
  ...
});
```

### 1.6. Захардкоженный секрет сессии + слишком разрешительный CORS

**Где:** `back/server.js:41` — `secret: 'super-secret-key-12345'` прямо в коде; `back/server.js:25–28` — `origin: true` вместе с `credentials: true` (разрешает **любому** сайту отправлять запросы с куками пользователя).

**Исправление:**

```js
// back/server.js
require('dotenv').config(); // ← см. 2.12
...
app.use(cors({
  origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(',') : true, // в продакшне — белый список источников
  credentials: true,
}));

app.use(session({
  ...
  secret: process.env.SESSION_SECRET, // обязательная переменная окружения
  cookie: {
    maxAge: 30 * 24 * 60 * 60 * 1000,
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production', // включить при HTTPS
  },
}));
```

Дополнительно: после успешного логина делать `req.session.regenerate()` (защита от session fixation).

### 1.7. Заблокированные пользователи могут входить в систему

**Где:** `back/routes.js:44–49` — при входе не проверяется `Статус_пользователя`.

**Исправление:**

```js
if (user.Статус_пользователя === 'Заблокирован') {
  return res.status(403).json({ error: 'Ваш аккаунт заблокирован' });
}
```

Также в `PUT /admin/users/:id/status` (блокировка) стоит инвалидировать активные сессии пользователя, а в `requireAuth` — опционально проверять статус.

### 1.8. Нет rate limiting и security-заголовков

**Где:** весь `back/server.js` — перебор паролей (brute force) `/api/login` ничем не ограничен, заголовки безопасности (helmet) не установлены.

**Исправление:**

```bash
cd back && npm i express-rate-limit helmet
```

```js
app.use(helmet());
app.use('/api/login', rateLimit({ windowMs: 15 * 60 * 1000, max: 20 }));
app.use('/api/register', rateLimit({ windowMs: 60 * 60 * 1000, max: 10 }));
```

---

## 2. 🟠 P1 — Баги логики бэкенда

### 2.1. Некорректный ключ include у Sequelize — «молчаливое» удаление из команды

**Где:** `front/src/pages/Profile.jsx:53` — `data.Участник?.Команды?.[0]`.

**Проверено эмпирически** (запуск sequelize 6.37.7 + inflection 1.13.4 в Node): для `belongsToMany` без явного `as` ключом include является `inflection.pluralize(имяМодели)`, а для кириллицы пакет просто дописывает латинскую «s»:

- `pluralize('Команда') = 'Командаs'`
- `pluralize('Участник') = 'Участникs'`
- `pluralize('Соревнование') = 'Соревнованиеs'`

Поэтому `player.Командаs` / `player.Соревнованиеs` (`routes.js:267, 270`) и `team.Участникs` (`routes.js:214`) — **правильные**, а `Команды` в Profile.jsx — **неправильный** → всегда `undefined`.

**Цепочка последствий (потеря данных!):**
1. Профиль никогда не показывает команду (`team: ''`, `teamId: null`);
2. При любом сохранении настроек (`Profile.jsx:164–172`) отправляется `teamId: null` → бэкенд (`routes.js:527–531`) **удаляет все связи участника с командами** — пользователь «молча» вылетает из команды.

**Исправление:**

```js
// Profile.jsx:53
const firstTeam = data.Участник?.Командаs?.[0];
```

Профилактика — явные алиасы ассоциаций (см. 6.2), чтобы ключи не зависели от inflection.

### 2.2. `DELETE /admin/tournaments/:id` — 500 при нарушении FK

**Где:** `back/routes.js:437–447`, `back/init_db/init.sql:130–141`.

Если на турнир записаны участники (`Участник_в_соревновании`), команды (`Команда_в_соревновании`) или есть сетка (`Турнирная_Сетка`) — удаление падает с ошибкой FK, т.к. во внешних ключах нет `ON DELETE CASCADE`.

**Исправление:** в `init.sql` добавить каскады для связующих таблиц:

```sql
CREATE TABLE Участник_в_соревновании (
    id_Участника INT REFERENCES Участник(id_Участника) ON DELETE CASCADE,
    id_Соревнования INT REFERENCES Соревнование(id_Соревнования) ON DELETE CASCADE,
    PRIMARY KEY (id_Участника, id_Соревнования)
);
-- так же: Команда_в_соревновании, Турнирная_Сетка, Победители_среди_*
```

Для существующей БД — пересоздать volume либо добавить FK-констрейнты с `ON DELETE CASCADE` через `ALTER TABLE`. Альтернатива без изменения схемы — вручную удалять связанные записи в транзакции перед удалением турнира.

### 2.3. `DELETE /admin/users/:id` — неполная очистка и отсутствие транзакции

**Где:** `back/routes.js:755–790`.

Проблемы:
1. Не удаляются строки `Таблица_Участников` / `Победители_среди_участников` → при наличии результатов FK-ошибка на `participant.destroy()`;
2. Судья, назначенный на турниры (`Соревнование.id_Судьи`), и тренер с участниками/командами (`Участник.id_Тренера`, `Команда.id_Тренера`) → FK-ошибка на `destroy()`;
3. Нет транзакции: при падении на середине пользователь удален «наполовину».

**Исправление (эскиз):**

```js
router.delete('/admin/users/:id', requireRole('Администратор'), async (req, res) => {
  const t = await sequelize.transaction();
  try {
    const userId = req.params.id;
    const user = await Пользователь.findByPk(userId);
    if (!user) { await t.rollback(); return res.status(404).json({ error: 'Пользователь не найден' }); }

    const participant = await Участник.findOne({ where: { id_Пользователя: userId } });
    if (participant) {
      await Таблица_Участников.destroy({ where: { id_Участника: participant.id_Участника }, transaction: t });
      await Участник_в_соревновании.destroy({ where: { id_Участника: participant.id_Участника }, transaction: t });
      await Состоит_в_команде.destroy({ where: { id_Участника: participant.id_Участника }, transaction: t });
      await participant.destroy({ transaction: t });
    }

    const judge = await Судья.findOne({ where: { id_Пользователя: userId } });
    if (judge) {
      await Соревнование.update({ id_Судьи: null }, { where: { id_Судьи: judge.id_Судьи }, transaction: t });
      await judge.destroy({ transaction: t });
    }

    const trainer = await Тренер.findOne({ where: { id_Пользователя: userId } });
    if (trainer) {
      await Команда.update({ id_Тренера: null }, { where: { id_Тренера: trainer.id_Тренера }, transaction: t });
      await Участник.update({ id_Тренера: null }, { where: { id_Тренера: trainer.id_Тренера }, transaction: t });
      await trainer.destroy({ transaction: t });
    }

    await user.destroy({ transaction: t });
    await t.commit();
    res.json({ message: 'Пользователь удален' });
  } catch (e) {
    await t.rollback();
    console.error('ОШИБКА УДАЛЕНИЯ:', e);
    res.status(500).json({ error: 'Не удалось удалить пользователя' });
  }
});
```

Глобальное решение — `ON DELETE CASCADE` / `SET NULL` на уровне SQL (см. 4.4).

### 2.4. `GET /tournaments/:id/standings` игнорирует `:id`

**Где:** `back/routes.js:339–368` — возвращается вся таблица `Таблица_Команд` без фильтра по соревнованию (в коде даже есть комментарий об этом).

**Первопричина:** у `Таблица_Команд`/`Таблица_Участников` нет колонки `id_Соревнования` (`init.sql:143–155`).

**Исправление:** добавить колонку в БД и модель, затем фильтровать:

```sql
ALTER TABLE Таблица_Команд ADD COLUMN id_Соревнования INT REFERENCES Соревнование(id_Соревнования);
ALTER TABLE Таблица_Участников ADD COLUMN id_Соревнования INT REFERENCES Соревнование(id_Соревнования);
```

```js
// routes.js
const standings = await Таблица_Команд.findAll({
  where: { id_Соревнования: req.params.id },
  include: [{ model: Команда, attributes: ['Название'] }],
  order: [['Номер_места_команды', 'ASC']],
});
```

### 2.5. Несуществующее поле `Время_проведения`

**Где:** `back/routes.js:698` — `time: m.Время_проведения || '00:00'`. Поля нет ни в модели `Соревнование` (`models.js:81–100`), ни в SQL → судья всегда видит «00:00».

**Исправление:** либо добавить колонку `Время_проведения VARCHAR(10)` в таблицу и модель, либо убрать поле из ответа (и из `JudgePanel`).

### 2.6. `Тренер.Возраст` не существует — стаж всегда «30 лет»

**Где:** `back/routes.js:212` — `${team.Тренер.Возраст || 30} лет`. У модели `Тренер` (`models.js:65–72`) поля `Возраст` нет (оно есть только у `Судья`).

**Исправление:** добавить `Возраст` в таблицу `Тренер` и модель, либо удалить это поле из ответа.

### 2.7. `/events` не возвращает вид спорта

**Где:** `back/routes.js:101–123` — нет `include: [Вид_спорта]`; фронтенд `Events.jsx:24` ожидает `event.Вид_спорта?.Название_вида` → всегда заглушка «Спорт».

**Исправление:**

```js
const events = await Соревнование.findAll({
  include: [{ model: Вид_спорта, attributes: ['Название_вида'] }],
  order: [['Дата_проведения', 'DESC']],
});
```

### 2.8. N+1 запросов в `/events`

**Где:** `back/routes.js:108–116` — отдельный `COUNT` на каждый турнир. При росте данных — деградация.

**Исправление (один запрос с группировкой):**

```js
const { fn, col } = require('sequelize');
const events = await Соревнование.findAll({
  attributes: {
    include: [[fn('COUNT', col('Участник_в_соревновании.id_Участника')), 'registeredCount']],
  },
  include: [
    { model: Вид_спорта, attributes: ['Название_вида'] },
    { model: Участник_в_соревновании, attributes: [] },
  ],
  group: ['Соревнование.id_Соревнования', 'Вид_спорта.id_Вида_Спорта'],
});
```

Для маленьких volumes можно оставить как есть (низкий приоритет).

### 2.9. `||` вместо `??` в `PUT /admin/tournaments/:id`

**Где:** `back/routes.js:422–429` — `title || tournament.Название` и т.д. Пустая строка, `0` или `null` трактуются как «не менять» — очистить поле нельзя.

**Исправление:**

```js
await tournament.update({
  Название: title ?? tournament.Название,
  Дата_проведения: date ?? tournament.Дата_проведения,
  Адрес: address ?? tournament.Адрес,
  Максимальное_количество_участников: maxParticipants ?? tournament.Максимальное_количество_участников,
  id_Судьи: judgeId ?? tournament.id_Судьи,
  id_Вида_Спорта: sportTypeId ?? tournament.id_Вида_Спорта,
});
```

### 2.10. Не контролируется лимит участников при записи на турнир

**Где:** `back/routes.js:561–612` — поле `Максимальное_количество_участников` есть в БД, но нигде не проверяется.

**Исправление:**

```js
const count = await Участник_в_соревновании.count({ where: { id_Соревнования: id } });
if (tournament.Максимальное_количество_участников &&
    count >= tournament.Максимальное_количество_участников) {
  return res.status(400).json({ error: 'Достигнут лимит участников' });
}
```

### 2.11. `/register`: 500 при дубликате Логина/Email, нет валидации входа

**Где:** `back/routes.js:62–93`.

- `Логин = email.split('@')[0]` при UNIQUE-констрейнте на `Логин`: вторая регистрация с тем же префиксом (`pavel@mail.ru`, затем `pavel@gmail.com`) → «сырой» 500;
- отсутствие/некорректный email → `email.split` бросает TypeError → 500;
- нет минимальной длины пароля;
- создание пользователя и записи роли не в транзакции (при сбое `Участник.create` останется «голый» пользователь).

**Исправление:**

```js
const email = String(email || '').trim().toLowerCase();
if (!/^\S+@\S+\.\S+$/.test(email)) {
  return res.status(400).json({ error: 'Некорректный email' });
}
if (!password || password.length < 6) {
  return res.status(400).json({ error: 'Пароль должен быть не короче 6 символов' });
}
if (await Пользователь.findOne({ where: { Email: email } })) {
  return res.status(409).json({ error: 'Этот email уже используется' });
}

// уникальный Логин с суффиксом
const base = email.split('@')[0];
let login = base, i = 1;
while (await Пользователь.findOne({ where: { Логин: login } })) login = `${base}${++i}`;

// и всю операцию — в sequelize.transaction()
```

Плюс UNIQUE на `Email` в БД (см. 4.1).

### 2.12. `dotenv` объявлен, но не подключен

**Где:** `back/package.json:11` (зависимость `dotenv`), в `back/server.js` нет `require('dotenv').config()`.

**Следствие:** при локальном запуске (не через docker compose) все `DB_*` и `SESSION_SECRET` = `undefined`.

**Исправление:** первой строкой `server.js`: `require('dotenv').config();`; создать `.env` (в `.gitignore`) и `.env.example` с перечнем переменных (`DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `PORT`, `SESSION_SECRET`, `CORS_ORIGIN`).

### 2.13. Хрупкая схема запуска: `npm start` → `swagger_gen.js` → `require('./server.js')`

**Где:** `back/package.json:6` (`"start": "node swagger_gen.js"`), `back/swagger_gen.js:16–19`.

Проблемы: сервер стартует «побочным эффектом» загрузки модуля; генерация swagger-файла на каждом старте контейнера; если генерация упадет — сервер не поднимется; `swagger_output.json` не в репозитории (а `server.js:11` его `require`-ит).

**Исправление:**

```json
"scripts": {
  "start": "node server.js",
  "swagger": "node swagger_gen.js",
  "dev": "nodemon server.js"
}
```

```js
// swagger_gen.js — убрать строку require('./server.js')
swaggerAutogen(outputFile, endpointsFiles, doc)
  .then(() => console.log('✅ swagger_output.json сгенерирован!'))
  .catch((e) => console.error('Ошибка генерации swagger:', e));
```

`swagger_output.json` генерировать на этапе сборки образа (в Dockerfile: `RUN npm run swagger`) или закоммитить.

### 2.14. Нет обработчика 404 и централизованного обработчика ошибок

**Где:** `back/server.js` — неизвестный `/api/...`-маршрут отдает HTML-заглушку Express; необработанные ошибки middleware не перехватываются.

**Исправление (в конец server.js, после маршрутов):**

```js
app.use('/api', (req, res) => res.status(404).json({ error: 'Эндпоинт не найден' }));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: 'Внутренняя ошибка сервера' });
});
```

### 2.15. Мертвый код

- `back/routes.js:2` — `sequelize` импортирован, но не используется;
- `back/routes.js:639–661` — `GET /user/:userId/role-info` дублирует `/user-role/:userId` (фронтенд использует второй; в `api/index.js:202–204` старый закомментирован) → удалить первый;
- `back/swagger.js` — использует `swagger-jsdoc`, которого **нет в dependencies** → файл упадет при любом `require`; нигде не подключен → удалить;
- `back/server.js:9–19` — fallback-документ swagger можно оставить, но после фикса 2.13 он станет не нужен.

### 2.16. `GET /teams/:teamId` возвращает `null` с кодом 200

**Где:** `back/routes.js:171–177` — `Команда.findByPk` без проверки на `null`.

**Исправление:**

```js
const team = await Команда.findByPk(req.params.teamId);
if (!team) return res.status(404).json({ error: 'Команда не найдена' });
res.json(team);
```

---

## 3. 🟠 P1 — Баги фронтенда

### 3.1. `api/client.js` — два бага в одном файле

**Где:** `front/src/api/client.js:3–20`.

**Баг А:** `...options` разворачивается **после** `headers` — если вызывающий код передаст свой `headers`, весь объект заменится целиком, потеряется `Content-Type: application/json`:

```js
apiRequest('/x', { method: 'POST', headers: { 'X-Foo': '1' } })
// → итоговые headers = { 'X-Foo': '1' }, Content-Type потерян
```

**Баг Б:** `await response.json()` падает на не-JSON ответе (502 от nginx в HTML, пустое тело 204) — вместо нормальной ошибки пользователь увидит «Unexpected token '<'...».

**Исправление:**

```js
const BASE_URL = '/api';

export const apiRequest = async (endpoint, options = {}) => {
  const { headers, ...rest } = options;

  const response = await fetch(`${BASE_URL}${endpoint}`, {
    credentials: 'include',
    ...rest,
    headers: {
      'Content-Type': 'application/json',
      ...headers,
    },
  });

  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* не-JSON */ }

  if (!response.ok) {
    throw new Error(data?.error || `Ошибка сервера (${response.status})`);
  }
  return data;
};
```

### 3.2. AdminPanel: статус пользователя захардкожен — разблокировать нельзя

**Где:** `front/src/pages/AdminPanel.jsx:67` — `status: 'Активен'` игнорирует `u.Статус_пользователя`, который реально приходит с бэкенда.

**Последствие:** после блокировки UI все равно показывает «Активен»; `handleBlockUser` (строка 93) всегда вычисляет `newStatus = 'Заблокирован'` → **разблокировать пользователя невозможно**.

**Исправление:** `status: u.Статус_пользователя || 'Активен'`.

### 3.3. AdminPanel: захардкоженные значения в форме турнира

**Где:** `front/src/pages/AdminPanel.jsx:128–139`.

- `sportTypeId: 1` — всегда «Футбол», выбора вида спорта нет;
- `judgeId: form.judgeId.value ? Number(...) : 1` — fallback на судью №1, которого может не существовать → FK-ошибка 500;
- подписи: «Макс. команд», хотя поле — `Максимальное_количество_участников` (участников, не команд);
- `imagePreview` загружается (строки 118–125), но никуда не сохраняется — функция-пустышка.

**Исправление:** добавить выбор вида спорта (получить список через новый эндпоинт `GET /sports`), не подставлять мнимого судью (валидировать наличие), исправить подписи, либо реализовать загрузку фото, либо убрать элемент UI.

### 3.4. Profile — несколько проблем с данными

**Где:** `front/src/pages/Profile.jsx`.

**а)** Строка 53: `Команды` → должно быть `Командаs` (см. 2.1 — приводит к «молчаливому» удалению из команды).

**б)** Строки 35–41: `availableTeams` захардкожен; id 3–5 («ФК Юность», «Локомотив», «ЦСКА») в БД не существуют → выбор и сохранение → FK-ошибка 500.
**Исправление:** грузить реальные команды: `const teams = await getAllTeams();` (метод уже есть в `api/index.js:151`, но в Profile не используется).

**в)** Строки 86–91: `myStats` — захардкоженная «демо-статистика» (12/7/8/3), выданная за настоящую.
**Исправление:** считать реальные данные (новый эндпоинт на базе `Таблица_Участников`) или убрать блок.

**г)** Строки 74–83: «Мои турниры» показывают **все** турниры (`getEvents().slice(0, 3)`), а не записанные пользователя.
**Исправление:** эндпоинт `GET /me/tournaments` (через `Участник_в_соревновании` для пользователя из сессии).

**д)** `gender` не отправляется на сервер (`handleSaveSettings`, строки 164–172), а форма хранит `'male'/'female'`, тогда как в БД — `'Мужской'/'Женский'` (init.sql). Выбор пола теряется бесследно.
**Исправление:** отправлять `gender` и маппить: `gender === 'male' ? 'Мужской' : gender === 'female' ? 'Женский' : null`.

**е)** Аватар (строки 127–136) читается через FileReader, но никуда не сохраняется — при перезагрузке теряется.
**Исправление:** реализовать загрузку (колонка `Аватар_URL` + multer/статика) либо убрать элемент UI.

### 3.5. JudgePanel: fallback `judgeId || 1`

**Где:** `front/src/pages/JudgePanel.jsx:30` — `roleInfo.judgeId || 1`. Судья без записи в таблице `Судья` увидит матчи **судьи №1** и сможет редактировать чужой протокол.

**Исправление:** если `roleInfo.judgeId` отсутствует — показать сообщение «Вы не назначены судьей» и не выполнять запрос; на бэкенде (см. 1.3) запретить редактировать чужие матчи.

### 3.6. «Ближайшие мероприятия» показывают прошедшие события

**Где:** `back/routes.js:104` сортировка `DESC` (сначала новые), `Home.jsx:25` берет `slice(0, 3)`; в сидах даты 2024 года (уже прошедшие). Итог — на главной показаны старые турниры со статусом-заглушкой «Скоро» (`Home.jsx:22`, `Events.jsx:22`).

**Исправление (бэкенд):**

```js
const { Op } = require('sequelize');
// для «ближайших»:
const upcoming = await Соревнование.findAll({
  where: { Дата_проведения: { [Op.gte]: new Date() } },
  order: [['Дата_проведения', 'ASC']],
  limit: 3,
});
```

Статус («Скоро»/«Идет»/«Завершен») вычислять из даты и `Статус_Матча`, а не заглушкой на фронте.

### 3.7. Нет защиты маршрутов и страницы 404

**Где:** `front/src/App.jsx:39–43` — `/profile`, `/admin`, `/judge`, `/team/:id`, `/player/:id` доступны всем; нет `<Route path="*">` — при неизвестном URL белый экран.

**Исправление:**

```jsx
function RequireRole({ role, children }) {
  const [user, setUser] = useState(undefined); // undefined = загружается
  useEffect(() => {
    getMe().then(setUser).catch(() => setUser(null));
  }, []);
  if (user === undefined) return null;
  if (!user) return <Navigate to="/login" replace />;
  if (role && user.Роль !== role) return <Navigate to="/" replace />;
  return children;
}

// в Routes:
<Route path="/admin" element={<RequireRole role="Администратор"><AdminPanel /></RequireRole>} />
<Route path="/judge" element={<RequireRole role="Судья"><JudgePanel /></RequireRole>} />
<Route path="/profile" element={<RequireRole><Profile /></RequireRole>} />
<Route path="*" element={<Navigate to="/" replace />} />
```

Важно: это UX-слой; реальная защита — на бэкенде (п. 1.3).

### 3.8. Header делает запрос `/me` при каждой навигации

**Где:** `front/src/components/Header.jsx:14–29` — `useEffect(..., [location.pathname])`.

**Исправление:** единый `AuthContext` (грузит пользователя один раз, обновляет после логина/выхода) — заодно решаются 3.5 и 3.7 (см. 6.1).

### 3.9. Карточки на Home: «Участников:» пусто

**Где:** `Home.jsx:17–24` не маппит `participants`, а `EventCard.jsx:38` его рендерит → `undefined`.

**Исправление:** добавить в formatted: `participants: event.registeredCount || 0`.

### 3.10. TournamentDetails: дублирующаяся колонка «Место»

**Где:** `front/src/pages/TournamentDetails.jsx:104–122` — `Номер_места_команды` выводится и в колонке «#», и в колонке «Место».

**Исправление:** убрать одну из колонок (например, «Место» заменить на сыгранные матчи/очки).

### 3.11. Анимации `animate-slide-in` / `animate-fade-in` не определены

**Где:** `Toast.jsx:18`, `JudgePanel.jsx:408,412`. В Tailwind v4 (`index.css` = только `@import "tailwindcss"`) таких утилит нет — анимации просто не работают.

**Исправление (`front/src/index.css`):**

```css
@theme {
  --animate-slide-in: slide-in 0.3s ease-out;
  --animate-fade-in: fade-in 0.3s ease-out;
}

@keyframes slide-in {
  from { opacity: 0; transform: translateY(16px); }
  to   { opacity: 1; transform: translateY(0); }
}
@keyframes fade-in {
  from { opacity: 0; }
  to   { opacity: 1; }
}
```

### 3.12. Мелкие фронтенд-проблемы

- `Events.jsx:15` — отладочный `console.log(data)` оставить нельзя;
- `Tables.jsx:2,7` — импортирован, но не используется `useNavigate`/`navigate` (eslint no-unused-vars);
- `AdminPanel.jsx:5` — два `import` в одной строке (стиль);
- `Register.jsx:26` — сбиты отступы блока `try`;
- `index.html:2` — `lang="en"` → должно быть `lang="ru"`;
- `front/src/App.css` — остаток шаблона Vite, нигде не импортируется → удалить; `assets/react.svg`, `assets/vite.svg`, `assets/hero.png` — вероятно, не используются → проверить и удалить;
- `TeamPage.jsx:80` — `coach.firstName[0]` упадет, если поле null → добавить `?.`;
- `TeamPage.jsx:150–152` — в ветке истории рендерится пустой `<table>` без tbody → маркер-заглушка лучше пустого тега;
- `EventModal.jsx` — нет закрытия по Esc и focus-trap; `overflow = 'unset'` (строка 15) лучше менять на `''`; неавторизованный пользователь видит сырую ошибку «Не авторизован» → лучше редирект на `/login`;
- `PlayerPage.jsx:82–88` — переход по команде через `<span onClick>` вместо `<Link>` (не работают ctrl+click, доступность);
- `Toast.jsx` — таймер сбрасывается при каждом ре-рендере родителя (`onClose` — новая функция каждый раз) → обернуть в `useCallback` в `ToastContext`;
- `Home.jsx:39` — фоновое изображение грузится с внешнего unsplash → зависимость от стороннего сервиса; лучше локальный asset;
- `Home.jsx:41` — заголовок героя захардкожен («Кубок города по футболу 2026») → брать из данных;
- `Profile.jsx:95` — проверка авторизации через `err.message.includes('авторизован')` — хрупко; лучше по статус-коду (см. 3.1: клиент может пробрасывать `response.status`);
- `vite.config.dev.js:10` — proxy target `http://backend:3000` работает только внутри docker-сети; при локальном `npm run dev` без docker прокси падать → использовать `process.env.VITE_API_URL || 'http://localhost:3000'`.

---

## 4. 🟡 P2 — База данных (init.sql / models.js)

### 4.1. Нет UNIQUE на Email

**Где:** `init.sql:12` — UNIQUE только у `Логин`. Два аккаунта с одной почтой возможны (восстановление пароля по email сломается).

**Исправление:** `Email VARCHAR(255) NOT NULL UNIQUE` (перед этим удалить дубли в данных).

### 4.2. Таблицы результатов не привязаны к турнирам

**Где:** `init.sql:143–155` — у `Таблица_Участников`/`Таблица_Команд` нет `id_Соревнования` → нельзя получить таблицу конкретного турнира (см. 2.4).

**Исправление:** добавить колонку + FK + индекс (см. 2.4).

### 4.3. `Соревнование` = одновременно турнир и матч

**Где:** `init.sql:99–120` — название/дата/адрес турнира и счет/таймер/нарушения матча живут в одной строке. Из-за этого в панели судьи команды — заглушки «Команда А/Б» (`routes.js:699–700`): в модели негде хранить пары команд и сами матчи.

**Исправление (целевая схема):** разделить на `Соревнование` (турнир) и `Матч` (id_Соревнования, id_Команды_1, id_Команды_2 либо id_Участник_1/2, Счет_*, Таймер, Статус_*, id_Судьи). Это корень многих заглушек в UI; задача средняя по объему, но ее стоит спланировать.

### 4.4. Нет CASCADE / SET NULL у внешних ключей

**Где:** `init.sql` — `Соревнование.id_Судьи`, `Участник.id_Тренера`, `Команда.id_Тренера`, связующие таблицы — все с дефолтным `NO ACTION` → ошибки удаления (см. 2.2, 2.3).

**Исправление:** `ON DELETE SET NULL` для FK-ролей (судья/тренер), `ON DELETE CASCADE` для связующих таблиц (`Участник_в_соревновании`, `Команда_в_соревновании`, `Состоит_в_команде`, `Турнирная_Сетка`, `Победители_*`).

### 4.5. `Состоит_в_команде`: составной PK запрещает историю

**Где:** `init.sql:85–93` — PK `(id_Команды, id_Участника)` → игрок не может «выйти и вернуться» в ту же команду; `Дата_ухода`/`Причина_ухода` — декорация. К тому же `PUT /profile` (`routes.js:529`) физически удаляет строки, теряя историю.

**Исправление:** либо задокументировать ограничение модели, либо суррогатный PK (`id_Записи SERIAL`) + флаг «Активен»/даты для истории.

### 4.6. Модели не полностью соответствуют SQL

**Где:** в таблице `Соревнование` есть `Ограничение_по_возрасту`, `Ограничение_по_здоровью` (`init.sql:109–110`) — в модели `models.js:81–100` их нет.

**Исправление:** добавить поля в модель или удалить из SQL (и использовать в UI фильтров).

### 4.7. Нет индексов на FK-колонках

Postgres не создает индексы для FK автоматически. При росте данных JOIN/WHERE по `id_Пользователя`, `id_Соревнования` и т.д. замедлится.

**Исправление:** `CREATE INDEX` на все используемые в запросах FK-колонки.

### 4.8. Пароли в сидах — открытым текстом

**Где:** `init.sql:202–231` — `admin_pass`, `judge_pass`, `user_pass`... После внедрения bcrypt (1.1) заменить на хеши.

---

## 5. 🟡 P2 — Docker / Compose / Nginx

### 5.1. `npm install` вместо `npm ci`; нет lock-файла у бэкенда

- В `back/` отсутствует `package-lock.json` → сборки невоспроизводимы (каждая пересборка может тянуть другие версии);
- `back/Dockerfile:4` и `front/Dockerfile:5` используют `npm install`.

**Исправление:** закоммитить `back/package-lock.json`; в Dockerfile: `RUN npm ci` (для продакшн-образа: `RUN npm ci --omit=dev`).

### 5.2. Нет `.dockerignore`

**Где:** `back/Dockerfile:5`, `front/Dockerfile:6` — `COPY . .` затянет в образ `node_modules`, `.git`, артефакты сборки, если они есть на хосте.

**Исправление:** создать `back/.dockerignore` и `front/.dockerignore`:

```
node_modules
npm-debug.log
.git
dist
.env
```

### 5.3. Node.js 18 — EOL; разнобой версий между сервисами

**Где:** `back/Dockerfile:1`, `back/Dockerfile.dev:1` — `node:18-alpine` (поддержка прекращена в 04.2025); `front/Dockerfile:2` — `node:22-alpine`.

**Исправление:** перевести бэкенд на `node:22-alpine` (LTS), проверить совместимость зависимостей.

### 5.4. Секреты захардкожены в compose; нет `.env`

**Где:** `docker-compose.yml:6–8, 21–22, 38–41` — `adminpassword` и креды pgAdmin в файле; `SESSION_SECRET` вообще отсутствует (см. 1.6).

**Исправление:** файл `.env` (добавить в `.gitignore`) + `.env.example`:

```yaml
# docker-compose.yml
environment:
  - DB_USER=${DB_USER}
  - DB_PASSWORD=${DB_PASSWORD}
  - SESSION_SECRET=${SESSION_SECRET}
```

### 5.5. Продакшн-compose открывает Postgres и pgAdmin наружу

**Где:** `docker-compose.yml:9–10` (порт 5432), `17–28` (pgAdmin на 5050 с паролем `adminpassword`).

**Исправление:** в продакшн-compose убрать `ports` у postgres и pgAdmin (или привязать к `127.0.0.1:`); pgAdmin держать только в dev-compose; пинить версию образа (`dpage/pgadmin4:8.*` вместо latest).

### 5.6. Нет healthcheck'ов; `depends_on` без condition

**Где:** `docker-compose.yml:43–44` — backend может стартовать раньше готового Postgres (сейчас спасает только `restart: always`, но это «слепые» рестарты).

**Исправление:**

```yaml
  postgres:
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U admin -d sports_db"]
      interval: 5s
      retries: 10

  backend:
    depends_on:
      postgres:
        condition: service_healthy
```

Опционально healthcheck для backend (`wget -qO- http://localhost:3000/ || exit 1`).

### 5.7. Nginx-конфиг минимален

**Где:** `front/nginx.conf` — нет `X-Forwarded-For/Proto`, gzip, кеша статики.

**Исправление:**

```nginx
gzip on;
gzip_types text/css application/javascript application/json image/svg+xml;

location /api/ {
    proxy_pass http://backend:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
}

location /assets/ {
    expires 30d;
    add_header Cache-Control "public, immutable";
}
```

### 5.8. CMD бэкенда проходит через генератор swagger

**Где:** `back/Dockerfile:7` → `CMD ["npm", "start"]` → `swagger_gen.js` → `require('./server.js')`. См. 2.13 — после исправления: `CMD ["node", "server.js"]`.

---

## 6. 🟢 P3 — Рефакторинг / качество кода («что можно отредактировать»)

### 6.1. Фронтенд: ввести AuthContext

`getMe()` вызывается в Header (при каждой навигации!), Profile, AdminPanel, JudgePanel, EventModal, TeamPage, AccountSettings — 7+ мест с дублирующей логикой загрузки/ошибок.

**Исправление:** единый `context/AuthContext.jsx` (`user`, `login()`, `logout()`, `loading`) + обертка `RequireRole` для маршрутов. Это автоматически чинит 3.5, 3.7, 3.8.

### 6.2. Бэкенд: явные алиасы (`as`) для ассоциаций

Чтобы ключи include не зависели от inflection (см. 2.1 — источник потери данных):

```js
Участник.belongsToMany(Команда, { through: Состоит_в_команде, as: 'Команды', foreignKey: 'id_Участника', otherKey: 'id_Команды' });
Команда.belongsToMany(Участник, { through: Состоит_в_команде, as: 'Игроки', foreignKey: 'id_Команды', otherKey: 'id_Участника' });
Участник.belongsToMany(Соревнование, { through: Участник_в_соревновании, as: 'Соревнования', foreignKey: 'id_Участника', otherKey: 'id_Соревнования' });
```

И везде в `include`/результатах использовать эти алиасы. Требует согласованных правок в routes.js и фронтенде — выполнять вместе с фиксом 2.1.

### 6.3. Бэкенд: разбить routes.js (793 строки) на модули

```
back/
  middlewares/auth.js
  controllers/  (authController.js, eventsController.js, adminController.js, judgeController.js, profileController.js)
  routes/       (auth.routes.js, events.routes.js, admin.routes.js, judge.routes.js, teams.routes.js)
  validators/   (схемы express-validator или zod)
  utils/sanitize.js
```

### 6.4. Валидация входных данных

Сейчас ее нет почти нигде. Добавить `express-validator`/`zod` для всех POST/PUT: формат email, длина пароля, корректность даты, целочисленность Рост/Вес/Возраст, whitelist ролей (1.4), существование `judgeId`/`sportTypeId`/`teamId` перед записью.

### 6.5. Единый формат ошибок

Везде `res.status(500).json({ error: error.message })` — наружу утекают детали (тексты SQL-ошибок и пр.). Логировать полные ошибки серверу, клиенту отдавать нейтральное сообщение (+ при желании correlation id).

### 6.6. Фронтенд: убрать дублирование

- `getStatusColor` продублирован в 5 файлах (EventCard, EventModal, Profile, PlayerPage, AdminPanel) → вынести в `utils/status.js`;
- маппинг API-полей (`id_Соревнования → id` и т.п.) повторяется в Home, Events, Profile, Tables, AdminPanel → единый `api/mappers.js`;
- повторяющиеся экраны загрузки/ошибок → компоненты `<Loader/>`, `<ErrorScreen/>`.

### 6.7. Тесты отсутствуют полностью

Минимальный набор:
- бэкенд: jest + supertest на auth/admin-эндпоинты (особенно после добавления middleware 1.3–1.5);
- фронтенд: vitest + Testing Library на Login/Register/Profile;
- e2e-smoke: Playwright (логин → запись на турнир → сохранение протокола судьей).

### 6.8. Прочее

- `QWEN.md` пустой — заполнить или удалить;
- `.continue/` — конфигурация редактора; если не общий для команды — в `.gitignore`;
- `front/README.md` — шаблонный текст Vite, заменить описанием проекта;
- нет CI — добавить GitHub Actions (lint + test + docker build);
- `back/package.json:7` — `nodemon --legacy-watch`: флаг устарел, проверить и убрать;
- `docker-compose.yml:35–36` — продакшн-бэкенд открыт на порту 3000 наружу; обычно достаточно доступа через nginx.

---

## 7. Приоритетный план исправлений

**Шаг 1 — немедленно (P0, безопасность), ~1–2 дня:**
- 1.1 bcrypt для паролей;
- 1.2 исключить `Пароль` из всех ответов API;
- 1.3 middleware `requireAuth` / `requireRole` на admin/judge-эндпоинты;
- 1.4 whitelist ролей при регистрации;
- 1.5 проверка владельца профиля и записи на турнир;
- 1.6 `.env` + `SESSION_SECRET` + ограничение CORS;
- 1.7 запрет входа заблокированным;
- 1.8 rate limiting + helmet.

**Шаг 2 — ближайший релиз (P1, баги):**
- 2.1 — ключ `Командаs` в Profile.jsx (потеря данных!);
- 2.2/2.3 — удаления с транзакциями и каскадами;
- 2.4 — standings по конкретному турниру;
- 2.11 — валидация регистрации (иначе 500 на дублях);
- 2.16 — 404 для несуществующей команды;
- 3.1 — `api/client.js` (headers + не-JSON ответы);
- 3.2 — статус пользователя в AdminPanel (разблокировка);
- 3.4 — данные профиля (команды из API, gender, «мои турниры»);
- 3.5 — убрать fallback `judgeId || 1`;
- 3.7 — защита маршрутов + страница 404;
- 3.9 — `participants` в карточках Home.

**Шаг 3 — следующие итерации (P2):**
- схема БД: 4.1–4.7 (UNIQUE Email, привязка таблиц результатов к турнирам, каскады, индексы, разделение «турнир/матч»);
- инфраструктура: 5.1–5.8 (npm ci, .dockerignore, node:22, .env, healthcheck, nginx);
- бэкенд: 2.5–2.10, 2.12–2.15; фронтенд: 3.3, 3.6, 3.8, 3.10–3.12.

**Шаг 4 — бэклог (P3):**
- 6.1 AuthContext; 6.2 явные алиасы ассоциаций; 6.3 модульность routes.js; 6.4 валидация; 6.5 единые ошибки; 6.6 устранение дублей; 6.7 тесты; 6.8 CI и мелочи.

---

## Приложение: проверенные факты

1. **Sequelize 6.37.7 + inflection 1.13.4** (проверено запуском кода пакетов в Node.js): `pluralize('Команда') = 'Командаs'`, `pluralize('Участник') = 'Участникs'`, `pluralize('Соревнование') = 'Соревнованиеs'`. В `belongsToMany` без явного `as` ключом include выступает это plural-имя (`belongs-to-many.js:63`: `this.as = this.target.options.name.plural`). Вывод: `Командаs`/`Участникs`/`Соревнованиеs` в `routes.js` корректны, а `Команды` в `Profile.jsx:53` — ошибка (п. 2.1).
2. В `back/` отсутствует `package-lock.json`; `node_modules` в репозиторий не попал (корректно).
3. Корневой `.gitignore` существует; `back/.dockerignore` и `front/.dockerignore` отсутствуют.
4. `swagger_output.json` в репозитории нет — он генерируется при старте контейнера (п. 2.13).
5. Приложение локально не запускалось (зависимости не установлены): выводы по runtime-поведению основаны на исходниках библиотек и статическом анализе кода.

**Итого найдено:** 8 проблем P0 (безопасность), 16 P1-багов бэкенда, 12 групп P1-багов фронтенда, 8 P2-проблем БД, 8 P2-проблем инфраструктуры, 8 групп рекомендаций P3.