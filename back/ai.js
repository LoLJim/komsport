// Генерация текстов локальной моделью (llama.cpp server, только в разработке).
// Если LLM_URL не задан (например, в production) — функция считается недоступной
const LLM_URL = process.env.LLM_URL;

const httpError = (status, message) => Object.assign(new Error(message), { status });

const SYSTEM_PROMPT = [
    'Ты помогаешь организатору соревнований городского спорткомитета писать описания для сайта.',
    'Пиши по-русски, живо, но по делу.',
    'Используй только факты из запроса. Ничего не выдумывай: призы, спонсоров, имена, рекорды, даты и цены.',
    'Ответ — только текст описания из 2–3 предложений, без заголовков, списков, кавычек, эмодзи и markdown.'
].join(' ');

// Доступна ли модель: /health отвечает 200, когда модель скачана и загружена в память
const isAiAvailable = async () => {
    if (!LLM_URL) return false;
    try {
        const res = await fetch(`${LLM_URL}/health`, { signal: AbortSignal.timeout(2000) });
        return res.ok;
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

// task — что написать; facts — массив пар [название поля, значение]. Пустые значения пропускаются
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
        // OpenAI-совместимый интерфейс llama.cpp
        res = await fetch(`${LLM_URL}/v1/chat/completions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                messages: [
                    { role: 'system', content: SYSTEM_PROMPT },
                    { role: 'user', content: `${task}\n\nФакты:\n${factLines}` }
                ],
                temperature: 0.57,
                max_tokens: 220
            }),
            signal: AbortSignal.timeout(90000) // на процессоре ответ может занять десятки секунд
        });
    } catch (error) {
        throw httpError(504, error.name === 'TimeoutError'
            ? 'Модель не ответила за 90 секунд. Попробуйте еще раз.'
            : 'Сервис генерации недоступен');
    }

    if (!res.ok) throw httpError(502, `Ошибка сервиса генерации (${res.status})`);
    const data = await res.json();
    const text = cleanText(data.choices?.[0]?.message?.content);
    if (!text) throw httpError(502, 'Модель вернула пустой ответ, попробуйте еще раз');
    return text;
};

module.exports = { isAiAvailable, generateDescription };
