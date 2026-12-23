const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const ExcelJS = require('exceljs');
const {
    Соревнование, Вид_спорта, Тип_соревнования, Судья, Пользователь, Категория,
    Участник, Команда, Тренер, Таблица_Участников, Таблица_Команд,
    Участник_в_соревновании, Команда_в_соревновании
} = require('./models');
const { loadSetup } = require('./scoring');

// Ошибка с HTTP-статусом (обрабатывается sendError в routes.js)
const httpError = (status, message) => Object.assign(new Error(message), { status });

const TZ = process.env.REPORT_TZ || 'Europe/Moscow';
const USER_NAME = ['Фамилия', 'Имя', 'Отчество'];

// =====================================================================
// ФОРМАТИРОВАНИЕ
// =====================================================================

const fullName = (u) => (u ? [u.Фамилия, u.Имя, u.Отчество].filter(Boolean).join(' ') : '');

// "2027-04-12" -> "12.04.2027"
const formatDate = (iso) => {
    if (!iso) return '—';
    const [y, m, d] = String(iso).slice(0, 10).split('-');
    return `${d}.${m}.${y}`;
};

const formatDateTime = (value) => (value
    ? new Date(value).toLocaleString('ru-RU', { timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : '');

// Полных лет на дату (обе даты YYYY-MM-DD)
const ageOn = (birthDate, onDate) => {
    if (!birthDate || !onDate) return null;
    const [by, bm, bd] = birthDate.split('-').map(Number);
    const [y, m, d] = onDate.split('-').map(Number);
    let age = y - by;
    if (m < bm || (m === bm && d < bd)) age--;
    return age;
};

// 1.5 -> "1½" (шахматные очки)
const formatPoints = (value) => {
    if (value == null) return '';
    if (Number.isInteger(value)) return String(value);
    const whole = Math.trunc(value);
    return Math.abs(value - whole) === 0.5 ? `${whole || ''}½` : String(value);
};

// Места по возрастанию, без места — в конце
const byPlace = (a, b) => (a.place ?? Infinity) - (b.place ?? Infinity) || a.name.localeCompare(b.name, 'ru');

// Имя файла и листа Excel без запрещенных символов
const safeFileName = (text) => String(text).replace(/[\\/:*?"<>|]/g, '').trim().slice(0, 120);

// =====================================================================
// СБОР ДАННЫХ
// =====================================================================

// Соревнование с видом спорта, типом, главным судьей и настройками зачета
const loadCompetitionInfo = async (competitionId) => {
    const setup = await loadSetup(competitionId);
    const competition = await Соревнование.findByPk(competitionId, {
        include: [
            { model: Вид_спорта, attributes: ['Название_вида'] },
            { model: Тип_соревнования, attributes: ['Название_типа'] },
            { model: Судья, include: [{ model: Пользователь, attributes: USER_NAME }] }
        ]
    });
    return { ...setup, competition, judgeName: fullName(competition.Судья?.Пользователь) };
};

// Итоговая таблица, сгруппированная по категориям
const collectStandings = async (competitionId) => {
    const info = await loadCompetitionInfo(competitionId);
    const where = { id_Соревнования: info.competition.id_Соревнования };

    if (info.isTeam) {
        const rows = await Таблица_Команд.findAll({
            where,
            include: [{
                model: Команда,
                attributes: ['Название'],
                include: [{ model: Тренер, include: [{ model: Пользователь, attributes: USER_NAME }] }]
            }]
        });
        return {
            ...info,
            extraHeader: 'Тренер',
            groups: [{
                name: 'Итоговая таблица',
                rows: rows.map(r => ({
                    place: r.Номер_места_команды,
                    name: r.Команда?.Название || '—',
                    extra: fullName(r.Команда?.Тренер?.Пользователь) || '—',
                    result: `${r.Побед}В ${r.Ничьих}Н ${r.Поражений}П, мячи ${r.Забито}:${r.Пропущено}`,
                    points: r.Очки_команды
                })).sort(byPlace)
            }].filter(g => g.rows.length)
        };
    }

    const categories = await Категория.findAll({ where, order: [['id_Категории', 'ASC']] });
    const rows = await Таблица_Участников.findAll({
        where,
        include: [{
            model: Участник,
            attributes: ['Дата_рождения'],
            include: [{ model: Пользователь, attributes: USER_NAME }]
        }]
    });

    const toRow = (r) => ({
        participantId: r.id_Участника,
        categoryId: r.id_Категории,
        place: r.Номер_места_участника,
        name: fullName(r.Участник?.Пользователь) || '—',
        extra: r.Участник?.Дата_рождения ? r.Участник.Дата_рождения.slice(0, 4) : '—',
        result: r.Результат || '—',
        points: r.Очки_участника != null ? Number(r.Очки_участника) : null
    });

    const groups = [
        ...categories.map(c => ({ id: c.id_Категории, name: c.Название })),
        { id: null, name: categories.length ? 'Без категории' : 'Общий зачет' }
    ]
        .map(g => ({ name: g.name, rows: rows.filter(r => (r.id_Категории ?? null) === g.id).map(toRow).sort(byPlace) }))
        .filter(g => g.rows.length);

    return { ...info, extraHeader: 'Год рожд.', groups };
};

// Очки показываем только там, где они осмысленны (в зачете по времени это секунды)
const showPoints = (data) => data.isTeam || data.system === 'Круговая';

// =====================================================================
// PDF
// =====================================================================

const FONT_DIRS = ['/usr/share/fonts/dejavu', '/usr/share/fonts/ttf-dejavu', '/usr/share/fonts/truetype/dejavu', path.join(__dirname, 'fonts')];

const findFont = (file) => {
    for (const dir of FONT_DIRS) {
        const fontPath = path.join(dir, file);
        if (fs.existsSync(fontPath)) return fontPath;
    }
    return null;
};

const getFonts = () => {
    const regular = findFont('DejaVuSans.ttf');
    const bold = findFont('DejaVuSans-Bold.ttf');
    if (!regular || !bold) {
        throw httpError(500, 'Не найден шрифт DejaVu для PDF. Установите пакет font-dejavu в Docker-образ бэкенда.');
    }
    return { regular, bold };
};

// Номер страницы и время формирования внизу каждой страницы
const addFooter = (doc) => {
    const range = doc.bufferedPageRange();
    const generated = formatDateTime(new Date());
    for (let i = 0; i < range.count; i++) {
        doc.switchToPage(range.start + i);
        const bottomMargin = doc.page.margins.bottom;
        doc.page.margins.bottom = 0; // иначе текст ниже поля перенесется на новую страницу
        doc.font('regular').fontSize(8).fillColor('#6b7280').text(
            `Стр. ${i + 1} из ${range.count}  •  Сформировано в системе «Комспорт» ${generated}`,
            doc.page.margins.left, doc.page.height - 28,
            { width: doc.page.width - doc.page.margins.left - doc.page.margins.right, align: 'center' }
        );
        doc.page.margins.bottom = bottomMargin;
    }
};

// Создает PDF и возвращает Buffer
const renderPdf = ({ layout = 'portrait', title = 'Комспорт', footer = true }, build) => new Promise((resolve, reject) => {
    try {
        const fonts = getFonts();
        const doc = new PDFDocument({ size: 'A4', layout, margin: 40, bufferPages: true, info: { Title: title, Author: 'Комспорт' } });
        const chunks = [];
        doc.on('data', chunk => chunks.push(chunk));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        doc.registerFont('regular', fonts.regular);
        doc.registerFont('bold', fonts.bold);
        doc.font('regular');

        build(doc);
        if (footer) addFooter(doc);
        doc.end();
    } catch (error) {
        reject(error);
    }
});

// Переход на новую страницу, если до нижнего поля осталось меньше height
const ensureSpace = (doc, height) => {
    if (doc.y + height > doc.page.height - doc.page.margins.bottom) doc.addPage();
};

// Таблица с рамками. Шапка повторяется на каждой новой странице
const drawTable = (doc, columns, rows) => {
    const left = doc.page.margins.left;
    const padding = 4;
    doc.lineWidth(0.5);

    const drawRow = (cells, header = false) => {
        doc.font(header ? 'bold' : 'regular').fontSize(9);
        const height = Math.max(...columns.map((col, i) =>
            doc.heightOfString(String(cells[i] ?? ''), { width: col.width - padding * 2 }))) + padding * 2;

        if (doc.y + height > doc.page.height - doc.page.margins.bottom) {
            doc.addPage();
            if (!header) drawRow(columns.map(c => c.header), true);
            doc.font(header ? 'bold' : 'regular').fontSize(9);
        }

        const y = doc.y;
        let x = left;
        columns.forEach((col, i) => {
            if (header) doc.rect(x, y, col.width, height).fillAndStroke('#f3f4f6', '#d1d5db');
            else doc.rect(x, y, col.width, height).stroke('#d1d5db');
            doc.fillColor('#111827').text(String(cells[i] ?? ''), x + padding, y + padding, { width: col.width - padding * 2, align: col.align || 'left' });
            x += col.width;
        });
        doc.x = left;
        doc.y = y + height;
    };

    drawRow(columns.map(c => c.header), true);
    rows.forEach(row => drawRow(row));
};

// Колонки таблицы протокола: ширина колонки «Результат» — все, что осталось
const protocolColumns = (data, totalWidth) => {
    const columns = [
        { key: 'place', header: 'Место', width: 45, align: 'center' },
        { key: 'name', header: data.isTeam ? 'Команда' : 'Участник', width: data.isTeam ? 170 : 190 },
        { key: 'extra', header: data.extraHeader, width: data.isTeam ? 120 : 65, align: 'center' },
        { key: 'result', header: 'Результат', width: 0 },
        ...(showPoints(data) ? [{ key: 'points', header: 'Очки', width: 55, align: 'center' }] : [])
    ];
    columns.find(c => c.key === 'result').width = totalWidth - columns.reduce((sum, c) => sum + c.width, 0);
    return columns;
};

const infoLine = (doc, label, value) => {
    doc.font('bold').text(`${label}: `, { continued: true }).font('regular').text(value || '—');
};

const buildProtocolPdf = async (competitionId) => {
    const data = await collectStandings(competitionId);
    const c = data.competition;

    const buffer = await renderPdf({ title: `Протокол — ${c.Название}` }, (doc) => {
        const width = doc.page.width - doc.page.margins.left - doc.page.margins.right;

        doc.font('bold').fontSize(16).fillColor('#111827').text('ИТОГОВЫЙ ПРОТОКОЛ', { align: 'center' });
        doc.moveDown(0.3).fontSize(13).text(c.Название, { align: 'center' });
        if (c.Статус !== 'Завершен') {
            doc.moveDown(0.3).font('regular').fontSize(10).fillColor('#b45309')
                .text('Предварительные результаты: соревнование не завершено', { align: 'center' });
        }

        doc.moveDown(1).font('regular').fontSize(10).fillColor('#111827');
        infoLine(doc, 'Вид спорта', c.Вид_спорта?.Название_вида);
        infoLine(doc, 'Тип соревнования', c.Тип_соревнования?.Название_типа);
        infoLine(doc, 'Дата и время', `${formatDate(c.Дата_проведения)}${c.Время_проведения ? `, ${c.Время_проведения.slice(0, 5)}` : ''}`);
        infoLine(doc, 'Место проведения', [c.Место_проведения, c.Адрес].filter(Boolean).join(', '));
        infoLine(doc, 'Формат участия', c.Формат_участия);
        infoLine(doc, 'Главный судья', data.judgeName);

        if (!data.groups.length) {
            doc.moveDown(2).fontSize(11).text('Результаты еще не внесены.', { align: 'center' });
        }

        const columns = protocolColumns(data, width);
        for (const group of data.groups) {
            ensureSpace(doc, 80);
            doc.moveDown(1.2).font('bold').fontSize(12).fillColor('#111827').text(group.name);
            doc.moveDown(0.4);
            drawTable(doc, columns, group.rows.map(r => columns.map(col =>
                col.key === 'place' ? (r.place ?? '—') : col.key === 'points' ? formatPoints(r.points) : r[col.key])));
        }

        // Подписи
        ensureSpace(doc, 100);
        doc.moveDown(3).font('regular').fontSize(10).fillColor('#111827');
        doc.text(`Главный судья  ______________________  ${data.judgeName || ''}`);
        doc.moveDown(2);
        doc.text('Главный секретарь  ______________________');
    });

    return { buffer, name: c.Название };
};

const DEGREE = { 1: 'I', 2: 'II', 3: 'III' };

// Дипломы призеров (1–3 место). participantId — диплом одного участника, иначе — всех призеров
const buildDiplomaPdf = async (competitionId, participantId = null) => {
    const data = await collectStandings(competitionId);
    const c = data.competition;
    if (data.isTeam) throw httpError(400, 'Дипломы командам пока не формируются');
    if (c.Статус !== 'Завершен') throw httpError(400, 'Дипломы доступны после завершения соревнования');

    const winners = data.groups.flatMap(group => group.rows
        .filter(r => r.place && r.place <= 3)
        .filter(r => participantId == null || r.participantId === Number(participantId))
        .map(r => ({ ...r, group: group.name })));

    if (!winners.length) {
        throw httpError(participantId == null ? 400 : 403,
            participantId == null ? 'В соревновании нет призеров' : 'Диплом выдается призерам (1–3 место)');
    }

    const buffer = await renderPdf({ layout: 'landscape', title: `Дипломы — ${c.Название}`, footer: false }, (doc) => {
        winners.forEach((w, index) => {
            if (index > 0) doc.addPage();
            const pageWidth = doc.page.width;
            const pageHeight = doc.page.height;
            const x = 80;
            const opts = { width: pageWidth - 160, align: 'center' };

            // Рамка
            doc.lineWidth(3).rect(25, 25, pageWidth - 50, pageHeight - 50).stroke('#2563eb');
            doc.lineWidth(1).rect(35, 35, pageWidth - 70, pageHeight - 70).stroke('#93c5fd');

            const inCategory = ['Общий зачет', 'Без категории'].includes(w.group) ? '' : ` в категории «${w.group}»`;

            doc.font('bold').fontSize(40).fillColor('#1e3a8a').text('ДИПЛОМ', x, 85, opts);
            doc.fontSize(20).fillColor('#111827').text(`${DEGREE[w.place]} степени`, opts);
            doc.moveDown(1).font('regular').fontSize(14).text('награждается', opts);
            doc.moveDown(0.4).font('bold').fontSize(26).text(w.name, opts);
            doc.moveDown(0.8).font('regular').fontSize(14).text(`за ${w.place} место${inCategory} в соревновании`, opts);
            doc.moveDown(0.3).font('bold').fontSize(16).text(`«${c.Название}»`, opts);
            if (w.result && w.result !== '—') {
                doc.moveDown(0.4).font('regular').fontSize(12).text(`Результат: ${w.result}`, opts);
            }
            doc.moveDown(0.4).font('regular').fontSize(12).fillColor('#4b5563').text(
                [c.Вид_спорта?.Название_вида, formatDate(c.Дата_проведения), c.Место_проведения].filter(Boolean).join('  •  '), opts);

            doc.font('regular').fontSize(12).fillColor('#111827')
                .text(`Главный судья  ______________________  ${data.judgeName || ''}`, x, pageHeight - 115, opts);
        });
    });

    return { buffer, name: c.Название };
};

// =====================================================================
// EXCEL
// =====================================================================

const THIN = { style: 'thin', color: { argb: 'FFD1D5DB' } };
const BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };

// "2002-03-15" -> Date для ячейки с форматом даты
const toExcelDate = (iso) => {
    if (!iso) return null;
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d));
};

const newWorkbook = () => {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Комспорт';
    wb.created = new Date();
    return wb;
};

// Уникальное имя листа: до 31 символа, без []:*?/\
const sheetName = (name, used) => {
    const base = String(name).replace(/[\\/?*[\]:]/g, '').trim().slice(0, 28) || 'Лист';
    let result = base;
    for (let n = 2; used.has(result); n++) result = `${base} (${n})`;
    used.add(result);
    return result;
};

// Лист: заголовок, подзаголовок, таблица с рамками, закрепленной шапкой и фильтром
const addTable = (ws, { title, subtitle, columns, rows }) => {
    ws.columns = columns.map(c => ({ key: c.key, width: c.width }));
    ws.addRow([title]).font = { bold: true, size: 14 };
    if (subtitle) ws.addRow([subtitle]).font = { color: { argb: 'FF6B7280' } };
    ws.addRow([]);

    const header = ws.addRow(columns.map(c => c.header));
    header.font = { bold: true };
    header.eachCell(cell => {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3F4F6' } };
        cell.border = BORDER;
        cell.alignment = { vertical: 'middle', wrapText: true };
    });

    rows.forEach(r => {
        const row = ws.addRow(columns.map(c => r[c.key] ?? ''));
        row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
            cell.border = BORDER;
            if (cell.value instanceof Date) cell.numFmt = 'dd.mm.yyyy';
            if (columns[colNumber - 1]?.center) cell.alignment = { horizontal: 'center' };
        });
    });

    ws.views = [{ state: 'frozen', ySplit: header.number }];
    ws.autoFilter = { from: { row: header.number, column: 1 }, to: { row: header.number, column: columns.length } };
};

