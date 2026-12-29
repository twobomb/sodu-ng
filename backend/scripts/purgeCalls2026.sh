#!/bin/bash
# Очистка вызовов за год на продакшене (Ubuntu). Один скрипт:
#   без параметров — ПРОВЕРКА (только показывает количество, ничего не меняет);
#   с флагом --yes — БОЕВОЙ запуск: останавливает PM2-приложение sodu-backend,
#     делает полный pg_dump БД, удаляет вызовы за YEAR (по умолчанию 2026)
#     скриптом purgeCallsByYear.js с JSON-бэкапом удаляемых строк,
#     делает VACUUM (FULL, ANALYZE) calls, запускает sodu-backend обратно
#     и ждёт /api/health. При любой ошибке сервер будет запущен обратно (trap EXIT).
#
# Проверка: bash /opt/sodu/sodu-ng/backend/scripts/purgeCalls2026.sh
# Боевой:   bash /opt/sodu/sodu-ng/backend/scripts/purgeCalls2026.sh --yes
#           bash /opt/sodu/sodu-ng/backend/scripts/purgeCalls2026.sh --year=2026 --yes

set -euo pipefail

BACKEND_DIR="/opt/sodu/sodu-ng/backend"
APP_NAME="sodu-backend"
YEAR="2026"
DO_PURGE=0

for arg in "$@"; do
    case "$arg" in
        --yes) DO_PURGE=1 ;;
        --year=*) YEAR="${arg#--year=}" ;;
        [0-9][0-9][0-9][0-9]) YEAR="$arg" ;; # обратная совместимость: скрипт 2026
        -h|--help)
            echo "Использование: $0 [--yes] [--year=2026]"
            echo "  без --yes — только проверка (предпросмотр), данные не меняются"
            echo "  --yes      — боевая очистка: стоп сервера, бэкап, удаление, запуск"
            exit 0
            ;;
        *)
            echo "ОШИБКА: неизвестный параметр: $arg (см. --help)" >&2
            exit 2
            ;;
    esac
done

if ! [[ "$YEAR" =~ ^[0-9]{4}$ ]] || [ "$YEAR" -lt 2000 ] || [ "$YEAR" -gt 2100 ]; then
    echo "ОШИБКА: год должен быть от 2000 до 2100 (получено: $YEAR)" >&2
    exit 2
fi

cd "$BACKEND_DIR"

# Без --yes — только предпросмотр, сервер не трогаем, бэкапы/логи не создаём
if [ "$DO_PURGE" != "1" ]; then
    echo "=== РЕЖИМ ПРОВЕРКИ: данные не изменяются. Для удаления добавьте --yes ==="
    exec node scripts/purgeCallsByYear.js --year="$YEAR"
fi

STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP_DIR="/home/sodu/backups/purge-${YEAR}"
LOG_DIR="/home/sodu/purge-logs"
LOG_FILE="${LOG_DIR}/purge-${YEAR}-${STAMP}.log"

mkdir -p "$BACKUP_DIR" "$LOG_DIR"

log() { echo "[$(date '+%F %T')] $*"; }

exec > >(tee -a "$LOG_FILE") 2>&1


# Безопасно читаем значения из .env (без source, чтобы не было подстановок shell)
DATABASE_URL="$(grep -E '^DATABASE_URL=' .env | head -n1 | cut -d= -f2- | tr -d '\r')"
PORT="$(grep -E '^PORT=' .env | head -n1 | cut -d= -f2- | tr -d '\r')"

if [ -z "$DATABASE_URL" ]; then
    log "ОШИБКА: DATABASE_URL не найден в ${BACKEND_DIR}/.env"
    exit 1
fi
if [ -z "$PORT" ]; then
    log "ОШИБКА: PORT не найден в ${BACKEND_DIR}/.env"
    exit 1
fi

STOPPED=0
STARTED=0

on_exit() {
    rc=$?
    trap - EXIT
    if [ "$STOPPED" = "1" ] && [ "$STARTED" = "0" ]; then
        log "Аварийный запуск ${APP_NAME} (ошибка на шаге очистки)..."
        pm2 start "$APP_NAME" >/dev/null 2>&1 || true
        STARTED=1
    fi
    log "=== Завершено, код ${rc}. Лог: ${LOG_FILE} ==="
    exit "$rc"
}
trap on_exit EXIT

# Защита от параллельного запуска
exec 9>"${LOG_DIR}/.purge-${YEAR}.lock"
if ! flock -n 9; then
    log "ОШИБКА: очистка за ${YEAR} уже выполняется (lock занят)"
    exit 1
fi

log "=== Очистка вызовов за ${YEAR}: старт ==="

if ! pm2 describe "$APP_NAME" >/dev/null 2>&1; then
    log "ОШИБКА: приложение ${APP_NAME} не найдено в PM2"
    exit 1
fi

# 1. Остановка сервера
log "Останавливаю ${APP_NAME}..."
STOPPED=1
pm2 stop "$APP_NAME"
sleep 2
if pm2 pid "$APP_NAME" 2>/dev/null | grep -qE '^[1-9][0-9]*$'; then
    log "ОШИБКА: процесс ${APP_NAME} всё ещё запущен (pid $(pm2 pid "$APP_NAME"))"
    exit 1
fi
log "${APP_NAME} остановлен."

# 2. Полный дамп БД
DB_BACKUP="${BACKUP_DIR}/sodu_before_purge_${YEAR}_${STAMP}.dump"
log "Делаю pg_dump БД в ${DB_BACKUP}..."
pg_dump "$DATABASE_URL" -Fc -f "$DB_BACKUP"
if [ ! -s "$DB_BACKUP" ]; then
    log "ОШИБКА: дамп БД пустой или не создан — очистка отменена"
    exit 1
fi
log "Дамп БД готов: $(du -h "$DB_BACKUP" | cut -f1)"

# 3. Удаление вызовов за год (+ JSON-копия удаляемых строк)
JSON_BACKUP="${BACKUP_DIR}/calls_${YEAR}_${STAMP}.json"
log "Запускаю удаление вызовов за ${YEAR}..."
node scripts/purgeCallsByYear.js --year="$YEAR" --yes --backup="$JSON_BACKUP"
if [ ! -s "$JSON_BACKUP" ]; then
    log "ВНИМАНИЕ: JSON-копия не создана (возможно, нечего было удалять)"
fi

# 4. Освобождение места и обновление статистики
log "VACUUM (FULL, ANALYZE) calls..."
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -c "VACUUM (FULL, ANALYZE) calls;" >/dev/null

# 5. Запуск сервера
log "Запускаю ${APP_NAME}..."
pm2 start "$APP_NAME"
STARTED=1

# 6. Проверка health
HEALTH_OK=0
for _ in $(seq 1 30); do
    if curl -fsS "http://127.0.0.1:${PORT}/api/health" >/dev/null 2>&1; then
        HEALTH_OK=1
        break
    fi
    sleep 1
done
if [ "$HEALTH_OK" != "1" ]; then
    log "ВНИМАНИЕ: ${APP_NAME} запущен, но /api/health не ответил за 30 сек — проверьте pm2 logs ${APP_NAME}"
    exit 1
fi

log "Готово: вызовы за ${YEAR} удалены, ${APP_NAME} запущен, /api/health отвечает."
log "Бэкап БД:    ${DB_BACKUP}"
log "JSON-копия:  ${JSON_BACKUP}"
log "Лог:         ${LOG_FILE}"
