#!/usr/bin/env bash
# =====================================================================
# Создание файла .env для production-запуска «Комспорт».
# Запуск из корня проекта: bash scripts/init-env.sh
# =====================================================================
set -euo pipefail

ENV_FILE=".env"

# ---------- Оформление ----------
bold() { printf '\033[1m%s\033[0m\n' "$*"; }
info() { printf '\033[36m%s\033[0m\n' "$*"; }
warn() { printf '\033[33m⚠ %s\033[0m\n' "$*"; }
fail() { printf '\033[31m✖ %s\033[0m\n' "$*" >&2; exit 1; }

# Запрос значения с подсказкой и значением по умолчанию: ask "Вопрос" "по умолчанию"
ask() {
    local prompt="$1" default="${2:-}" value
    if [ -n "$default" ]; then
        read -r -p "$prompt [$default]: " value
        echo "${value:-$default}"
    else
        read -r -p "$prompt: " value
        echo "$value"
    fi
}

# Скрытый ввод (пароли): ask_secret "Вопрос"
ask_secret() {
    local value
    read -r -s -p "$1: " value
    echo >&2
    echo "$value"
}

# Случайная строка из латиницы и цифр заданной длины
random_string() {
    local length="$1"
    if command -v openssl >/dev/null 2>&1; then
        openssl rand -base64 $((length * 2)) | tr -dc 'A-Za-z0-9' | head -c "$length"
    else
        tr -dc 'A-Za-z0-9' < /dev/urandom | head -c "$length"
    fi
}

# Значение в одинарных кавычках: Docker Compose не подставляет в него переменные ($)
quote() {
    case "$1" in
        *"'"*) fail "Значение не должно содержать одинарную кавычку: $1" ;;
    esac
    printf "'%s'" "$1"
}

# ---------- Проверки окружения ----------
[ -f "docker-compose.yml" ] || fail "Запустите скрипт из корня проекта (где лежит docker-compose.yml)"

if [ -f "$ENV_FILE" ]; then
    warn "Файл $ENV_FILE уже существует."
    warn "Если база уже создана, новый пароль БД НЕ подойдет к ней (PostgreSQL задает пароль только при первом запуске)."
    confirm=$(ask "Перезаписать? (да/нет)" "нет")
    [ "$confirm" = "да" ] || { info "Отменено, файл не изменен."; exit 0; }
    backup="$ENV_FILE.bak.$(date +%Y%m%d-%H%M%S)"
    cp "$ENV_FILE" "$backup"
    info "Старый файл сохранен: $backup"
fi

echo
bold "=== Настройка «Комспорт» ==="
echo

