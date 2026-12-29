/* eslint-disable no-console */
/**
 * Полная очистка вызовов за указанный год (по умолчанию 2026).
 *
 * По умолчанию работает в режиме ПРЕДПРОСМОТРА: только показывает, сколько
 * вызовов и связанных записей будет удалено. Для удаления нужен флаг --yes.
 *
 * Запуск (из каталога backend, там же где .env):
 *   node scripts/purgeCallsByYear.js --year=2026                # предпросмотр
 *   node scripts/purgeCallsByYear.js --year=2026 --yes          # удалить
 *   node scripts/purgeCallsByYear.js --year=2026 --field=closed_at --yes
 *   node scripts/purgeCallsByYear.js --year=2026 --yes --backup=/tmp/calls-2026.json
 *
 * Параметры:
 *   --year=2026            год (по локальному времени UTC+3, как в карточке)
 *   --field=message_received_at|closed_at|created_at
 *                          по какому полю определять «вызов за год»
 *                          (по умолчанию message_received_at; если оно пустое —
 *                          берётся created_at; closed_at/created_at — строго по полю)
 *   --tz=+03:00            часовой пояс границ года (по умолчанию +03:00)
 *   --yes                  подтверждение удаления
 *   --backup=/path.json    сохранить удаляемые строки в JSON (осторожно с памятью)
 *   --delete-unit-history  также удалить связанные записи unit_status_history
 *                          (по умолчанию они сохраняются, call_id становится NULL)
 *
 * ПЕРЕД ЗАПУСКОМ НА ПРОДАКШЕНЕ ОБЯЗАТЕЛЬНО:
 *   1) сделайте резервную копию БД:  pg_dump ... > backup.sql
 *   2) включите режим ТО или остановите backend, чтобы никто не создавал вызовы;
 *   3) сначала запустите без --yes и проверьте количество.
 */

const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '..', '.env') });
const pool = require('../src/db/pool');

const args = Object.fromEntries(
    process.argv.slice(2).map((a) => {
        const m = a.match(/^--([^=]+)(?:=(.*))?$/);
        return m ? [m[1], m[2] === undefined ? true : m[2]] : [a, true];
    })
);

const year = Number(args.year || 2026);
const field = String(args.field || 'message_received_at');
const tz = String(args.tz || '+03:00');
const confirm = args.yes === true;
const backupPath = typeof args.backup === 'string' ? args.backup : '';
const deleteUnitHistory = args['delete-unit-history'] === true;

const FIELD_MAP = {
    message_received_at: 'c.message_received_at',
    closed_at: 'c.closed_at',
    created_at: 'c.created_at',
};

if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    console.error('Ошибка: --year должен быть годом от 2000 до 2100');
    process.exit(1);
}
if (!FIELD_MAP[field]) {
    console.error('Ошибка: --field должен быть message_received_at, closed_at или created_at');
    process.exit(1);
}
if (!/^[+-]\d{2}:\d{2}$/.test(tz)) {
    console.error('Ошибка: --tz должен быть в формате +03:00');
    process.exit(1);
}

const start = new Date(`${year}-01-01T00:00:00${tz}`);
const end = new Date(`${year + 1}-01-01T00:00:00${tz}`);
if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    console.error('Ошибка: не удалось вычислить границы года');
    process.exit(1);
}

// «Вызов за год»: по выбранному полю. Для message_received_at исторические
// записи без него относим по created_at; closed_at/created_at — строго по полю.
const timeExpr =
    field === 'message_received_at'
        ? `COALESCE(c.message_received_at, c.created_at)`
        : FIELD_MAP[field];
const whereSql = `${timeExpr} >= $1 AND ${timeExpr} < $2`;

