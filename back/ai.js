// Генерация текстов локальной моделью через Ollama (только в разработке).
// Если OLLAMA_URL не задан — функция считается недоступной
const OLLAMA_URL = process.env.OLLAMA_URL;
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'qwen2.5:1.5b';

const httpError = (status, message) => Object.assign(new Error(message), { status });

const SYSTEM_PROMPT = [
    'Ты помогаешь организатору соревнований городского спорткомитета писать описания для сайта.',
    'Пиши по-русски, живо, но по делу.',
    'Используй только факты из запроса. Ничего не выдумывай: призы, спонсоров, имена, рекорды, даты и цены.',
    'Ответ — только текст описания из 2–3 предложений, без заголовков, списков, кавычек, эмодзи и markdown.'
].join(' ');

// Доступна ли модель: сервис отвечает и модель скачана
const isAiAvailable = async () => {
    if (!OLLAMA_URL) return false;
    try {
        const res = await fetch(`${OLLAMA_URL}/api/tags`, { signal: AbortSignal.timeout(2000) });
        const data = await res.json();
        return (data.models || []).some(m => m.name === OLLAMA_MODEL || m.name === `${OLLAMA_MODEL}:latest`);
    } catch {
        return false;
    }
};

// Убирает то, что маленькие модели любят добавлять: markdown, кавычки, лишние пробелы
const cleanText = (text) => {
    let result = String(text || '')
        .replace(/[*#_`]/g, '')
        .replace(/^\s*(Описание|Ответ)\s*:\s*/i, '')
        .replace(/\s+/g, ' ')
        .trim()
        .replace(/^["«„]+|["»“]+$/g, '')
        .trim();
    // Не длиннее 600 символов, обрезаем по концу предложения
    if (result.length > 600) {
        const cut = result.slice(0, 600);
        const end = Math.max(cut.lastIndexOf('.'), cut.lastIndexOf('!'));
        result = end > 200 ? cut.slice(0, end + 1) : `${cut}…`;
    }
    return result;
};

// facts — массив пар [название поля, значение]. Пустые значения пропускаются
const generateDescription = async (task, facts) => {
    if (!(await isAiAvailable())) {
        throw httpError(503, 'Генерация недоступна: модель не запущена или еще скачивается');
    }

    const factLines = facts
        .filter(([, value]) => value !== null && value !== undefined && String(value).trim() !== '')
        .map(([label, value]) => `- ${label}: ${String(value).trim().slice(0, 150)}`)
        .join('\n');

    let res;
    try {
        res = await fetch(`${OLLAMA_URL}/api/generate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                model: OLLAMA_MODEL,
                system: SYSTEM_PROMPT,
                prompt: `${task}\n\nФакты:\n${factLines}`,
                stream: false,
                keep_alive: '30m', // модель остается в памяти — следующие запросы быстрее
                options: { temperature: 0.6, num_predict: 220 }
            }),
            signal: AbortSignal.timeout(90000) // первая загрузка модели на CPU может быть долгой
        });
    } catch (error) {
        throw httpError(504, error.name === 'TimeoutError'
            ? 'Модель не ответила за 90 секунд. Попробуйте еще раз: первый запрос загружает модель в память.'
            : 'Сервис генерации недоступен');
    }

    if (!res.ok) throw httpError(502, `Ошибка сервиса генерации (${res.status})`);
    const text = cleanText((await res.json()).response);
    if (!text) throw httpError(502, 'Модель вернула пустой ответ, попробуйте еще раз');
    return text;
};

module.exports = { isAiAvailable, generateDescription };
