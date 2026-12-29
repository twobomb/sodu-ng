import { useState, useMemo, useEffect } from 'react';
import { Loader2, ChevronDown, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
} from '@/components/ui/dialog';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { getUnitRepairs } from '../../api/units';
import { serverNowLocalInput } from '../../lib/serverTime';

const todayIso = () => serverNowLocalInput().slice(0, 10);

const callLabel = (c) => {
    const parts = [];
    if (c.type) parts.push(c.type);
    if (c.address) parts.push(c.address);
    if (c.municipality_name) parts.push(c.municipality_name);
    return parts.join(' · ') || '';
};

// Собственный селект вызова с поиском и возможностью сбросить («Не выбрано»).
// Рендерится внутри диалога (не через portal), поэтому всегда кликабелен.
const InlineCallSelect = ({ options, value, onChange, disabled }) => {
    const [open, setOpen] = useState(false);
    const [q, setQ] = useState('');
    const selected = options.find((o) => o.value === value) || null;

    const filtered = useMemo(() => {
        if (!q.trim()) return options;
        const s = q.toLowerCase();
        return options.filter((o) => (o.label || '').toLowerCase().includes(s) || (o.search || '').toLowerCase().includes(s));
    }, [options, q]);

    return (
        <div className="relative">
            <button
                type="button"
                disabled={disabled}
                onClick={() => setOpen(!open)}
                className={`w-full text-left rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
                <span className={`flex items-center gap-2 min-w-0 ${selected ? 'text-slate-700' : 'text-slate-400'}`}>
                    {selected && selected.color ? (
                        <span
                            className="inline-block h-3 w-3 shrink-0 rounded-sm border border-slate-300"
                            style={{ backgroundColor: selected.color }}
                        />
                    ) : null}
                    {selected && selected.code ? (
                        <span className="shrink-0 text-slate-400">{selected.code}</span>
                    ) : null}
                    <span className={`whitespace-normal break-words line-clamp-2 min-w-0 flex-1 ${selected ? 'text-slate-600' : 'text-slate-400'}`}>{selected ? selected.label : 'Выберите вызов...'}</span>
                </span>
                {selected ? (
                    <span
                        className="absolute right-8 top-1/2 -translate-y-1/2 h-4 w-4 rounded-full bg-slate-200 hover:bg-red-200 flex items-center justify-center"
                        onClick={(e) => { e.stopPropagation(); setQ(''); onChange(''); }}
                        title="Не выбрано"
                    >
                        <X className="h-3 w-3 text-slate-600" />
                    </span>
                ) : null}
                <ChevronDown className="h-4 w-4 absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
            </button>

            {open && (
                <div className="absolute left-0 z-50 mt-1 w-full max-h-72 overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg">
                    <input
                        autoFocus
                        type="text"
                        value={q}
                        onChange={(e) => setQ(e.target.value)}
                        placeholder="Поиск вызова..."
                        className="w-full px-3 py-1.5 text-sm border-b border-slate-200 focus:outline-none"
                    />
                    <div className="divide-y divide-slate-100">
                        {filtered.length === 0 && (
                            <div className="px-3 py-3 text-xs text-slate-500">Ничего не найдено</div>
                        )}
                        {filtered.map((o) => (
                            <button
                                key={o.value}
                                type="button"
                                onClick={() => { onChange(o.value); setOpen(false); }}
                                className="flex items-start gap-2 w-full text-left px-3 py-2 text-sm hover:bg-slate-100 whitespace-pre-wrap break-words"
                            >
                                {o.color ? (
                                    <span
                                        className="mt-0.5 inline-block h-3.5 w-3.5 shrink-0 rounded-sm border border-slate-300"
                                        style={{ backgroundColor: o.color }}
                                    />
                                ) : null}
                                {o.code ? <span className="shrink-0 text-slate-400">{o.code}</span> : null}
                                <span className="text-slate-600">{o.label}</span>
                            </button>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
};

// Диалог смены статуса техники.
// Если выбран выездной статус — появляется выбор вызова (с поиском);
// галочка «Добавить действие в ход событий» — только когда вызов выбран.
const UnitStatusDialog = ({
    open,
    onOpenChange,
    unitId,
    unitName,
    statuses,
    calls = [],
    currentStatusId,
    defaultCallId = '',
    onSubmit,
    pending,
    error,
}) => {
    const [statusId, setStatusId] = useState(currentStatusId || '');
    const [callId, setCallId] = useState(defaultCallId || '');
    const [addEvent, setAddEvent] = useState(true);
    // Ремонт: при переводе в статус «В ремонте»
    const [repairStart, setRepairStart] = useState(todayIso);
    const [repairDesc, setRepairDesc] = useState('');
    // Подтверждение закрытия открытого ремонта при выходе из «В ремонте»
    const [repairQuestionOpen, setRepairQuestionOpen] = useState(false);
    const [pendingPayload, setPendingPayload] = useState(null);
    const [checkingRepair, setCheckingRepair] = useState(false);

    // При каждом открытии подставляем текущий статус и текущий вызов техники
    useEffect(() => {
        if (open) {
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setStatusId(currentStatusId || '');
            setCallId(defaultCallId || '');
            setRepairStart(todayIso());
            setRepairDesc('');
            setRepairQuestionOpen(false);
            setPendingPayload(null);
        }
    }, [open, currentStatusId, defaultCallId]);

    const selStatus = statuses.find((s) => s.id === statusId);
    const currentStatus = statuses.find((s) => s.id === currentStatusId);
    const isDispatch = selStatus?.group_kind === 'dispatch';
    const normName = (v) => String(v || '').trim().toLowerCase().replace(/ё/g, 'е');
    const isRepairSelected = normName(selStatus?.name) === 'в ремонте';
    const isRepairCurrent = normName(currentStatus?.name) === 'в ремонте';

    const callOptions = useMemo(
        () =>
            calls.map((c) => {
                const lab = callLabel(c);
                const full = c.call_code ? `${c.call_code} ${lab}` : lab;
                return {
                    value: c.id,
                    label: lab,
                    search: full.toLowerCase(),
                    code: c.call_code || '',
                    color: c.color || null,
                };
            }),
        [calls]
    );

    const handleSubmit = async () => {
        if (!statusId || checkingRepair) return;
        if (isRepairSelected && !repairStart) return;

        const base = {
            status_id: statusId,
            call_id: isDispatch ? (callId || null) : null,
            add_event: isDispatch ? addEvent : false,
            ...(isRepairSelected
                ? {
                      repair_started_at: repairStart || null,
                      repair_description: repairDesc || null,
                  }
                : {}),
        };

        // Выход из ремонта: если есть незакрытый ремонт — спрашиваем,
        // проставить ли дату окончания.
        if (isRepairCurrent && !isRepairSelected && unitId) {
            setCheckingRepair(true);
            try {
                const res = await getUnitRepairs(unitId);
                const rows = Array.isArray(res.data) ? res.data : [];
                const open = rows.find((r) => !r.ended_at);
                if (open) {
                    setPendingPayload(base);
                    setRepairQuestionOpen(true);
                    return;
                }
            } catch {
                // Не удалось проверить — просто меняем статус без закрытия ремонта
            } finally {
                setCheckingRepair(false);
            }
            base.confirm_close_repair = false;
        }

        onSubmit(base);
    };

    const answerRepairClose = (close) => {
        setRepairQuestionOpen(false);
        if (!pendingPayload) return;
        onSubmit({ ...pendingPayload, confirm_close_repair: !!close });
        setPendingPayload(null);
    };

    return (
        <>
            <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-lg rounded-2xl">
                <DialogHeader>
                    <DialogTitle className="text-lg">Смена статуса: {unitName}</DialogTitle>
                </DialogHeader>
                <div className="space-y-4 py-2">
                    <div className="space-y-2">
                        <Label>Статус</Label>
                        <NativeSelect value={statusId} onChange={(e) => setStatusId(e.target.value)} className="w-full">
                            <NativeSelectOption value="">—</NativeSelectOption>
                            {statuses.map((s) => <NativeSelectOption key={s.id} value={s.id}>{s.name}</NativeSelectOption>)}
                        </NativeSelect>
                    </div>

                    {isRepairSelected && (
                        <div className="grid gap-3 sm:grid-cols-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
                            <div className="space-y-2">
                                <Label>Дата начала ремонта</Label>
                                <input
                                    type="date"
                                    value={repairStart}
                                    onChange={(e) => setRepairStart(e.target.value)}
                                    disabled={pending}
                                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                                />
                            </div>
                            <div className="space-y-2">
                                <Label>Описание ремонта</Label>
                                <input
                                    type="text"
                                    value={repairDesc}
                                    onChange={(e) => setRepairDesc(e.target.value)}
                                    disabled={pending}
                                    placeholder="Что ремонтируется..."
                                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                                />
                            </div>
                        </div>
                    )}

                    {isDispatch && (
                        <div className="space-y-2">
                            <Label>Вызов (необязательно)</Label>
                            <InlineCallSelect
                                options={callOptions}
                                value={callId}
                                onChange={setCallId}
                                disabled={pending}
                            />
                            {callId && (
                                <label className="flex items-center gap-2 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={addEvent}
                                        onChange={(e) => setAddEvent(e.target.checked)}
                                        className="h-4 w-4 accent-orange-600"
                                    />
                                    <span className="text-sm text-slate-700">Добавить действие в ход событий</span>
                                </label>
                            )}
                        </div>
                    )}

                    {error && <p className="text-xs text-red-600">{error}</p>}
                </div>
                <DialogFooter>
                    <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="rounded-lg">Отмена</Button>
                    <Button
                        type="button"
                        disabled={!statusId || pending || checkingRepair || (isRepairSelected && !repairStart)}
                        onClick={handleSubmit}
                        className="rounded-lg bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700"
                    >
                        {pending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
                        Применить
                    </Button>
                </DialogFooter>
            </DialogContent>
            </Dialog>

            <AlertDialog
                open={repairQuestionOpen}
                onOpenChange={(o) => {
                    if (!o) {
                        setRepairQuestionOpen(false);
                        setPendingPayload(null);
                    }
                }}
            >
                <AlertDialogContent className="rounded-2xl">
                    <AlertDialogHeader>
                        <AlertDialogTitle>Закрыть последний ремонт?</AlertDialogTitle>
                        <AlertDialogDescription>
                            Техника выходит из статуса «В ремонте», но у последнего ремонта не
                            указана дата окончания. Проставить дату окончания автоматически
                            (сегодняшним числом)?
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel onClick={() => answerRepairClose(false)} className="rounded-lg">
                            Нет
                        </AlertDialogCancel>
                        <AlertDialogAction onClick={() => answerRepairClose(true)} className="rounded-lg">
                            Да
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    );
};

export default UnitStatusDialog;