const subtitleOf = (data, extra) => [
    extra,
    data.competition.Вид_спорта?.Название_вида,
    formatDate(data.competition.Дата_проведения),
    data.competition.Статус !== 'Завершен' ? 'предварительные данные' : null
].filter(Boolean).join(' • ');

const buildResultsXlsx = async (competitionId) => {
    const data = await collectStandings(competitionId);
    const wb = newWorkbook();
    const used = new Set();

    const columns = [
        { key: 'place', header: 'Место', width: 8, center: true },
        { key: 'name', header: data.isTeam ? 'Команда' : 'Участник', width: 36 },
        { key: 'extra', header: data.extraHeader, width: data.isTeam ? 30 : 12, center: true },
        { key: 'result', header: 'Результат', width: 28 },
        ...(showPoints(data) ? [{ key: 'points', header: 'Очки', width: 8, center: true }] : [])
    ];

    if (!data.groups.length) {
        addTable(wb.addWorksheet('Результаты'), { title: data.competition.Название, subtitle: 'Результаты еще не внесены', columns, rows: [] });
    }
    for (const group of data.groups) {
        addTable(wb.addWorksheet(sheetName(group.name, used)), {
            title: data.competition.Название,
            subtitle: subtitleOf(data, group.name),
            columns,
            rows: group.rows.map(r => ({ ...r, place: r.place ?? '—', points: formatPoints(r.points) }))
        });
    }

    return { buffer: await wb.xlsx.writeBuffer(), name: data.competition.Название };
};

