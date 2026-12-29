const path = require('path');
const os = require('os');
const fs = require('fs');
const { execFileSync } = require('child_process');
const pool = require('../db/pool');
const callTypeService = require('./callTypeService');

const TEMPLATE_PATH = path.join(
    __dirname,
    '..',
    '..',
    'data',
    'templates',
    'daily_statement.xls'
);
const SCRIPT_PATH = path.join(__dirname, '..', '..', 'scripts', 'fill_daily_statement.py');

const pad = (n) => (n < 10 ? '0' : '') + n;

// Карточка вызова показывает даты/времена в локальном часовом поясе (UTC+3, ЛНР).
// postgres возвращает timestamptz как JS Date (UTC-мгновение). Чтобы вывести то же,
// что показывает карточка, сдвигаем на +3 ч и берём UTC-составляющие сдвинутой даты.
const OFFSET_MS = 3 * 3600 * 1000;

const toLocal = (ts) => (ts ? new Date(ts.getTime() + OFFSET_MS) : null);

const fmtDate = (d) =>
    d
        ? `${pad(d.getUTCDate())}.${pad(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`
        : '';

const fmtTime = (d) => (d ? `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` : '');

const fmtDateTime = (d) => (d ? `${fmtDate(d)} ${fmtTime(d)}` : '');

// «YYYY-MM-DD» → граница (UTC) начала дня или дня, следующего за указанным (end)
const isoBoundary = (iso, end = false) => {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + (end ? 1 : 0), 0, 0, 0) - OFFSET_MS);
};

// ============================================================
// ЗАГРУЗКА ДАННЫХ
// ============================================================
const loadCalls = async (startUtc, endUtc) => {
    const res = await pool.query(
        `SELECT c.id, c.message_received_at, c.address, c.object_name, c.description,
                c.type, c.not_accounted_fire,
                c.localization_at, c.fire_eliminated_at, c.fire_extinguishing_means,
                c.gdzs_used, c.gdzs_units
         FROM calls c
         WHERE c.closed_at >= $1 AND c.closed_at < $2
           AND c.status <> 'deleted'
         ORDER BY c.message_received_at ASC`,
        [startUtc, endUtc]
    );
    return res.rows;
};

// Тип техники по вызову: { short_name: количество }
const loadUnitTypeCounts = async (callIds) => {
    if (!callIds.length) return {};
    const res = await pool.query(
        `SELECT cu.call_id, t.short_name
         FROM call_units cu
         JOIN units u ON cu.unit_id = u.id
         LEFT JOIN unit_types t ON u.type_id = t.id
         WHERE cu.call_id = ANY($1::uuid[])`,
        [callIds]
    );
    const byCall = {};
    for (const r of res.rows) {
        const name = String(r.short_name || '').trim();
        if (!name) continue;
        if (!byCall[r.call_id]) byCall[r.call_id] = {};
        byCall[r.call_id][name] = (byCall[r.call_id][name] || 0) + 1;
    }
    return byCall;
};

// Подразделения привлечённой техники по вызову: [название] без повторов,
// в порядке номеров (18 ПСЧ, 2 ПСЧ и т.д. — числовое сравнение).
const loadUnitDepartments = async (callIds) => {
    if (!callIds.length) return {};
    const res = await pool.query(
        `SELECT DISTINCT cu.call_id, d.name
         FROM call_units cu
         JOIN units u ON cu.unit_id = u.id
         JOIN departments d ON u.department_id = d.id
         WHERE cu.call_id = ANY($1::uuid[])`,
        [callIds]
    );
    const byCall = {};
    for (const r of res.rows) {
        const name = String(r.name || '').trim();
        if (!name) continue;
        if (!byCall[r.call_id]) byCall[r.call_id] = [];
        byCall[r.call_id].push(name);
    }
    for (const key of Object.keys(byCall)) {
        byCall[key].sort((a, b) => a.localeCompare(b, 'ru', { numeric: true }));
    }
    return byCall;
};

// Средства пожаротушения: [{name, qty, text}] → список строк
const formatMeansLines = (means) => {
    const rows = Array.isArray(means) ? means : [];
    const out = [];
    for (const m of rows) {
        const name = String(m.name || '').trim();
        if (name === 'Иные') {
            const t = String(m.text || '').trim();
            if (t) out.push(t);
        } else if (name) {
            const qty = m.qty;
            out.push(qty == null || qty === '' ? name : `${name} - ${qty}`);
        }
    }
    return out;
};

// Звенья ГДЗС: каждое звено — отдельная строка «ГДЗС:<подразделение> <чел>/<мин>»
// (например «ГДЗС:18 ПСЧ 5/40»). Подразделение — свободный текст, может быть пустым.
const formatGdzsLines = (gdzsUsed, gdzsUnits) => {
    if (!gdzsUsed) return [];
    const rows = Array.isArray(gdzsUnits) ? gdzsUnits : [];
    const out = [];
    for (const r of rows) {
        const subdivision = String(r?.subdivision || '').trim();
        const people = Number(r?.people) || 0;
        const minutes = Number(r?.minutes) || 0;
        out.push(`ГДЗС:${subdivision ? subdivision + ' ' : ''}${people}/${minutes}`);
    }
    return out;
};

