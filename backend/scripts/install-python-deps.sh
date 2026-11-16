#!/usr/bin/env bash
# ============================================================
# install-python-deps.sh
#
# Разовая установка Python-зависимостей для выгрузок в Excel:
#   - openpyxl        — .xlsx (журнал вызовов, ТПСГ)
#   - xlwt / xlrd     — .xls  (суточная ведомость)
#   - xlutils         — .xls  (строевая записка)
#
# Запуск на сервере (один раз; безопасно запускать повторно):
#   bash backend/scripts/install-python-deps.sh
#
# По умолчанию ставим в системный python3 — именно его использует
# backend (вызывает `python`). Если сервис работает в venv, укажите
# интерпретатор явно:
#   PYTHON_BIN=/opt/sodu/pyenv/bin/python bash backend/scripts/install-python-deps.sh
# ============================================================
set -u

PY="${PYTHON_BIN:-python3}"
MODULES="openpyxl xlwt xlrd xlutils"

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REQ_FILE="$SCRIPT_DIR/requirements.txt"

echo "=============================================="
echo " Установка Python-зависимостей для выгрузок"
echo "=============================================="

if ! command -v "$PY" >/dev/null 2>&1; then
  echo "ОШИБКА: интерпретатор '$PY' не найден."
  echo "Укажите нужный: PYTHON_BIN=/path/to/python $0"
  exit 1
fi

echo "Интерпретатор : $("$PY" -c 'import sys; print(sys.executable)')"
echo "Версия Python : $("$PY" --version 2>&1)"
echo

# sudo только если не root
if [ "$(id -u)" -eq 0 ]; then SUDO=""; else SUDO="sudo"; fi

# Есть ли отсутствующие модули (0 — да, 1 — всё на месте)
missing() {
  for m in $MODULES; do
    "$PY" -c "import $m" >/dev/null 2>&1 || return 0
  done
  return 1
}

if ! missing; then
  echo "Все зависимости уже установлены — ничего делать не нужно."
else
  echo "Найдены отсутствующие модули — устанавливаю."

  # 1) Системный пакетный менеджер (для системного python)
  if command -v apt-get >/dev/null 2>&1; then
    echo "-> apt-get: python3-openpyxl python3-xlwt python3-xlrd"
    $SUDO apt-get update -y || true
    $SUDO apt-get install -y python3-openpyxl python3-xlwt python3-xlrd || true
  elif command -v apk >/dev/null 2>&1; then
    echo "-> apk: py3-openpyxl py3-xlwt py3-xlrd"
    $SUDO apk add --no-cache py3-openpyxl py3-xlwt py3-xlrd || true
  fi

  # 2) Что не встало из пакетов — добираем через pip
  if missing; then
    echo "-> pip: доустанавливаю отсутствующие"

    if ! "$PY" -m pip --version >/dev/null 2>&1; then
      echo "-> pip не найден, ставлю python3-pip"
      if command -v apt-get >/dev/null 2>&1; then
        $SUDO apt-get install -y python3-pip || true
      fi
    fi

    if [ -f "$REQ_FILE" ]; then PIP_ARGS="-r $REQ_FILE"; else PIP_ARGS="$MODULES"; fi

    PIP_OK=0
    if "$PY" -m pip install --upgrade $PIP_ARGS; then
      PIP_OK=1
    else
      echo "-> обычная установка не удалась, пробую --break-system-packages (PEP 668)"
      if "$PY" -m pip install --break-system-packages --upgrade $PIP_ARGS; then
        PIP_OK=1
      fi
    fi

    if [ "$PIP_OK" -ne 1 ]; then
      echo
      echo "ВНИМАНИЕ: pip не смог установить пакеты."
      echo "Установите вручную, например:"
      echo "  pip3 install --break-system-packages -r backend/scripts/requirements.txt"
      echo "или создайте venv и укажите его через PYTHON_BIN."
    fi
  fi
fi

# --- Итоговая проверка ---
echo
echo "Проверка импортов:"
FAIL=0
for m in $MODULES; do
  if V=$("$PY" -c "import $m; print(getattr($m, '__version__', 'ok'))" 2>/dev/null); then
    echo "  [OK]  $m — $V"
  else
    echo "  [НЕТ] $m"
    FAIL=1
  fi
done

echo
if [ "$FAIL" -eq 0 ]; then
  echo "Готово. Перезапустите backend, чтобы изменения подхватились:"
  echo "  pm2 restart sodu-backend"
else
  echo "Часть зависимостей не установлена — выгрузки в Excel могут не работать."
  echo "Проверьте, что устанавливаете модули в тот же интерпретатор, который запускает backend"
  echo "(см. строку «Интерпретатор» выше)."
  exit 1
fi
