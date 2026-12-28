import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import {
    useRtpReportDepartments,
    useRtpReportPreview,
    useExportRtpReport,
} from '../../hooks/useRtpReport';
import { toast } from 'sonner';
import { FileText, Download, Loader2, Search, CheckCheck, XCircle, AlertTriangle } from 'lucide-react';

// Вчерашний день в локальном часовом поясе (YYYY-MM-DD)
const yesterdayIso = () => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return d.toLocaleDateString('en-CA');
};

// ------------------------------------------------------------
// Страница «Расчёт количества РТП»
// ------------------------------------------------------------
const RtpReportPage = () => {
    const deptsQuery = useRtpReportDepartments();
    const exportMut = useExportRtpReport();

    // Режим: 'single' — конкретная дата, 'range' — диапазон
    const [mode, setMode] = useState('single');
    const [date, setDate] = useState(yesterdayIso);
    const [dateFrom, setDateFrom] = useState(yesterdayIso);
    const [dateTo, setDateTo] = useState(yesterdayIso);

    // null = выбраны все доступные подразделения; массив — явный выбор
    const [selectedDepts, setSelectedDepts] = useState(null);
    const [deptQuery, setDeptQuery] = useState('');
    // Группа, для которой открыт список вызовов
    const [openGroup, setOpenGroup] = useState(null);

    const flatDepts = useMemo(() => {
        const arr = Array.isArray(deptsQuery.data)
            ? deptsQuery.data
            : deptsQuery.data?.data || [];
        const ids = new Set(arr.map((d) => d.id));
        const byParent = new Map();
        const roots = [];
        for (const d of arr) {
            if (d.parent_id && ids.has(d.parent_id)) {
                if (!byParent.has(d.parent_id)) byParent.set(d.parent_id, []);
                byParent.get(d.parent_id).push(d);
            } else {
                roots.push(d);
            }
        }
        const sort = (list) =>
            [...list].sort(
                (a, b) =>
                    (a.sort_order ?? 0) - (b.sort_order ?? 0) ||
                    String(a.name || '').localeCompare(String(b.name || ''), 'ru')
            );
        const out = [];
        const walk = (list, depth) => {
            sort(list).forEach((n) => {
                out.push({ ...n, depth });
                walk(byParent.get(n.id) || [], depth + 1);
            });
        };
        walk(roots, 0);
        return out;
    }, [deptsQuery.data]);

    const filteredDepts = useMemo(() => {
        if (!deptQuery.trim()) return flatDepts;
        const q = deptQuery.toLowerCase();
        return flatDepts.filter((d) => String(d.name || '').toLowerCase().includes(q));
    }, [flatDepts, deptQuery]);

    const isChecked = (id) =>
        selectedDepts === null || selectedDepts.includes(id);
    const explicitEmpty = Array.isArray(selectedDepts) && selectedDepts.length === 0;

    const toggleDept = (id) => {
        setSelectedDepts((prev) => {
            const base = prev === null ? flatDepts.map((d) => d.id) : prev;
            return base.includes(id)
                ? base.filter((x) => x !== id)
                : [...base, id];
        });
    };

    const from = mode === 'single' ? date : dateFrom;
    const to = mode === 'single' ? date : dateTo;
    const periodValid = !!from && !!to && to >= from;

    const departmentIds = useMemo(
        () => (selectedDepts === null ? [] : selectedDepts),
        [selectedDepts]
    );

    const previewQuery = useRtpReportPreview({
        date_from: periodValid ? from : '',
        date_to: periodValid ? to : '',
        department_ids: departmentIds,
        enabled: periodValid && !explicitEmpty,
    });

    const report = previewQuery.data;
    const groups = Array.isArray(report?.groups) ? report.groups : [];

    const handleExport = async () => {
        if (!periodValid) {
            toast.error('Укажите период');
            return;
        }
        if (explicitEmpty) {
            toast.error('Выберите хотя бы одно подразделение');
            return;
        }
        try {
            const res = await exportMut.mutateAsync({
                date_from: from,
                date_to: to,
                department_ids: departmentIds,
            });
            const { base64, filename } = res.data;
            const binary = atob(base64);
            const bytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
            const blob = new Blob([bytes], {
                type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filename || 'Расчёт количества РТП.xlsx';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            toast.success('Файл сформирован');
        } catch (e) {
            toast.error(e?.response?.data?.error || 'Не удалось сформировать выгрузку');
        }
    };

    return (
        <div className="space-y-4">
            <div>
                <h1 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
                    <FileText className="h-6 w-6 text-orange-500" />
                    Расчёт количества РТП
                </h1>
                <p className="text-sm text-slate-400">
                    Количество РТП с группировкой по должности. Вызовы выбираются по полю
                    «Дата закрытия вызова».
                </p>
            </div>

            {/* Выбор периода (как в «Выгрузке журнала вызовов») */}
            <div className="rounded-xl border border-slate-200 bg-white shadow-[3px_5px_11px_1px_#0000002e] p-4">
                <Label className="text-sm font-medium text-slate-700">Период</Label>
                <div className="flex items-center gap-2 mt-1">
                    <Button
                        variant={mode === 'single' ? 'default' : 'outline'}
                        type="button"
                        onClick={() => setMode('single')}
                        className="rounded-lg"
                    >
                        Конкретная дата
                    </Button>
                    <Button
                        variant={mode === 'range' ? 'default' : 'outline'}
                        type="button"
                        onClick={() => setMode('range')}
                        className="rounded-lg"
                    >
                        По диапазону дат
                    </Button>
                </div>
                <p className="text-xs text-slate-400 mt-1">По умолчанию выбран вчерашний день</p>

                {mode === 'single' ? (
                    <div className="space-y-2 mt-3">
                        <Label htmlFor="rtp-date">Дата</Label>
                        <Input
                            id="rtp-date"
                            type="date"
                            value={date}
                            onChange={(e) => setDate(e.target.value)}
                            className="rounded-lg"
                        />
                    </div>
                ) : (
                    <div className="grid gap-3 sm:grid-cols-2 mt-3">
                        <div className="space-y-2">
                            <Label htmlFor="rtp-from">Начиная с</Label>
                            <Input
                                id="rtp-from"
                                type="date"
                                value={dateFrom}
                                max={dateTo || undefined}
                                onChange={(e) => setDateFrom(e.target.value)}
                                className="rounded-lg"
                            />
                        </div>
                        <div className="space-y-2">
                            <Label htmlFor="rtp-to">По дату</Label>
                            <Input
                                id="rtp-to"
                                type="date"
                                value={dateTo}
                                min={dateFrom || undefined}
                                onChange={(e) => setDateTo(e.target.value)}
                                className="rounded-lg"
                            />
                        </div>
                    </div>
                )}
                {!periodValid && (
                    <p className="text-xs text-red-600 mt-2">
                        Дата «по» не может быть раньше даты «с»
                    </p>
                )}
            </div>

            {/* Подразделения (как в «Доступ» карточки вызова) */}
            <div className="rounded-xl border border-slate-200 bg-white shadow-[3px_5px_11px_1px_#0000002e] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <Label className="text-sm font-medium text-slate-700">Подразделения</Label>
                        <p className="text-xs text-slate-400">
                            Показаны только доступные вам подразделения. По умолчанию выбраны все.
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        <Button type="button" variant="outline" size="sm" onClick={() => setSelectedDepts(null)} className="rounded-lg">
                            <CheckCheck className="h-4 w-4 mr-1.5" />
                            Выбрать все
                        </Button>
                        <Button type="button" variant="outline" size="sm" onClick={() => setSelectedDepts([])} className="rounded-lg">
                            <XCircle className="h-4 w-4 mr-1.5" />
                            Снять все
                        </Button>
                    </div>
                </div>

                <div className="relative mt-3">
                    <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <Input
                        value={deptQuery}
                        onChange={(e) => setDeptQuery(e.target.value)}
                        placeholder="Поиск подразделения..."
                        className="rounded-lg pl-9"
                    />
                </div>

                {deptsQuery.isLoading ? (
                    <div className="py-6 flex items-center justify-center gap-2 text-slate-400">
                        <Loader2 className="h-5 w-5 animate-spin" /> Загрузка...
                    </div>
                ) : (
                    <div className="mt-2 max-h-72 overflow-auto rounded-lg border border-slate-200">
                        {filteredDepts.length === 0 && (
                            <p className="text-sm text-slate-400 px-3 py-3">Нет доступных подразделений</p>
                        )}
                        {filteredDepts.map((d) => (
                            <label key={d.id} className="flex items-center gap-2 px-3 py-2 cursor-pointer hover:bg-slate-50">
                                <input
                                    type="checkbox"
                                    checked={isChecked(d.id)}
                                    onChange={() => toggleDept(d.id)}
                                    className="h-4 w-4 accent-orange-600"
                                />
                                <span
                                    className="text-sm text-slate-700 flex-1"
                                    style={{ paddingLeft: d.depth ? d.depth * 16 : 0 }}
                                >
                                    {d.name}
                                </span>
                            </label>
                        ))}
                    </div>
                )}
                {explicitEmpty && (
                    <p className="text-xs text-red-600 mt-2">Выберите хотя бы одно подразделение</p>
                )}
            </div>

            {/* Предпросмотр и выгрузка */}
            <div className="rounded-xl border border-slate-200 bg-white shadow-[3px_5px_11px_1px_#0000002e] p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <h2 className="text-base font-semibold text-slate-700">Предпросмотр</h2>
                        {report && (
                            <p className="text-xs text-slate-400">
                                Вызовов: {report.total_calls ?? 0} · Записей РТП: {report.total_rtp ?? 0}
                            </p>
                        )}
                    </div>
                    <Button
                        onClick={handleExport}
                        disabled={exportMut.isPending || explicitEmpty}
                        className="rounded-lg bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700"
                    >
                        {exportMut.isPending ? (
                            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        ) : (
                            <Download className="h-4 w-4 mr-2" />
                        )}
                        {exportMut.isPending ? 'Формирование...' : 'Выгрузить в Excel'}
                    </Button>
                </div>

                {previewQuery.isLoading ? (
                    <div className="py-10 flex items-center justify-center gap-2 text-slate-400">
                        <Loader2 className="h-5 w-5 animate-spin" /> Построение отчёта...
                    </div>
                ) : previewQuery.isError ? (
                    <p className="py-6 text-sm text-red-600">
                        {previewQuery.error?.response?.data?.error || 'Не удалось построить отчёт'}
                    </p>
                ) : groups.length === 0 ? (
                    <p className="py-8 text-sm text-slate-400">За выбранный период РТП не найдены</p>
                ) : (
                    <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="bg-slate-50 text-slate-600">
                                    <th className="px-3 py-2 text-left text-xs">Должность РТП</th>
                                    <th className="px-3 py-2 text-center text-xs w-32">Количество</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                                {groups.map((g) => (
                                    <tr
                                        key={g.position}
                                        onClick={() => setOpenGroup(g)}
                                        className="group cursor-pointer hover:bg-orange-50 transition-colors"
                                        title="Показать вызовы"
                                    >
                                        <td className="px-3 py-2 text-slate-800 group-hover:text-orange-600 group-hover:underline underline-offset-2">
                                            {g.position}
                                        </td>
                                        <td className="px-3 py-2 text-center font-semibold text-slate-800 tabular-nums">
                                            {g.count}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                            <tfoot>
                                <tr className="bg-slate-100 font-semibold text-slate-800">
                                    <td className="px-3 py-2">Всего</td>
                                    <td className="px-3 py-2 text-center tabular-nums">{report?.total_rtp ?? 0}</td>
                                </tr>
                            </tfoot>
                        </table>
                    </div>
                )}
                {groups.length > 0 && (
                    <p className="mt-2 flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-100 px-2.5 py-1.5 text-xs font-medium text-amber-800">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                        Нажмите на должность, чтобы открыть список вызовов со ссылками на карточки.
                    </p>
                )}
            </div>

            {/* Вызовы выбранной должности */}
            <Dialog open={!!openGroup} onOpenChange={(o) => { if (!o) setOpenGroup(null); }}>
                <DialogContent className="sm:max-w-xl rounded-2xl">
                    <DialogHeader>
                        <DialogTitle className="text-lg">{openGroup?.position}</DialogTitle>
                    </DialogHeader>
                    <p className="text-xs text-slate-500">
                        Записей РТП в подсчёте: {openGroup?.count ?? 0}. Нажмите на вызов, чтобы
                        открыть его карточку.
                    </p>
                    <div className="max-h-80 overflow-auto divide-y divide-slate-100">
                        {(openGroup?.calls || []).map((c, i) => (
                            <div key={`${c.id}-${i}`} className="py-2">
                                <Link
                                    to={`/calls/${c.id}`}
                                    onClick={() => setOpenGroup(null)}
                                    className="text-sm font-medium text-orange-600 hover:underline"
                                >
                                    {c.call_code ? `Вызов ${c.call_code}` : `Вызов № ${c.number}`}
                                </Link>
                                <div className="text-xs text-slate-500">
                                    {[c.type, c.address, c.closed_at && `закрыт: ${c.closed_at}`,
                                        c.fio && `РТП: ${c.fio}`]
                                        .filter(Boolean)
                                        .join(' · ')}
                                </div>
                            </div>
                        ))}
                    </div>
                </DialogContent>
            </Dialog>
        </div>
    );
};

export default RtpReportPage;