// Колонка F: средства тушения + задействованные типы техники «АЦ:4»
// + звенья ГДЗС «ГДЗС:18 ПСЧ 5/40» (каждое на строке)
const formatForces = (means, typeCounts, gdzsLines = []) => {
    const lines = formatMeansLines(means);
    const counts = typeCounts || {};
    Object.keys(counts)
        .sort((a, b) => counts[b] - counts[a] || a.localeCompare(b))
        .forEach((t) => lines.push(`${t}:${counts[t]}`));
    lines.push(...gdzsLines);
    return lines.join('\n');
};

// Порядок типов — как в справочнике; неизвестные — в конец
const typeOrder = (t, typeNames) => {
    const i = typeNames.indexOf(t);
    return i === -1 ? typeNames.length : i;
};

// Группировка вызовов. Каждый вызов попадает ровно в одну группу:
//   1) not_accounted_fire → «Пожаров, не подлежащих учету» (только сюда);
//   2) иначе              → группа по типу вызова (в т.ч. «ложные» типы).
const buildGroups = (calls, typeNames = []) => {
    const byType = new Map();
    const nonAccounted = [];

    for (const c of calls) {
        if (c.not_accounted_fire) {
            nonAccounted.push(c);
            continue;
        }
        const type = c.type || 'Без типа';
        if (!byType.has(type)) byType.set(type, []);
        byType.get(type).push(c);
    }

    const groups = [];
    [...byType.keys()]
        .sort((a, b) => typeOrder(a, typeNames) - typeOrder(b, typeNames) || String(a).localeCompare(String(b)))
        .forEach((type) => {
            const list = byType.get(type);
            groups.push({ title: `${type}: ${list.length}`, calls: list });
        });
    if (nonAccounted.length) {
        groups.push({
            title: `Пожаров, не подлежащих учету: ${nonAccounted.length}`,
            calls: nonAccounted,
        });
    }
    return groups;
};


// ============================================================
// ОСНОВНАЯ ФУНКЦИЯ: сбор данных и запуск python/xlwt
// ============================================================
const exportStatement = async ({ date, dolzhnost = '', zvanie = '', fio = '' }) => {
    const startUtc = isoBoundary(date);
    const endUtc = isoBoundary(date, true);

    const calls = await loadCalls(startUtc, endUtc);
    const callIds = calls.map((c) => c.id);
    const unitsByCall = await loadUnitTypeCounts(callIds);
    const departmentsByCall = await loadUnitDepartments(callIds);
    const typesData = await callTypeService.getAll();
    const typeNames = typesData.types.map((t) => t.name);

    const groups = buildGroups(calls, typeNames).map((g) => ({
        title: g.title,
        calls: g.calls.map((c, i) => {
            const local = toLocal(c.message_received_at);
            // Колонка D: место/адрес, объект, а в конце — подразделения
            // привлечённой техники (каждое с новой строки, без повторов).
            const addrObLines = [
                String(c.address || '').trim(),
                String(c.object_name || '').trim(),
                ...(departmentsByCall[c.id] || []),
            ].filter(Boolean);
            return {
                number: i + 1,
                date: fmtDate(local),
                time: fmtTime(local),
                addr_ob: addrObLines.join('\n'),
                description: c.description || '',
                forces: formatForces(
                    c.fire_extinguishing_means,
                    unitsByCall[c.id],
                    formatGdzsLines(c.gdzs_used, c.gdzs_units)
                ),
                localization: fmtDateTime(toLocal(c.localization_at)),
                liquidation: fmtDateTime(toLocal(c.fire_eliminated_at)),
            };
        }),
    }));

    const [yy, mm, dd] = date.split('-');
    const dateRu = `${dd}.${mm}.${yy}`;

    const stamp = `${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
    const dataPath = path.join(os.tmpdir(), `daily_statement_${stamp}.json`);
    const outPath = path.join(os.tmpdir(), `daily_statement_${stamp}.xls`);

    fs.writeFileSync(
        dataPath,
        JSON.stringify({
            date: dateRu,
            footer: { dolzhnost, zvanie, fio },
            groups,
        })
    );

    try {
        execFileSync('python', [SCRIPT_PATH, TEMPLATE_PATH, dataPath, outPath], {
            stdio: 'ignore',
        });
        const buffer = fs.readFileSync(outPath);
        const filename = `Суточная ведомость за ${dateRu}.xls`;
        return { buffer, filename, total: calls.length };
    } finally {
        if (fs.existsSync(dataPath)) fs.unlinkSync(dataPath);
        if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
    }
};

module.exports = { exportStatement };