const buildApplicationsXlsx = async (competitionId) => {
    const data = await loadCompetitionInfo(competitionId);
    const c = data.competition;
    const where = { id_Соревнования: c.id_Соревнования };
    const wb = newWorkbook();

    if (data.isTeam) {
        const apps = await Команда_в_соревновании.findAll({
            where,
            include: [{
                model: Команда,
                include: [
                    { model: Тренер, include: [{ model: Пользователь, attributes: USER_NAME }] },
                    {
                        model: Участник,
                        as: 'Участники',
                        attributes: ['id_Участника', 'Дата_рождения'],
                        through: { attributes: ['Роль_в_команде'], where: { Дата_ухода: null } }, // действующий состав
                        include: [{ model: Пользователь, attributes: USER_NAME }]
                    }
                ]
            }],
            order: [['Дата_заявки', 'ASC']]
        });

        addTable(wb.addWorksheet('Заявки команд'), {
            title: c.Название,
            subtitle: subtitleOf(data, 'Заявки команд'),
            columns: [
                { key: 'n', header: '№', width: 5, center: true },
                { key: 'team', header: 'Команда', width: 28 },
                { key: 'coach', header: 'Тренер', width: 32 },
                { key: 'members', header: 'Игроков', width: 10, center: true },
                { key: 'status', header: 'Статус заявки', width: 16 },
                { key: 'applied', header: 'Дата заявки', width: 18 }
            ],
            rows: apps.map((a, i) => ({
                n: i + 1,
                team: a.Команда?.Название,
                coach: fullName(a.Команда?.Тренер?.Пользователь) || '—',
                members: a.Команда?.Участники?.length || 0,
                status: a.Статус_заявки,
                applied: formatDateTime(a.Дата_заявки)
            }))
        });

        addTable(wb.addWorksheet('Составы'), {
            title: c.Название,
            subtitle: 'Действующие составы команд',
            columns: [
                { key: 'team', header: 'Команда', width: 28 },
                { key: 'name', header: 'Игрок', width: 36 },
                { key: 'role', header: 'Позиция', width: 18 },
                { key: 'birth', header: 'Дата рождения', width: 15, center: true },
                { key: 'status', header: 'Статус заявки команды', width: 22 }
            ],
            rows: apps.flatMap(a => (a.Команда?.Участники || []).map(p => ({
                team: a.Команда.Название,
                name: fullName(p.Пользователь),
                role: p.Состоит_в_команде?.Роль_в_команде || 'Игрок',
                birth: toExcelDate(p.Дата_рождения),
                status: a.Статус_заявки
            })))
        });
    } else {
        const apps = await Участник_в_соревновании.findAll({
            where,
            include: [
                { model: Участник, include: [{ model: Пользователь, attributes: [...USER_NAME, 'Email'] }] },
                { model: Категория, attributes: ['Название'] }
            ],
            order: [['Дата_заявки', 'ASC']]
        });

        addTable(wb.addWorksheet('Заявки'), {
            title: c.Название,
            subtitle: subtitleOf(data, 'Заявки участников'),
            columns: [
                { key: 'n', header: '№', width: 5, center: true },
                { key: 'name', header: 'ФИО', width: 34 },
                { key: 'gender', header: 'Пол', width: 10 },
                { key: 'birth', header: 'Дата рождения', width: 15, center: true },
                { key: 'age', header: 'Возраст на день соревнования', width: 14, center: true },
                { key: 'weight', header: 'Вес, кг', width: 9, center: true },
                { key: 'rank', header: 'Разряд', width: 12 },
                { key: 'disability', header: 'Инвалидность', width: 14 },
                { key: 'category', header: 'Категория', width: 24 },
                { key: 'status', header: 'Статус заявки', width: 15 },
                { key: 'applied', header: 'Дата заявки', width: 18 },
                { key: 'email', header: 'Email', width: 26 }
            ],
            rows: apps.map((a, i) => {
                const p = a.Участник;
                return {
                    n: i + 1,
                    name: fullName(p?.Пользователь),
                    gender: p?.Пол || '',
                    birth: toExcelDate(p?.Дата_рождения),
                    age: ageOn(p?.Дата_рождения, c.Дата_проведения) ?? p?.Возраст ?? '',
                    weight: p?.Вес ?? '',
                    rank: p?.Спортивный_разряд || '',
                    disability: p?.Группа_инвалидности || '',
                    category: a.Категория?.Название || '—',
                    status: a.Статус_заявки,
                    applied: formatDateTime(a.Дата_заявки),
                    email: p?.Пользователь?.Email || ''
                };
            })
        });
    }

    return { buffer: await wb.xlsx.writeBuffer(), name: c.Название };
};

module.exports = { buildProtocolPdf, buildDiplomaPdf, buildResultsXlsx, buildApplicationsXlsx, safeFileName };