const countRelated = async (client, table) => {
    const res = await client.query(
        `SELECT count(*)::int AS n FROM ${table} t
         JOIN calls c ON c.id = t.call_id
         WHERE ${whereSql}`,
        [start, end]
    );
    return res.rows[0].n;
};
(async () => {
    const client = await pool.connect();
    try {
        const total = await client.query(
            `SELECT count(*)::int AS n FROM calls c WHERE ${whereSql}`,
            [start, end]
        );
        const callsCount = total.rows[0].n;

        const byStatus = await client.query(
            `SELECT c.status, count(*)::int AS n
             FROM calls c WHERE ${whereSql}
             GROUP BY c.status ORDER BY n DESC`,
            [start, end]
        );

        const units = await countRelated(client, 'call_units');
        const events = await countRelated(client, 'call_events');
        const departments = await countRelated(client, 'call_departments');
        const history = await countRelated(client, 'call_history');
        const attachedUnits = await client.query(
            `SELECT count(*)::int AS n FROM units u
             JOIN calls c ON c.id = u.call_id
             WHERE ${whereSql}`,
            [start, end]
        );

        console.log('=== Очистка вызовов ===');
        console.log(`Год: ${year}, поле: ${field}, часовой пояс: ${tz}`);
        console.log(`Диапазон (UTC): ${start.toISOString()} — ${end.toISOString()}`);
        console.log(`Вызовов к удалению: ${callsCount}`);
        console.log(
            'По статусам:',
            byStatus.rows.map((r) => `${r.status}: ${r.n}`).join(', ') || '—'
        );
        console.log('Связанные записи:');
        console.log(`  call_units:       ${units}`);
        console.log(`  call_events:      ${events}`);
        console.log(`  call_departments: ${departments}`);
        console.log(`  call_history:     ${history}`);
        console.log(`  техника с call_id (будет отвязана): ${attachedUnits.rows[0].n}`);



        if (!callsCount) {
            console.log('Нечего удалять. Выход.');
            return;
        }

        if (!confirm) {
            console.log('\nЭто ПРЕДПРОСМОТР. Данные не изменены.');
            console.log('Для удаления повторите команду с флагом --yes.');
            return;
        }

        const activeCount = byStatus.rows
            .filter((r) => r.status !== 'closed' && r.status !== 'deleted')
            .reduce((sum, r) => sum + r.n, 0);
        if (activeCount > 0) {
            console.warn(
                `\nВНИМАНИЕ: среди вызовов за ${year} есть ${activeCount} незакрытых/неудалённых — они тоже будут удалены.`
            );
        }

        // Резервная копия удаляемых строк (JSON) — по желанию
        if (backupPath) {
            console.log(`\nСохраняю резервную копию в ${backupPath} ...`);
            const data = {};
            data.calls = (
                await client.query(`SELECT c.* FROM calls c WHERE ${whereSql}`, [start, end])
            ).rows;
            for (const table of ['call_units', 'call_events', 'call_departments', 'call_history']) {
                data[table] = (
                    await client.query(
                        `SELECT t.* FROM ${table} t JOIN calls c ON c.id = t.call_id WHERE ${whereSql}`,
                        [start, end]
                    )
                ).rows;
            }
            fs.writeFileSync(backupPath, JSON.stringify(data, null, 2), 'utf8');
            console.log('Резервная копия сохранена.');
        }

        await client.query('BEGIN');

        let deletedUnitHistory = 0;
        if (deleteUnitHistory) {
            const res = await client.query(
                `DELETE FROM unit_status_history ush
                 USING calls c
                 WHERE ush.call_id = c.id AND ${whereSql}`,
                [start, end]
            );
            deletedUnitHistory = res.rowCount;
        }

        const res = await client.query(`DELETE FROM calls c WHERE ${whereSql}`, [start, end]);

        if (res.rowCount !== callsCount) {
            throw new Error(
                `Удалено ${res.rowCount} из ${callsCount} вызовов — откатываю транзакцию`
            );
        }

        await client.query('COMMIT');
        await client.query('ANALYZE calls');

        console.log('\nГотово.');
        console.log(`Удалено вызовов: ${res.rowCount}`);
        console.log(`Удалено записей истории статусов техники: ${deletedUnitHistory}`);
        console.log('Связанные записи (составы, события, отделения, история) удалены каскадом;');
        console.log('у техники и истории статусов техники ссылка на вызов обнулена (SET NULL).');
        console.log('Совет: при необходимости выполните VACUUM (FULL) ANALYZE calls;');
    } catch (err) {
        try {
            await client.query('ROLLBACK');
        } catch {
            /* ignore */
        }
        console.error('Ошибка очистки:', err.message);
        process.exitCode = 1;
    } finally {
        client.release();
        await pool.end();
    }
})();
