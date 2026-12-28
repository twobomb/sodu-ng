const pool = require('../db/pool');
const ExcelJS = require('exceljs');

// Карточка вызова показывает даты/времена в локальном часовом поясе (UTC+3, ЛНР).
const OFFSET_MS = 3 * 3600 * 1000;

const pad = (n) => (n < 10 ? '0' : '') + n;

const isoBoundary = (iso, end = false) => {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d + (end ? 1 : 0), 0, 0, 0) - OFFSET_MS);
};

const toLocal = (ts) => (ts ? new Date(ts.getTime() + OFFSET_MS) : null);

const fmtDate = (d) =>
    d ? `${pad(d.getUTCDate())}.${pad(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}` : '';
const fmtTime = (d) => (d ? `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` : '');
const fmtDateTime = (d) => (d ? `${fmtDate(d)} ${fmtTime(d)}` : '');

const DOT_DATE = (iso) => {
    const [y, m, d] = String(iso).split('-');
    return `${d}.${m}.${y}`;
};

// ============================================================
// ПОДРАЗДЕЛЕНИЯ, ДОСТУПНЫЕ ПОЛЬЗОВАТЕЛЮ (как в «Доступ» карточки вызова)
// ============================================================
const getAccessibleDepartments = async (user) => {
    const params = [];
    let where = '';
    if (!user.can_view_all) {
        const ids = user.department_ids || [];
        if (!ids.length) return [];
        params.push(ids);
        where = `WHERE d.id = ANY($1::uuid[])`;
    }
    const res = await pool.query(
        `SELECT d.id, d.name, d.parent_id, d.sort_order
         FROM departments d
         ${where}
         ORDER BY d.parent_id NULLS FIRST, d.sort_order ASC, d.name ASC`,
        params
    );
    return res.rows;
};

// Ограничение выборки подразделений: пользователь не может выйти за свой доступ
const resolveDepartmentFilter = (user, selected) => {
    const picked = [...new Set(
        (Array.isArray(selected) ? selected : []).filter((v) => typeof v === 'string' && v)
    )];
    if (user.can_view_all) return picked.length ? picked : null;
    const allowed = user.department_ids || [];
    if (!allowed.length) return [];
    if (!picked.length) return [...allowed];
    return picked.filter((id) => allowed.includes(id));
};

// ============================================================
// ВЫЗОВЫ С РТП ЗА ПЕРИОД (по дате закрытия вызова)
// ============================================================
const loadLeaders = async (startUtc, endUtc, departmentIds) => {
    const params = [startUtc, endUtc];
    let deptCond = '';
    if (Array.isArray(departmentIds)) {
        if (!departmentIds.length) return [];
        params.push(departmentIds);
        deptCond = `AND EXISTS (
            SELECT 1 FROM call_departments cd
            WHERE cd.call_id = c.id AND cd.department_id = ANY($3::uuid[])
        )`;
    }
    const res = await pool.query(
        `SELECT c.id, c.number, c.call_code, c.color, c.closed_at, c.address, c.type,
                btrim(coalesce(l->>'position', '')) AS position,
                btrim(coalesce(l->>'fio', '')) AS fio
         FROM calls c
         CROSS JOIN LATERAL jsonb_array_elements(
             CASE WHEN jsonb_typeof(c.fire_leaders) = 'array'
                  THEN c.fire_leaders ELSE '[]'::jsonb END
         ) AS l
         WHERE c.closed_at >= $1 AND c.closed_at < $2
           AND c.status <> 'deleted'
           ${deptCond}
         ORDER BY c.closed_at ASC, c.number ASC`,
        params
    );
    return res.rows;
};

