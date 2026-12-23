const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');

// Папка с загруженными файлами (в Docker — отдельный том)
const UPLOAD_ROOT = path.join(__dirname, 'uploads');
const FOLDERS = ['avatars', 'competitions'];
const MAX_SIZE_MB = 5;

for (const folder of FOLDERS) {
    fs.mkdirSync(path.join(UPLOAD_ROOT, folder), { recursive: true });
}

// Файл держим в памяти: тип проверяем по содержимому до записи на диск
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_SIZE_MB * 1024 * 1024, files: 1 }
});

// Принимает одно поле формы "image". Ошибки multer превращаем в понятный ответ 400
const singleImage = (req, res, next) => upload.single('image')(req, res, (err) => {
    if (!err) return next();
    const message = err.code === 'LIMIT_FILE_SIZE'
        ? `Файл больше ${MAX_SIZE_MB} МБ`
        : 'Не удалось загрузить файл';
    res.status(400).json({ error: message });
});

// Тип изображения по первым байтам файла (расширению и заголовкам браузера не доверяем)
const detectImageType = (buf) => {
    if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
    if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
    if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
    return null;
};

const badRequest = (message) => Object.assign(new Error(message), { status: 400 });

// Сохраняет изображение под случайным именем, возвращает путь вида "avatars/<uuid>.jpg"
const saveImage = async (file, folder) => {
    if (!file) throw badRequest('Выберите файл изображения');
    const ext = detectImageType(file.buffer);
    if (!ext) throw badRequest('Поддерживаются только изображения JPG, PNG и WebP');

    const name = `${crypto.randomUUID()}.${ext}`;
    await fs.promises.writeFile(path.join(UPLOAD_ROOT, folder, name), file.buffer);
    return `${folder}/${name}`;
};

// Удаляет файл по пути из БД. Путь проверяется, чтобы нельзя было выйти за пределы папки
const removeImage = async (relPath) => {
    if (!relPath) return;
    const [folder, name, ...rest] = String(relPath).split('/');
    if (rest.length || !FOLDERS.includes(folder) || !name || name !== path.basename(name)) return;
    await fs.promises.unlink(path.join(UPLOAD_ROOT, folder, name)).catch(() => {});
};

// Заменяет изображение у записи: новый файл -> БД -> удаление старого
const replaceImage = async (record, field, file, folder) => {
    const saved = await saveImage(file, folder);
    const old = record[field];
    try {
        await record.update({ [field]: saved });
    } catch (error) {
        await removeImage(saved); // БД не обновилась — новый файл не нужен
        throw error;
    }
    await removeImage(old);
    return saved;
};

const clearImage = async (record, field) => {
    const old = record[field];
    await record.update({ [field]: null });
    await removeImage(old);
};

module.exports = { UPLOAD_ROOT, singleImage, removeImage, replaceImage, clearImage };