# ---------- Адрес сайта ----------
bold "1. Адрес сайта"
info "Домен должен указывать на IP этого сервера (A-запись в DNS)."
info "Для проверки на своем компьютере введите localhost."
while true; do
    DOMAIN=$(ask "Домен" "localhost")
    DOMAIN="${DOMAIN#http://}"; DOMAIN="${DOMAIN#https://}"; DOMAIN="${DOMAIN%%/*}"
    if [ "$DOMAIN" = "localhost" ] || [[ "$DOMAIN" =~ ^([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}$ ]] || [[ "$DOMAIN" =~ ^([а-яА-ЯёЁ0-9-]+\.)+(рф|РФ)$ ]]; then
        break
    fi
    warn "Некорректный домен: $DOMAIN"
done
echo

# ---------- База данных ----------
bold "2. База данных"
POSTGRES_USER=$(ask "Пользователь БД" "komsport")
[[ "$POSTGRES_USER" =~ ^[a-z_][a-z0-9_]*$ ]] || fail "Имя пользователя БД: латиница в нижнем регистре, цифры и _"
POSTGRES_DB=$(ask "Имя базы" "sports_db")
[[ "$POSTGRES_DB" =~ ^[a-z_][a-z0-9_]*$ ]] || fail "Имя базы: латиница в нижнем регистре, цифры и _"
POSTGRES_PASSWORD=$(random_string 32)
info "Пароль БД сгенерирован автоматически."
echo

# ---------- Сессии ----------
SESSION_SECRET=$(random_string 64)

# ---------- Почта ----------
bold "3. Почта для писем (подтверждение email, сброс пароля)"
info "Пример для Яндекса: smtp.yandex.ru, порт 465, пароль приложения из настроек Яндекс ID."
info "Оставьте сервер пустым, чтобы пропустить: ссылки из писем будут выводиться в лог бэкенда."
SMTP_HOST=$(ask "SMTP-сервер" "")
SMTP_PORT=""; SMTP_USER=""; SMTP_PASS=""; MAIL_FROM=""

if [ -n "$SMTP_HOST" ]; then
    while true; do
        SMTP_PORT=$(ask "Порт (465 — SSL, 587 — STARTTLS)" "465")
        [[ "$SMTP_PORT" =~ ^[0-9]+$ ]] && [ "$SMTP_PORT" -ge 1 ] && [ "$SMTP_PORT" -le 65535 ] && break
        warn "Порт — число от 1 до 65535"
    done
    while true; do
        SMTP_USER=$(ask "Почтовый ящик (логин SMTP)" "")
        [[ "$SMTP_USER" =~ ^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$ ]] && break
        warn "Введите адрес вида name@example.ru"
    done
    while true; do
        SMTP_PASS=$(ask_secret "Пароль приложения (ввод скрыт)")
        [ -n "$SMTP_PASS" ] && break
        warn "Пароль не может быть пустым"
    done
    # Большинство почтовых сервисов требуют, чтобы отправитель совпадал с ящиком
    MAIL_FROM="Комспорт <$SMTP_USER>"
fi
echo

# ---------- Часовой пояс ----------
bold "4. Часовой пояс для документов (протоколы, Excel)"
REPORT_TZ=$(ask "Часовой пояс" "Europe/Moscow")
echo

# ---------- Запись файла ----------
umask 077  # файл создается сразу с правами только для владельца
cat > "$ENV_FILE" <<EOF
# =====================================================================
# Настройки «Комспорт». Создано $(date '+%Y-%m-%d %H:%M') скриптом scripts/init-env.sh
# НЕ добавляйте этот файл в git
# =====================================================================

# ---------- Адрес сайта ----------
DOMAIN=$DOMAIN

# ---------- База данных ----------
# Пароль задается при ПЕРВОМ запуске PostgreSQL. Если поменять его здесь
# после создания базы, backend не сможет подключиться
POSTGRES_USER=$POSTGRES_USER
POSTGRES_PASSWORD=$POSTGRES_PASSWORD
POSTGRES_DB=$POSTGRES_DB

# ---------- Сессии ----------
# При смене ключа все пользователи будут разлогинены
SESSION_SECRET=$SESSION_SECRET

# ---------- Почта (пустой SMTP_HOST — письма не отправляются, ссылки в логе бэкенда) ----------
SMTP_HOST=$SMTP_HOST
SMTP_PORT=$SMTP_PORT
SMTP_USER=$SMTP_USER
SMTP_PASS=$(quote "$SMTP_PASS")
MAIL_FROM=$(quote "$MAIL_FROM")

# ---------- Документы ----------
REPORT_TZ=$REPORT_TZ
EOF
chmod 600 "$ENV_FILE"

# ---------- Проверка, что файл попадет в .gitignore ----------
if [ -f ".gitignore" ] && ! grep -qxE '\.env|/\.env' .gitignore; then
    echo ".env" >> .gitignore
    info "Строка .env добавлена в .gitignore"
elif [ ! -f ".gitignore" ]; then
    echo ".env" > .gitignore
    info "Создан .gitignore со строкой .env"
fi

# ---------- Итог ----------
echo
bold "✔ Файл $ENV_FILE создан (права 600)"
echo
echo "  Сайт:        https://$DOMAIN"
echo "  База:        $POSTGRES_DB (пользователь $POSTGRES_USER)"
if [ -n "$SMTP_HOST" ]; then
    echo "  Почта:       $SMTP_USER через $SMTP_HOST:$SMTP_PORT"
else
    echo "  Почта:       не настроена (ссылки из писем — в логе: docker compose logs backend)"
fi
echo "  Часовой пояс: $REPORT_TZ"
echo
bold "Дальше:"
echo "  docker compose up -d --build"
echo "  docker compose ps"
echo
warn "Сохраните копию .env в надежном месте: без пароля БД восстановить доступ к данным будет сложно."