// ============================================================
// ПОСТРОЕНИЕ ОТЧЁТА: группировка по должности РТП
// ============================================================
const buildGroups = (rows) => {
    const byPosition = new Map();
    for (const r of rows) {
        const position = r.position || 'Должность не указана';
        if (!byPosition.has(position)) {
            byPosition.set(position, { position, count: 0, calls: [] });
        }
        const group = byPosition.get(position);
        group.count += 1;
        group.calls.push({
            id: r.id,
            number: r.number,
            call_code: r.call_code,
            color: r.color,
            type: r.type || '',
            address: r.address || '',
            closed_at: fmtDateTime(toLocal(r.closed_at)),
            fio: r.fio || '',
        });
    }
    const groups = [...byPosition.values()].sort(
        (a, b) =>
            b.count - a.count ||
            a.position.localeCompare(b.position, 'ru', { numeric: true })
    );
    const callIds = new Set(rows.map((r) => r.id));
    return {
        groups,
        total_rtp: rows.length,
        total_calls: callIds.size,
    };
};

const computeReport = async ({ date_from, date_to, department_ids }, user) => {
    const startUtc = isoBoundary(date_from);
    const endUtc = isoBoundary(date_to, true);
    const deptFilter = resolveDepartmentFilter(user, department_ids);
    const rows = await loadLeaders(startUtc, endUtc, deptFilter);
    const result = buildGroups(rows);
    return {
        ...result,
        date_from,
        date_to,
        departments_filtered: Array.isArray(deptFilter),
    };
};

// ============================================================
// ВЫГРУЗКА В EXCEL
// ============================================================
const exportReport = async (params, user) => {
    const report = await computeReport(params, user);

    const wb = new ExcelJS.Workbook();
    wb.creator = 'СОДУ';
    wb.created = new Date();
    const ws = wb.addWorksheet('РТП');

    const period = params.date_from === params.date_to
        ? `за ${DOT_DATE(params.date_from)}`
        : `с ${DOT_DATE(params.date_from)} по ${DOT_DATE(params.date_to)}`;

    ws.mergeCells('A1:C1');
    ws.getCell('A1').value = 'Расчёт количества РТП';
    ws.getCell('A1').font = { bold: true, size: 14 };
    ws.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getRow(1).height = 24;

    ws.mergeCells('A2:C2');
    ws.getCell('A2').value = `Период (по дате закрытия вызова): ${period}`;
    ws.getCell('A2').alignment = { horizontal: 'left' };

    const border = {
        top: { style: 'thin' },
        bottom: { style: 'thin' },
        left: { style: 'thin' },
        right: { style: 'thin' },
    };

    const header = ws.getRow(4);
    header.values = ['№', 'Должность РТП', 'Количество'];
    header.font = { bold: true };
    header.alignment = { horizontal: 'center' };
    header.eachCell((cell) => {
        cell.border = border;
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    });

    let rowIdx = 5;
    report.groups.forEach((g, i) => {
        const row = ws.getRow(rowIdx++);
        row.values = [i + 1, g.position, g.count];
        row.getCell(1).alignment = { horizontal: 'center' };
        row.getCell(3).alignment = { horizontal: 'center' };
        row.eachCell((cell) => {
            cell.border = border;
        });
    });

    const totalRow = ws.getRow(rowIdx);
    totalRow.values = ['', 'Всего РТП', report.total_rtp];
    totalRow.font = { bold: true };
    totalRow.getCell(3).alignment = { horizontal: 'center' };
    totalRow.eachCell((cell) => {
        cell.border = border;
    });

    ws.columns = [
        { key: 'num', width: 6 },
        { key: 'position', width: 45 },
        { key: 'count', width: 14 },
    ];

    const buffer = Buffer.from(await wb.xlsx.writeBuffer());
    const filename = params.date_from === params.date_to
        ? `Расчёт количества РТП за ${DOT_DATE(params.date_from)}.xlsx`
        : `Расчёт количества РТП с ${DOT_DATE(params.date_from)} по ${DOT_DATE(params.date_to)}.xlsx`;

    return { buffer, filename, report };
};

module.exports = {
    getAccessibleDepartments,
    computeReport,
    exportReport,
};

