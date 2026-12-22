// Пересчёт нормализованных колонок SQLite-базы ФИАС
// (addrobj.name_lower и house.number_lower), по которым идёт поиск.
//
// Нужен после ручного редактирования fias_94.db: если добавили/переименовали
// улицу или дом, но не обновили *_lower, автодополнение эти строки не найдёт —
// поиск делает `WHERE name_lower LIKE ?`.
//
// Запуск из каталога backend (сервер лучше остановить, чтобы не было блокировок):
//   node scripts/fiasBackfillLower.js          # только строки, где значение пустое/NULL
//   node scripts/fiasBackfillLower.js --all    # пересчитать все строки (после правки названий)
//
// Путь к БД: переменная окружения ADDRESS_DB_PATH или backend/data/fias_94.db
const path = require('path');
const fs = require('fs');
const { normalize } = require('../src/utils/addressNormalize');

const DB_PATH = (() => {
    const p = process.env.ADDRESS_DB_PATH;
    return p ? path.resolve(p) : path.join(__dirname, '..', 'data', 'fias_94.db');
})();

const RECALC_ALL = process.argv.includes('--all');

function openDb() {
    if (!fs.existsSync(DB_PATH)) {
        console.error(`Файл БД не найден: ${DB_PATH}`);
        process.exit(1);
    }
    try {
        const { DatabaseSync } = require('node:sqlite');
        return { inst: new DatabaseSync(DB_PATH), name: 'node:sqlite' };
    } catch (_) {
        const Database = require('better-sqlite3');
        return { inst: new Database(DB_PATH, { fileMustExist: true }), name: 'better-sqlite3' };
    }
}

// Добавляет колонку и индекс, если их ещё нет (как автомиграция сервиса)
function ensureColumn(db, table, column) {
    const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
    if (cols.includes(column)) return false;
    console.log(`⚙  ${table}.${column} отсутствует — создаю...`);
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} TEXT`);
    db.exec(`CREATE INDEX IF NOT EXISTS idx_${table}_${column} ON ${table}(${column})`);
    return true;
}

// Заполняет targetColumn нормализованным значением sourceColumn
function backfill(db, table, keyColumn, sourceColumn, targetColumn) {
    const where = RECALC_ALL ? '' : `WHERE ${targetColumn} IS NULL OR ${targetColumn} = ''`;
    const rows = db
        .prepare(`SELECT ${keyColumn} AS key, ${sourceColumn} AS src, ${targetColumn} AS cur FROM ${table} ${where}`)
        .all();
    if (!rows.length) {
        console.log(`   ${table}: нечего обновлять`);
        return 0;
    }

    const upd = db.prepare(`UPDATE ${table} SET ${targetColumn} = ? WHERE ${keyColumn} = ?`);
    let changed = 0;
    for (const r of rows) {
        const next = normalize(r.src);
        if (next === (r.cur ?? '')) continue;
        upd.run(next, r.key);
        changed++;
    }
    console.log(`   ${table}: проверено ${rows.length}, обновлено ${changed}`);
    return changed;
}

(function main() {
    const { inst: db, name } = openDb();
    console.log(`База ФИАС: ${DB_PATH} (драйвер: ${name})`);
    console.log(RECALC_ALL ? 'Режим: пересчёт всех строк (--all)' : 'Режим: только пустые значения');

    let total = 0;
    try {
        ensureColumn(db, 'addrobj', 'name_lower');
        ensureColumn(db, 'house', 'number_lower');
        db.exec('BEGIN');
        try {
            total += backfill(db, 'addrobj', 'rowid', 'formalname', 'name_lower');
            total += backfill(db, 'house', 'id', 'number', 'number_lower');
            db.exec('COMMIT');
        } catch (err) {
            db.exec('ROLLBACK');
            throw err;
        }
        console.log(`Готово, обновлено строк: ${total}`);
    } finally {
        try { db.close?.(); } catch (_) { /* игнорируем */ }
    }
})();
