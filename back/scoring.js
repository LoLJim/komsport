const crypto = require('crypto');
const { Op } = require('sequelize');
const {
    sequelize,
    Соревнование,
    Вид_спорта,
    Шаблон_Таблиц,
    Категория,
    Турнирная_Сетка,
    Матч,
    Участник_в_соревновании,
    Команда_в_соревновании,
    Таблица_Участников,
    Таблица_Команд,
    Победители_среди_участников,
    Победители_среди_команд
} = require('./models');

// Ошибка с HTTP-статусом (обрабатывается sendError в routes.js)
const httpError = (status, message) => Object.assign(new Error(message), { status });

const groupBy = (items, keyFn) => {
    const map = new Map();
    for (const item of items) {
        const key = keyFn(item);
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(item);
    }
    return map;
};

// Случайный порядок (жеребьевка)
const shuffle = (items) => {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
        const j = crypto.randomInt(i + 1);
        [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
};

// Название этапа по количеству матчей в нем: 1 -> Финал, 2 -> 1/2 финала, 4 -> 1/4 финала
const roundName = (matchesCount) => (matchesCount === 1 ? 'Финал' : `1/${matchesCount} финала`);

// =====================================================================
// НАСТРОЙКИ ЗАЧЕТА
// =====================================================================

// Система проведения и тип результата берутся из шаблона вида спорта
const loadSetup = async (competitionId, transaction) => {
    const competition = await Соревнование.findByPk(competitionId, {
        include: [{ model: Вид_спорта, include: [Шаблон_Таблиц] }],
        transaction
    });
    if (!competition) throw httpError(404, 'Соревнование не найдено');

    const template = competition.Вид_спорта?.Шаблон_Таблиц;
    return {
        competition,
        system: template?.Система || 'Олимпийская',
        resultType: template?.Тип_результата || 'Счет',
        lowerIsBetter: Boolean(template?.Лучше_меньше),
        isTeam: competition.Формат_участия === 'Командный'
    };
};

// Поля сторон матча: команды или участники
const sideKeys = (isTeam) => (isTeam ? ['id_Команды_1', 'id_Команды_2'] : ['id_Участника_1', 'id_Участника_2']);

// Итог завершенного матча: { winner, loser, draw } или null, если матч не завершен
const matchOutcome = (match, isTeam) => {
    if (match.Статус !== 'Завершен') return null;
    const [k1, k2] = sideKeys(isTeam);
    const a = match[k1];
    const b = match[k2];
    // Проход без соперника — победа единственного участника
    if (a && !b) return { winner: a, loser: null, draw: false };
    if (b && !a) return { winner: b, loser: null, draw: false };
    if (!a && !b) return null;

    const s1 = Number(match.Счет_1);
    const s2 = Number(match.Счет_2);
    if (s1 === s2) return { winner: null, loser: null, draw: true };
    return s1 > s2 ? { winner: a, loser: b, draw: false } : { winner: b, loser: a, draw: false };
};

// Результат судьи в число для сортировки: "12:34.5" -> 754.5 секунды, "5,5" -> 5.5
const parseResultValue = (text, resultType) => {
    const value = String(text).trim().replace(',', '.');
    if (!value) return null;

    if (resultType === 'Время') {
        const parts = value.split(':');
        if (parts.length > 3 || parts.some(p => p === '' || Number.isNaN(Number(p)) || Number(p) < 0)) {
            throw httpError(400, `Неверный формат времени: «${text}». Пример: 12:34.5 или 1:02:03`);
        }
        const seconds = parts.reduce((acc, p) => acc * 60 + Number(p), 0);
        return Math.round(seconds * 100) / 100;
    }

    const number = Number(value);
    if (Number.isNaN(number)) throw httpError(400, `Неверное число: «${text}»`);
    return number;
};

// =====================================================================
// ПРОДВИЖЕНИЕ ПО СЕТКЕ
// =====================================================================

// Ставит победителя матча в следующий матч (или убирает, если результат отменен)
const placeIntoNext = async (match, isTeam, transaction) => {
    if (!match.id_Следующего_Матча) return;
    const next = await Матч.findByPk(match.id_Следующего_Матча, { transaction, lock: transaction.LOCK.UPDATE });
    if (!next) return;

    const [k1, k2] = sideKeys(isTeam);
    const key = (match.Номер_в_этапе || 1) % 2 === 1 ? k1 : k2;
    const winner = matchOutcome(match, isTeam)?.winner ?? null;
    if (next[key] === winner) return;

    if (next.Статус === 'Завершен') {
        throw httpError(409, 'Следующий матч уже сыгран. Сначала измените его результат на «Ожидает».');
    }
    await next.update({ [key]: winner }, { transaction });
};

// =====================================================================
// ФОРМИРОВАНИЕ СЕТКИ
// =====================================================================

// Одобренные заявки, сгруппированные по категориям
const loadEntrantGroups = async ({ competition, isTeam }, transaction) => {
    const where = { id_Соревнования: competition.id_Соревнования, Статус_заявки: 'Одобрена' };

    if (isTeam) {
        const apps = await Команда_в_соревновании.findAll({ where, transaction });
        return [{ categoryId: null, name: 'Основная сетка', entrants: apps.map(a => a.id_Команды) }];
    }

    const categories = await Категория.findAll({
        where: { id_Соревнования: competition.id_Соревнования },
        order: [['id_Категории', 'ASC']],
        transaction
    });
    const apps = await Участник_в_соревновании.findAll({ where, transaction });

    const groups = categories.map(c => ({ categoryId: c.id_Категории, name: c.Название, entrants: [] }));
    const noCategory = { categoryId: null, name: categories.length ? 'Без категории' : 'Общий зачет', entrants: [] };
    for (const app of apps) {
        (groups.find(g => g.categoryId === app.id_Категории) || noCategory).entrants.push(app.id_Участника);
    }
    return [...groups, noCategory];
};

// Олимпийская система: этапы вложены друг в друга (категория -> финал -> 1/2 -> 1/4 ...)
const createKnockout = async ({ group, root, base, isTeam, transaction }) => {
    const [k1, k2] = sideKeys(isTeam);
    const size = 2 ** Math.ceil(Math.log2(group.entrants.length));
    const rounds = Math.log2(size);

    // Жеребьевка. Свободные места в конце: в паре (i, size-1-i) они достаются первым номерам
    const seeds = shuffle(group.entrants);
    while (seeds.length < size) seeds.push(null);

    let parent = root;
    let laterRound = [];
    let firstRound = [];

    // Создаем от финала к первому раунду, чтобы знать id следующего матча
    for (let r = 0; r < rounds; r++) {
        const count = 2 ** r;
        const node = await Турнирная_Сетка.create({
            id_Соревнования: base.id_Соревнования,
            id_Категории: group.categoryId,
            Уровень_вложенности: parent.Уровень_вложенности + 1,
            id_Родительской_Сетки: parent.id_Сетки,
            Название_этапа: roundName(count)
        }, { transaction });

        const current = [];
        for (let i = 0; i < count; i++) {
            const fields = {
                ...base,
                id_Сетки: node.id_Сетки,
                Номер_в_этапе: i + 1,
                id_Следующего_Матча: laterRound.length ? laterRound[Math.floor(i / 2)].id_Матча : null
            };
            if (r === rounds - 1) {
                fields[k1] = seeds[i];
                fields[k2] = seeds[size - 1 - i];
            }
            current.push(await Матч.create(fields, { transaction }));
        }

        laterRound = current;
        parent = node;
        if (r === rounds - 1) firstRound = current;
    }

    // Проход без соперника: матч сразу завершен, участник выходит в следующий раунд
    for (const match of firstRound) {
        if (!match[k1] || !match[k2]) {
            await match.update({ Статус: 'Завершен', Комментарий_Судьи: 'Проход без соперника' }, { transaction });
            await placeIntoNext(match, isTeam, transaction);
        }
    }
};

// Круговая система: каждый с каждым, этап = тур
const createRoundRobin = async ({ group, root, base, isTeam, transaction }) => {
    const [k1, k2] = sideKeys(isTeam);
    const list = shuffle(group.entrants);
    if (list.length % 2) list.push(null); // при нечетном числе кто-то отдыхает в туре
    const n = list.length;

    for (let r = 0; r < n - 1; r++) {
        const node = await Турнирная_Сетка.create({
            id_Соревнования: base.id_Соревнования,
            id_Категории: group.categoryId,
            Уровень_вложенности: root.Уровень_вложенности + 1,
            id_Родительской_Сетки: root.id_Сетки,
            Название_этапа: `Тур ${r + 1}`
        }, { transaction });

        let number = 1;
        for (let i = 0; i < n / 2; i++) {
            const a = list[i];
            const b = list[n - 1 - i];
            if (a && b) {
                await Матч.create({ ...base, id_Сетки: node.id_Сетки, Номер_в_этапе: number++, [k1]: a, [k2]: b }, { transaction });
            }
        }
        // Круговой метод: первый остается на месте, остальные сдвигаются по кругу
        list.splice(1, 0, list.pop());
    }
};

const generateBracket = (competitionId) => sequelize.transaction(async (transaction) => {
    const setup = await loadSetup(competitionId, transaction);
    const { competition, system, isTeam } = setup;

    if (system === 'Зачет') {
        throw httpError(400, 'Для зачета по результату сетка не нужна: судья вводит результаты участников');
    }
    if (!competition.id_Судьи) {
        throw httpError(400, 'Сначала назначьте главного судью соревнования: матчи назначаются ему');
    }

    const [k1, k2] = sideKeys(isTeam);
    const where = { id_Соревнования: competition.id_Соревнования };
    const played = await Матч.count({
        where: { ...where, Статус: 'Завершен', [k1]: { [Op.ne]: null }, [k2]: { [Op.ne]: null } },
        transaction
    });
    if (played) throw httpError(409, 'Уже есть сыгранные матчи: пересоздать сетку нельзя');

    const groups = (await loadEntrantGroups(setup, transaction)).filter(g => g.entrants.length >= 2);
    if (!groups.length) throw httpError(400, 'Нужно минимум 2 одобренные заявки в одной категории');

    await Матч.destroy({ where, transaction });
    await Турнирная_Сетка.destroy({ where, transaction });

    const base = {
        id_Соревнования: competition.id_Соревнования,
        id_Судьи: competition.id_Судьи,
        Дата: competition.Дата_проведения,
        Время: competition.Время_проведения
    };

    for (const group of groups) {
        const root = await Турнирная_Сетка.create({
            id_Соревнования: competition.id_Соревнования,
            id_Категории: group.categoryId,
            Уровень_вложенности: 1,
            id_Родительской_Сетки: null,
            Название_этапа: group.name
        }, { transaction });

        const ctx = { group, root, base, isTeam, transaction };
        if (system === 'Круговая') await createRoundRobin(ctx);
        else await createKnockout(ctx);
    }

    await recalculate(competitionId, transaction);
    return { groups: groups.length, matches: await Матч.count({ where, transaction }) };
});

// =====================================================================
// ПЕРЕСЧЕТ ТАБЛИЦ
// =====================================================================

// Зачет по результату: места внутри каждой категории
const rankResults = async ({ competition, lowerIsBetter }, transaction) => {
    const rows = await Таблица_Участников.findAll({ where: { id_Соревнования: competition.id_Соревнования }, transaction });
    const value = (r) => Number(r.Очки_участника);

    for (const group of groupBy(rows, r => r.id_Категории ?? 'none').values()) {
        const ranked = group
            .filter(r => r.Очки_участника != null)
            .sort((a, b) => (lowerIsBetter ? value(a) - value(b) : value(b) - value(a)));

        let place = null;
        for (let i = 0; i < ranked.length; i++) {
            // Одинаковый результат — одинаковое место: 1, 2, 2, 4
            if (i === 0 || value(ranked[i]) !== value(ranked[i - 1])) place = i + 1;
            if (ranked[i].Номер_места_участника !== place) {
                await ranked[i].update({ Номер_места_участника: place }, { transaction });
            }
        }
        // Сход, неявка, дисквалификация — без места
        for (const r of group) {
            if (r.Очки_участника == null && r.Номер_места_участника != null) {
                await r.update({ Номер_места_участника: null }, { transaction });
            }
        }
    }
};

// Матчи: таблица строится заново по всем завершенным матчам
const rebuildFromMatches = async ({ competition, system, resultType, isTeam }, transaction) => {
    const competitionId = competition.id_Соревнования;
    const where = { id_Соревнования: competitionId };
    const [k1, k2] = sideKeys(isTeam);

    const nodes = await Турнирная_Сетка.findAll({ where, transaction });
    const matches = await Матч.findAll({ where, order: [['id_Матча', 'ASC']], transaction });

    const nodeById = new Map(nodes.map(n => [n.id_Сетки, n]));
    const rootOf = (nodeId) => {
        let node = nodeById.get(nodeId);
        while (node && nodeById.has(node.id_Родительской_Сетки)) node = nodeById.get(node.id_Родительской_Сетки);
        return node || null;
    };
    const matchesInNode = new Map();
    for (const m of matches) matchesInNode.set(m.id_Сетки, (matchesInNode.get(m.id_Сетки) || 0) + 1);

    // Отдельная строка для каждой корневой сетки (категории)
    const rows = new Map();
    const rowFor = (root, entrantId) => {
        const key = `${root?.id_Сетки ?? 0}|${entrantId}`;
        if (!rows.has(key)) {
            rows.set(key, {
                entrantId,
                rootKey: root?.id_Сетки ?? 0,
                categoryId: root?.id_Категории ?? null,
                games: 0, wins: 0, draws: 0, losses: 0,
                goalsFor: 0, goalsAgainst: 0, points: 0,
                eliminatedIn: null, champion: false, place: null
            });
        }
        return rows.get(key);
    };

    for (const m of matches) {
        const root = rootOf(m.id_Сетки);
        const a = m[k1];
        const b = m[k2];
        // Все участники сетки попадают в таблицу, даже если еще не играли
        if (a) rowFor(root, a);
        if (b) rowFor(root, b);

        const outcome = matchOutcome(m, isTeam);
        if (!outcome || !a || !b) continue; // не сыгран или проход без соперника

        const s1 = Number(m.Счет_1);
        const s2 = Number(m.Счет_2);
        for (const [row, own, opp] of [[rowFor(root, a), s1, s2], [rowFor(root, b), s2, s1]]) {
            row.games++;
            row.goalsFor += own;
            row.goalsAgainst += opp;
            if (own > opp) row.wins++;
            else if (own < opp) row.losses++;
            else row.draws++;
            // Шахматы: сумма очков партий. Остальные: 3 за победу, 1 за ничью
            row.points += resultType === 'Очки' ? own : own > opp ? 3 : own === opp ? 1 : 0;
        }

        if (system === 'Олимпийская' && outcome.loser) {
            rowFor(root, outcome.loser).eliminatedIn = matchesInNode.get(m.id_Сетки);
            if (!m.id_Следующего_Матча && matchesInNode.get(m.id_Сетки) === 1) {
                rowFor(root, outcome.winner).champion = true;
            }
        }
    }

    // Места внутри каждой сетки
    for (const group of groupBy([...rows.values()], r => r.rootKey).values()) {
        if (system === 'Олимпийская') {
            // Финалист — 2, проигравшие в 1/2 — 3, в 1/4 — 5 ...
            for (const r of group) r.place = r.champion ? 1 : r.eliminatedIn ? r.eliminatedIn + 1 : null;
        } else {
            const diff = (r) => r.goalsFor - r.goalsAgainst;
            group.sort((x, y) => y.points - x.points || diff(y) - diff(x) || y.goalsFor - x.goalsFor);
            group.forEach((r, i) => {
                const prev = group[i - 1];
                const tie = prev && prev.points === r.points && diff(prev) === diff(r) && prev.goalsFor === r.goalsFor;
                r.place = tie ? prev.place : i + 1;
            });
        }
    }

    const resultText = (r) => {
        if (system !== 'Олимпийская') return `${r.wins}В ${r.draws}Н ${r.losses}П`;
        if (r.champion) return 'Победитель';
        if (r.eliminatedIn) return r.eliminatedIn === 1 ? 'Финал' : roundName(r.eliminatedIn);
        return 'В игре';
    };

    const list = [...rows.values()];
    if (isTeam) {
        await Таблица_Команд.destroy({ where, transaction });
        await Таблица_Команд.bulkCreate(list.map(r => ({
            id_Соревнования: competitionId,
            id_Команды: r.entrantId,
            Игр: r.games,
            Побед: r.wins,
            Ничьих: r.draws,
            Поражений: r.losses,
            Забито: Math.round(r.goalsFor),
            Пропущено: Math.round(r.goalsAgainst),
            Очки_команды: Math.round(r.points),
            Номер_места_команды: r.place
        })), { transaction });
    } else {
        await Таблица_Участников.destroy({ where, transaction });
        await Таблица_Участников.bulkCreate(list.map(r => ({
            id_Соревнования: competitionId,
            id_Категории: r.categoryId,
            id_Участника: r.entrantId,
            Результат: resultText(r),
            Очки_участника: r.points,
            Номер_места_участника: r.place
        })), { transaction });
    }
};

// Победители фиксируются только у завершенного соревнования
const rebuildWinners = async ({ competition, isTeam }, transaction) => {
    const where = { id_Соревнования: competition.id_Соревнования };
    await Победители_среди_участников.destroy({ where, transaction });
    await Победители_среди_команд.destroy({ where, transaction });
    if (competition.Статус !== 'Завершен') return;

    if (isTeam) {
        const rows = await Таблица_Команд.findAll({ where: { ...where, Номер_места_команды: 1 }, transaction });
        for (const row of rows) {
            await Победители_среди_команд.create({
                id_ТаблицаКоманды: row.id_ТаблицаКоманды,
                id_Соревнования: competition.id_Соревнования,
                Этап_соревнования: 'Итог',
                id_Судьи: competition.id_Судьи
            }, { transaction });
        }
    } else {
        const rows = await Таблица_Участников.findAll({
            where: { ...where, Номер_места_участника: 1 },
            include: [{ model: Категория, attributes: ['Название'] }],
            transaction
        });
        for (const row of rows) {
            await Победители_среди_участников.create({
                id_ТаблицаУчастника: row.id_ТаблицаУчастника,
                id_Соревнования: competition.id_Соревнования,
                Этап_соревнования: row.Категория?.Название || 'Общий зачет',
                id_Судьи: competition.id_Судьи
            }, { transaction });
        }
    }
};

const recalculate = async (competitionId, transaction) => {
    const setup = await loadSetup(competitionId, transaction);
    if (setup.system === 'Зачет') await rankResults(setup, transaction);
    else await rebuildFromMatches(setup, transaction);
    await rebuildWinners(setup, transaction);
};

module.exports = {
    loadSetup,
    sideKeys,
    matchOutcome,
    parseResultValue,
    placeIntoNext,
    generateBracket,
    recalculate
};
