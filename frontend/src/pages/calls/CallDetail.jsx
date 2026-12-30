import { useState, useEffect, useMemo, useRef } from 'react';
import { useParams, useNavigate, useLocation, useBlocker } from 'react-router-dom';
import { useCall, useUpdateCall, useDeleteCall, useRestoreCall, useHardDeleteCall, useUpdateCallIdentity, useUpdateCallCloseDate, useSetCallStatus, useSetCallUnits, useAddCallEvent, useUpdateCallEvent, useDeleteCallEvent, useCallDepartments, useSetCallDepartments, useEventTemplates, useCreateEventTemplate, useDeleteEventTemplate, useObjectTemplates, useCreateObjectTemplate, useDeleteObjectTemplate, useRtpPositionTemplates, useCreateRtpPositionTemplate, useDeleteRtpPositionTemplate, useCallHistory } from '../../hooks/useCalls';
import { useUnits, useUnitStatuses, useChangeUnitStatus, useAvailableCalls } from '../../hooks/useUnits';
import { useDepartments } from '../../hooks/useDepartments';
import { useAuth } from '../../context/AuthContext';
import { usePermissions } from '../../hooks/usePermissions';
import { useFireCategories, useFireCauses, useFireNonaccountReasons, useFireExtinguishingMeans } from '../../hooks/useDictionaries';
import { CALL_RANKS, CALL_STATUS_META, CALL_STATUS_TRANSITIONS, AREA_TYPES, nowLocalInput, toLocalInput, toIso, formatDateTime } from '../../lib/calls';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import SearchableSelect from '@/components/ui/searchable-select';
import UnitStatusDialog from '@/components/units/UnitStatusDialog';
import AddressAutocomplete from '@/components/calls/AddressAutocomplete';
import { useCallTypes } from '../../hooks/useCallTypes';
import { useSoduSettings } from '../../hooks/useSettings';
import { buildMapUrl } from '../../lib/mapLink';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import VictimsGroup from '../../components/calls/VictimsGroup';
import ObjectParamsBlock from '../../components/calls/ObjectParamsBlock';
import CallIdentityDialog from '../../components/calls/CallIdentityDialog';
import AddUnitDialog from '../../components/calls/AddUnitDialog';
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
import { ArrowLeft, Save, Plus, Trash2, Loader2, Siren, User, ChevronDown, Shield, Search, Map as MapIcon, Globe, History, Pencil, RotateCcw } from 'lucide-react';

// Поля-даты вызова (в БД — timestamptz)
const DATETIME_FIELDS = [
    'message_received_at',
    'localization_at',
    'open_fire_eliminated_at',
    'fire_eliminated_at',
    'first_barrel_at',
];

// Пресеты средств пожаротушения удалены — список берётся из справочника
// «Средства пожаротушения» (таблица fire_extinguishing_means).

// Подписи и оформление типов действий в истории вызова
const HISTORY_ACTION_META = {
    created: { label: 'Создание', cls: 'bg-emerald-100 text-emerald-700 border-emerald-200' },
    updated: { label: 'Сохранение', cls: 'bg-orange-100 text-orange-700 border-orange-200' },
    status: { label: 'Статус', cls: 'bg-amber-100 text-amber-700 border-amber-200' },
    units: { label: 'Техника', cls: 'bg-sky-100 text-sky-700 border-sky-200' },
    events: { label: 'Ход событий', cls: 'bg-violet-100 text-violet-700 border-violet-200' },
    access: { label: 'Доступ', cls: 'bg-indigo-100 text-indigo-700 border-indigo-200' },
    identity: { label: 'Идентификатор', cls: 'bg-teal-100 text-teal-700 border-teal-200' },
    deleted: { label: 'Удаление', cls: 'bg-amber-100 text-amber-800 border-amber-300' },
    restored: { label: 'Восстановление', cls: 'bg-emerald-100 text-emerald-800 border-emerald-300' },
};

// Поля-числа пострадавших
const VICTIM_NUMBER_FIELDS = [
    'victims_dead_total', 'victims_dead_children',
    'victims_injured_total', 'victims_injured_children',
    'victims_rescued_total', 'victims_rescued_children',
    'victims_evacuated_total', 'victims_evacuated_children',
];
// Поля-данные пострадавших (jsonb)
const VICTIM_DATA_FIELDS = [
    'victims_dead_data',
    'victims_injured_data',
    'victims_rescued_data',
];

const EMPTY_FORM = {
    type: 'Пожар',
    rank: '',
    message_received_at: '',
    address: '',
    localization_at: '',
    open_fire_eliminated_at: '',
    fire_eliminated_at: '',
    first_barrel_at: '',
    description: '',
    area_type: 'urban',
    fire_category_id: '',
    fire_cause_id: '',
    fire_cause_other: '',
    not_accounted_fire: false,
    not_accounted_reason_id: '',
    object_name: '',
    victims_dead_total: '', victims_dead_children: '', victims_dead_data: [],
    victims_injured_total: '', victims_injured_children: '', victims_injured_data: [],
    victims_rescued_total: '', victims_rescued_children: '', victims_rescued_data: [],
    victims_evacuated_total: '', victims_evacuated_children: '',
    dtp_circumstances: '',
    dtp_vehicle_marks: [],
    dtp_work_description: '',
    fire_leaders: [],
    fire_extinguishing_means: [],
    gdzs_used: false,
    gdzs_units: [],
    objects: [],
};

// Перевод данных с сервера (ISO) в значения формы (datetime-local / строки)
const fromServer = (call) => {
    const f = { ...EMPTY_FORM };
    for (const k of DATETIME_FIELDS) f[k] = toLocalInput(call?.[k]);
    f.type = call?.type || 'Пожар';
    f.rank = call?.rank || '';
    f.address = call?.address || '';
    f.description = call?.description || '';
    f.area_type = call?.area_type || 'urban';
    f.fire_category_id = call?.fire_category_id || '';
    f.fire_cause_id = call?.fire_cause_id || '';
    f.fire_cause_other = call?.fire_cause_other || '';
    f.not_accounted_fire = !!call?.not_accounted_fire;
    f.not_accounted_reason_id = call?.not_accounted_reason_id || '';
    f.object_name = call?.object_name || '';
    for (const k of VICTIM_NUMBER_FIELDS) f[k] = call?.[k] ?? '';
    for (const k of VICTIM_DATA_FIELDS) f[k] = Array.isArray(call?.[k]) ? call[k] : [];
    f.dtp_circumstances = call?.dtp_circumstances || '';
    f.dtp_vehicle_marks = Array.isArray(call?.dtp_vehicle_marks) ? call.dtp_vehicle_marks : [];
    f.dtp_work_description = call?.dtp_work_description || '';
    f.fire_leaders = Array.isArray(call?.fire_leaders) ? call.fire_leaders : [];
    f.fire_extinguishing_means = Array.isArray(call?.fire_extinguishing_means) ? call.fire_extinguishing_means : [];
    f.gdzs_used = !!call?.gdzs_used;
    f.gdzs_units = Array.isArray(call?.gdzs_units) ? call.gdzs_units : [];
    f.objects = Array.isArray(call?.objects) ? call.objects : [];
    return f;
};

const DateTimeField = ({ id, label, value, onChange, disabled, onFocusSetNow, locked = false }) => (
    <div className="space-y-2">
        <Label htmlFor={id}>
            {label}
            {locked && (
                <span className="ml-1 text-[10px] font-normal text-slate-400">(время уже установлено)</span>
            )}
        </Label>
        <Input
            id={id}
            type="datetime-local"
            value={value}
            disabled={disabled || locked}
            onChange={(e) => onChange(e.target.value)}
            onFocus={() => { if (!value && !disabled && !locked) onFocusSetNow(); }}
            title={locked ? 'Время уже установлено. Изменять его может пользователь с правом «Повторное изменение времени».' : undefined}
            className="rounded-lg"
        />
    </div>
);

const HOSP_OPTIONS = [
    { value: 'Госпитализация', label: 'Госпитализация' },
    { value: 'Амбулаторно', label: 'Амбулаторно' },
];

// ---------- КОНФИГУРАЦИЯ ГРАФ ПОСТРАДАВШИХ ----------
const VICTIM_GROUPS = [
    {
        title: 'Погибло людей',
        totalKey: 'victims_dead_total',
        childrenKey: 'victims_dead_children',
        dataKey: 'victims_dead_data',
        shadow: '#ffcaca',
        fields: [
            { key: 'fio', label: 'ФИО' },
            { key: 'birth_date', label: 'Дата рождения', type: 'date' },
        ],
    },
    {
        title: 'Травмировано людей',
        totalKey: 'victims_injured_total',
        childrenKey: 'victims_injured_children',
        dataKey: 'victims_injured_data',
        shadow: '#fff0ca',
        fields: [
            { key: 'fio', label: 'ФИО' },
            { key: 'birth_date', label: 'Дата рождения', type: 'date' },
            { key: 'diagnosis', label: 'Диагноз', type: 'textarea', placeholder: 'Диагноз...' },
            { key: 'hospitalization', label: 'Госпитализация', type: 'select', options: HOSP_OPTIONS },
            { key: 'hospital', label: 'Больница / амбулаторно', placeholder: 'Больница' },
        ],
    },
    {
        title: 'Спасено людей',
        totalKey: 'victims_rescued_total',
        childrenKey: 'victims_rescued_children',
        dataKey: 'victims_rescued_data',
        shadow: '#caffcc',
        fields: [
            { key: 'fio', label: 'ФИО' },
            { key: 'birth_date', label: 'Дата рождения', type: 'date' },
        ],
    },
];

// Марки автомобилей участников ДТП (динамический список, как в «Пострадавших»)
const DTP_VEHICLE_FIELDS = [{ key: 'mark', label: 'Марка / номер автомобиля' }];

// Кастомный выпадающий список для длинных формулировок: перенос строк + разделители
const LongOptionsSelect = ({ value, options, onChange, disabled, placeholder = 'Выберите...' }) => {
    const [open, setOpen] = useState(false);
    const selected = options.find((o) => o.value === value);
    return (
        <div className="relative">
            <button
                type="button"
                disabled={disabled}
                onClick={() => setOpen(!open)}
                className="w-full text-left rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
            >
                <span className={`block truncate ${!selected ? 'text-slate-400' : 'text-slate-700'}`}>
                    {selected ? selected.label : placeholder}
                </span>
                <ChevronDown className="h-4 w-4 absolute right-3 top-2.5 text-slate-400" />
            </button>
            {open && (
                <div className="absolute inset-x-0 left-0 z-30 mt-1 max-h-72 overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg">
                    {options.map((o, idx) => (
                        <div
                            key={o.value}
                            onClick={() => { onChange(o.value); setOpen(false); }}
                            className={`block w-full text-left px-3 py-2 text-sm cursor-pointer whitespace-pre-wrap break-words hover:bg-slate-100 ${idx < options.length - 1 ? 'border-b border-slate-200' : ''}`}
                        >
                            {o.label}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

// Панель управления статусом и привязкой техники в карточке вызова
const fmtDur = (a, b) => {
    if (!a || !b) return null;
    const d = new Date(b) - new Date(a);
    if (isNaN(d)) return null;
    if (d < 0) return 'время выезда позже прибытия';
    return `${Math.floor(d / 3600000)} ч ${Math.floor((d % 3600000) / 60000)} мин`;
};

const UnitCallControl = ({ unit, statuses, calls, canEdit, currentCallId, callStatus, canEditSetTimes, onRemove, onSubmitStatus, onSubmitDates, pending, error }) => {
    const [dialogOpen, setDialogOpen] = useState(false);
    const baseDispatch = toLocalInput(unit.dispatch_at);
    const baseArrival = toLocalInput(unit.arrival_at);
    const baseCanceled = toLocalInput(unit.canceled_at);
    const baseReturn = toLocalInput(unit.return_at);
    const [dispatchAt, setDispatchAt] = useState(baseDispatch);
    const [arrivalAt, setArrivalAt] = useState(baseArrival);
    // «Отбой»: техника отозвана, вместо прибытия заполняется время отбоя
    const [canceled, setCanceled] = useState(!!baseCanceled);
    const [canceledAt, setCanceledAt] = useState(baseCanceled);
    const [returnAt, setReturnAt] = useState(baseReturn);
    const durTxt = fmtDur(dispatchAt, arrivalAt);
    const d = dispatchAt ? new Date(dispatchAt) : null;
    const a = arrivalAt ? new Date(arrivalAt) : null;
    const cAt = canceledAt ? new Date(canceledAt) : null;
    const r = returnAt ? new Date(returnAt) : null;
    const arrivalInvalid = !canceled && !!d && !!a && a <= d;
    const cancelInvalid = canceled && !!d && !!cAt && cAt < d;
    const returnInvalid = !!r && (!!(d && r <= d) || (!canceled && !!(a && r <= a)));
    const datesInvalid = arrivalInvalid || cancelInvalid || returnInvalid;
    const datesError = arrivalInvalid
        ? 'Время выезда должно быть раньше времени прибытия'
        : cancelInvalid
            ? 'Время отбоя должно быть не раньше времени выезда'
            : returnInvalid
                ? (d && r && r <= d ? 'Время возвращения должно быть не раньше времени выезда' : 'Время возвращения должно быть не раньше времени прибытия')
                : null;
    const attachedHere = !!currentCallId && unit.call_id === currentCallId;
    // Уже установленное время без права «Повторное изменение времени» менять нельзя
    const lockDispatch = !canEditSetTimes && !!unit.dispatch_at;
    const lockArrival = !canEditSetTimes && !!unit.arrival_at;
    const lockCanceled = !canEditSetTimes && !!unit.canceled_at;
    const lockReturn = !canEditSetTimes && !!unit.return_at;
    const anyTimeLocked = lockDispatch || lockArrival || lockCanceled || lockReturn;
    // даты изменились относительно серверных
    const datesDirty =
        dispatchAt !== baseDispatch ||
        arrivalAt !== baseArrival ||
        returnAt !== baseReturn ||
        canceledAt !== baseCanceled ||
        canceled !== !!baseCanceled;

    // Синхронизация с сервером (если даты меняет другой пользователь)
    useEffect(() => {
        setDispatchAt(baseDispatch);
        setArrivalAt(baseArrival);
        setCanceledAt(baseCanceled);
        setCanceled(!!baseCanceled);
        setReturnAt(baseReturn);
    }, [baseDispatch, baseArrival, baseCanceled, baseReturn]);

    // Поля дат, которые отправляются на сервер
    const buildDates = () => ({
        dispatch_at: toIso(dispatchAt),
        arrival_at: canceled ? null : toIso(arrivalAt),
        return_at: toIso(returnAt),
        canceled_at: canceled ? toIso(canceledAt) : null,
        clear_canceled: !canceled && !!baseCanceled,
    });

    return (
        <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
            <div className="flex items-start justify-between gap-2 flex-wrap">
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-x-2 gap-y-0.5 flex-wrap min-w-0">
                        <span className="text-sm font-semibold text-slate-800 truncate">{unit.unit_name}</span>
                        {unit.department_name && (
                            <span
                                className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-sm font-semibold text-slate-700 max-w-full truncate"
                                title={unit.department_name}
                            >
                                {unit.department_name}
                            </span>
                        )}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">
                        {[unit.type_short_name, unit.plate_number].filter(Boolean).join(' · ') || '—'}
                    </div>
                    {attachedHere && <div className="text-[11px] text-orange-600 font-medium">привязана к этому вызову</div>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                    {canEdit ? (
                        <Button size="sm" onClick={() => setDialogOpen(true)} className="rounded-lg text-white transition-all hover:opacity-85 hover:ring-2 hover:ring-offset-1 hover:ring-slate-300 hover:scale-[1.03] cursor-pointer" style={{ backgroundColor: unit.unit_status_color || '#64748b' }}>
                            {unit.unit_status_name || 'Сменить статус'}
                        </Button>
                    ) : (
                        <span className="text-[11px] px-2 py-0.5 rounded text-white" style={{ backgroundColor: unit.unit_status_color || '#64748b' }}>{unit.unit_status_name || '—'}</span>
                    )}
                    {onRemove && !pending && (
                        <Button variant="ghost" size="sm" onClick={onRemove} className="h-7 w-7 p-0 text-red-500 hover:text-red-700" title="Убрать технику"><Trash2 className="h-3.5 w-3.5" /></Button>
                    )}
                </div>
            </div>

            <div className="mt-2 grid gap-2 sm:grid-cols-3">
                <div className="space-y-1">
                    <Label className="text-xs text-slate-500">Время выезда</Label>
                    <Input type="datetime-local" value={dispatchAt} disabled={!canEdit || pending || lockDispatch} title={lockDispatch ? 'Время уже установлено. Изменять его может пользователь с правом «Повторное изменение времени».' : undefined} onChange={(e) => setDispatchAt(e.target.value)} onFocus={() => { if (!dispatchAt && canEdit && !lockDispatch) setDispatchAt(nowLocalInput()); }} className="rounded-lg" />
                </div>
                <div className="space-y-1">
                    <Label className="text-xs text-slate-500">{canceled ? 'Время отбоя' : 'Время прибытия'}</Label>
                    {canceled ? (
                        <Input
                            type="datetime-local"
                            value={canceledAt}
                            disabled={!canEdit || pending || lockCanceled}
                            title={lockCanceled ? 'Время уже установлено. Изменять его может пользователь с правом «Повторное изменение времени».' : undefined}
                            onChange={(e) => setCanceledAt(e.target.value)}
                            onFocus={() => { if (!canceledAt && canEdit && !lockCanceled) setCanceledAt(nowLocalInput()); }}
                            className={`rounded-lg ${cancelInvalid ? 'border-red-400 ring-1 ring-red-300' : ''}`}
                        />
                    ) : (
                        <Input type="datetime-local" value={arrivalAt} disabled={!canEdit || pending || lockArrival} title={lockArrival ? 'Время уже установлено. Изменять его может пользователь с правом «Повторное изменение времени».' : undefined} onChange={(e) => setArrivalAt(e.target.value)} onFocus={() => { if (!arrivalAt && canEdit && !lockArrival) setArrivalAt(nowLocalInput()); }} className={`rounded-lg ${arrivalInvalid ? 'border-red-400 ring-1 ring-red-300' : ''}`} />
                    )}
                </div>
                <div className="space-y-1">
                    <Label className="text-xs text-slate-500">Время возвращения</Label>
                    <Input type="datetime-local" value={returnAt} disabled={!canEdit || pending || lockReturn} title={lockReturn ? 'Время уже установлено. Изменять его может пользователь с правом «Повторное изменение времени».' : undefined} onChange={(e) => setReturnAt(e.target.value)} onFocus={() => { if (!returnAt && canEdit && !lockReturn) setReturnAt(nowLocalInput()); }} className={`rounded-lg ${returnInvalid ? 'border-red-400 ring-1 ring-red-300' : ''}`} />
                </div>
                {!canceled && durTxt && !datesInvalid && <div className="sm:col-span-3 text-xs text-emerald-600 font-medium">Время в дороге к м/в: {durTxt}</div>}
                {datesInvalid && <div className="sm:col-span-3 text-xs text-red-600">{datesError}</div>}
                <div className="flex items-center mt-1">
                    {canEdit ? (
                        <Button size="sm" onClick={() => onSubmitDates(unit, buildDates())} disabled={pending || datesInvalid || !datesDirty} className="rounded-lg bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700 disabled:opacity-50 disabled:cursor-not-allowed">
                            {pending ? 'Сохранение...' : 'Сохранить даты'}
                        </Button>
                    ) : (
                        <span className="hidden sm:block" aria-hidden="true" />
                    )}
                </div>
                {(canEdit || canceled) && (
                    <div className="flex items-center mt-1">
                        {canEdit ? (
                            <label
                                className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1 text-sm font-semibold cursor-pointer select-none transition-colors ${
                                    canceled
                                        ? 'border-orange-600 bg-orange-600 text-white shadow-sm'
                                        : 'border-slate-300 bg-white text-slate-700 hover:border-orange-400 hover:bg-orange-50'
                                }`}
                                title="Техника отозвана и не доехала до места вызова"
                            >
                                <input
                                    type="checkbox"
                                    checked={canceled}
                                    disabled={pending || lockCanceled}
                                    onChange={(e) => {
                                        const on = e.target.checked;
                                        setCanceled(on);
                                        if (on) setCanceledAt(canceledAt || nowLocalInput());
                                        else setCanceledAt('');
                                    }}
                                    className="h-4 w-4 accent-orange-600"
                                />
                                Отбой
                            </label>
                        ) : (
                            <span className="inline-flex items-center rounded-lg bg-orange-600 px-2.5 py-1 text-sm font-semibold text-white">
                                Отбой
                            </span>
                        )}
                    </div>
                )}
                {error && <div className="sm:col-span-3 text-xs text-red-600">{error}</div>}
                {canEdit && anyTimeLocked && (
                    <div className="sm:col-span-3 text-[11px] text-slate-400">
                        Время уже установлено — изменение недоступно без права «Повторное изменение времени»
                    </div>
                )}
            </div>

            <UnitStatusDialog
                open={dialogOpen}
                onOpenChange={setDialogOpen}
                unitId={unit.unit_id}
                unitName={unit.unit_name}
                statuses={statuses}
                calls={calls}
                currentStatusId={unit.status_id}
                defaultCallId={currentCallId}
                pending={pending}
                error={error}
                onSubmit={(p) => {
                    const st = statuses.find((x) => x.id === p.status_id);
                    // Авто-«Отбой»: статус «Отбой» по открытому вызову, к которому
                    // привязывается именно эта техника (выбран этот вызов)
                    const autoOtboy =
                        st?.name === 'Отбой' &&
                        p.call_id === currentCallId &&
                        callStatus === 'processing';
                    let nextCanceled = canceled;
                    let nextCanceledAt = canceledAt;
                    if (autoOtboy) {
                        nextCanceled = true;
                        if (!nextCanceledAt) nextCanceledAt = nowLocalInput();
                        setCanceled(true);
                        setCanceledAt(nextCanceledAt);
                    }
                    onSubmitStatus({
                        ...p,
                        unit_id: unit.unit_id,
                        dispatch_at: toIso(dispatchAt),
                        arrival_at: nextCanceled ? null : toIso(arrivalAt),
                        return_at: toIso(returnAt),
                        canceled_at: nextCanceled ? toIso(nextCanceledAt) : null,
                        clear_canceled: !nextCanceled && !!baseCanceled,
                    });
                    setDialogOpen(false);
                }}
            />
        </div>
    );
};

// ============================================================
const CallDetail = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const location = useLocation();
    const { has, isDeveloper } = usePermissions();

    const callQuery = useCall(id);
    const unitsQuery = useUnits();
    const unitStatusesQuery = useUnitStatuses();
    const availableCallsQuery = useAvailableCalls();
    const changeUnitStatus = useChangeUnitStatus();

    const { user } = useAuth();
    const deptsQuery = useDepartments();
    const callDeptsQuery = useCallDepartments(id);
    const setCallDepts = useSetCallDepartments();

    const [accessOpen, setAccessOpen] = useState(false);
    // Диалог истории редактирования вызова
    const [historyOpen, setHistoryOpen] = useState(false);
    const [accessSearch, setAccessSearch] = useState('');
    const [accessSelected, setAccessSelected] = useState([]);
    // Ошибка сохранения статуса/дат — точечно для конкретной техники
    const [unitErr, setUnitErr] = useState(null); // { unitId, message }

    useEffect(() => {
        if (accessOpen && Array.isArray(callDeptsQuery.data)) {
            setAccessSelected(callDeptsQuery.data.map((d) => d.id));
        }
    }, [accessOpen, callDeptsQuery.data]);

    // Если доступ к карточке отозвали, пока пользователь её открывал — возвращаем в список
    useEffect(() => {
        const status = callQuery.error?.response?.status;
        if (status === 403 || status === 404) {
            navigate('/calls');
        }
    }, [callQuery.error, navigate]);
    const catsQuery = useFireCategories();
    const causesQuery = useFireCauses();
    const nonAccQuery = useFireNonaccountReasons();
    // Справочник средств пожаротушения (редактируется в «Справочники → Средства пожаротушения»)
    const fireMeansQuery = useFireExtinguishingMeans();
    const fireMeansDict = useMemo(
        () => (Array.isArray(fireMeansQuery.data) ? fireMeansQuery.data : []),
        [fireMeansQuery.data]
    );

    const updateCall = useUpdateCall();
    const deleteCall = useDeleteCall();
    const restoreCall = useRestoreCall();
    const hardDeleteCall = useHardDeleteCall();
    const updateIdentity = useUpdateCallIdentity();
    const updateCloseDate = useUpdateCallCloseDate();
    const setStatus = useSetCallStatus();
    const setUnits = useSetCallUnits();
    const addEvent = useAddCallEvent();
    const updateEvent = useUpdateCallEvent();
    const deleteEvent = useDeleteCallEvent();
    const templatesQuery = useEventTemplates();
    const createTemplate = useCreateEventTemplate();
    const deleteTemplate = useDeleteEventTemplate();
    const objectTemplatesQuery = useObjectTemplates();
    const callTypesQuery = useCallTypes();
    const callTypes = Array.isArray(callTypesQuery.data?.types)
        ? callTypesQuery.data.types
        : [];
    const createObjectTemplate = useCreateObjectTemplate();
    const deleteObjectTemplate = useDeleteObjectTemplate();
    const rtpPositionsQuery = useRtpPositionTemplates();
    const createRtpPositionTemplate = useCreateRtpPositionTemplate();
    const deleteRtpPositionTemplate = useDeleteRtpPositionTemplate();
    // История редактирования — грузим только когда открыт диалог
    const historyQuery = useCallHistory(id, historyOpen);
    const historyRows = Array.isArray(historyQuery.data) ? historyQuery.data : [];

    const call = callQuery.data;
    const callStatus = call?.status;

    // После создания вызова карточка открывается с фокусом в поле адреса
    const focusAddressOnOpen = !!location.state?.focusAddress;
    useEffect(() => {
        if (!focusAddressOnOpen || !call) return;
        const el = document.getElementById('address');
        if (el && !el.disabled) el.focus();
        // Убираем одноразовый флаг из истории, чтобы при возврате на карточку
        // фокус больше не перехватывался.
        navigate(location.pathname, { replace: true, state: null });
    }, [focusAddressOnOpen, call, navigate, location.pathname]);

    const canChangeStatus = callStatus !== 'deleted' &&
        has('calls.update_status') &&
        (callStatus !== 'closed' || has('calls.update_closed'));
    const canEdit = callStatus === 'deleted'
        ? false
        : callStatus === 'closed'
            ? has('calls.update_closed')
            : has('calls.update');

    // Право управлять справочником параметров/значений блока «Объекты»
    const canManageObjectParams = isDeveloper || has('calls.manage_object_params');
    // Право удаления вызовов
    const canDeleteCall = has('calls.delete');
    // Право восстановления удалённых вызовов
    const canRestoreCall = has('calls.restore');
    // Право безвозвратного удаления вызовов из раздела «Удалённые»
    const canHardDeleteCall = has('calls.hard_delete');
    // Право редактирования идентификатора и цвета вызова
    const canEditIdentity = has('calls.edit_identity') && callStatus !== 'deleted';
    // Право изменения установленной даты закрытия вызова
    const canEditCloseDate = has('calls.edit_close_date');
    // Право повторного изменения уже установленного времени (поля карточки и техника)
    const canEditSetTimes = has('calls.edit_set_times');
    // Право удаления техники из вызова (по умолчанию у диспетчеров отключено)
    const canRemoveUnit = canEdit && has('calls.remove_units');
    // Право закрытия вызова
    const canCloseCall = has('calls.close');

    // ---------- Форма (локальное редактирование) ----------
    const [formData, setFormData] = useState(EMPTY_FORM);
    const [dirty, setDirty] = useState(false);
    const [formError, setFormError] = useState('');
    // Подтверждение удаления вызова
    const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
    // Подтверждение безвозвратного удаления вызова из БД
    const [hardDeleteConfirmOpen, setHardDeleteConfirmOpen] = useState(false);
    // Диалог редактирования идентификатора/цвета вызова
    const [identityOpen, setIdentityOpen] = useState(false);
    const [identityError, setIdentityError] = useState('');

    // Дата закрытия вызова:
    //  • пустая (вызов ещё ни разу не закрывался) → редактировать нельзя;
    //  • установленную дату может менять только пользователь с правом calls.edit_close_date.
    const [closedAtDraft, setClosedAtDraft] = useState('');
    const [closeDateError, setCloseDateError] = useState('');
    const closedAtSavedLocal = toLocalInput(call?.closed_at);
    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setClosedAtDraft(toLocalInput(call?.closed_at));
    }, [call?.closed_at]);
    const closedAtDirty = !!call?.closed_at && closedAtDraft !== closedAtSavedLocal;
    const canEditCloseDateValue = canEditCloseDate && !!call?.closed_at && callStatus !== 'deleted';

    const handleSaveCloseDate = () => {
        if (!call || !closedAtDirty || updateCloseDate.isPending) return;
        if (!closedAtDraft) {
            setCloseDateError('Дату закрытия вызова нельзя очистить');
            return;
        }
        setCloseDateError('');
        updateCloseDate.mutate(
            { id: call.id, data: { closed_at: toIso(closedAtDraft) } },
            {
                onError: (err) =>
                    setCloseDateError(
                        err?.response?.data?.error || 'Ошибка изменения даты закрытия'
                    ),
            }
        );
    };

    // Настройки СОДУ (глобальные): карта и автодополнение адреса
    const { data: soduSettings } = useSoduSettings();
    const enableAddressAutocomplete =
        soduSettings?.enable_address_autocomplete !== false;
    const showMapButton =
        !!soduSettings?.show_map_button &&
        !!formData.address &&
        !!soduSettings?.map_link_template;
    const mapUrl = showMapButton
        ? buildMapUrl(soduSettings.map_link_template, formData.address)
        : null;
    const [flashId, setFlashId] = useState(null);

    // Подсветка новых событий (добавленных этим пользователем или другими)
    const [flashEvents, setFlashEvents] = useState([]);
    const prevEventsRef = useRef([]);
    useEffect(() => {
        if (!call || !Array.isArray(call.events)) return;
        const currentIds = call.events.map((e) => e.id);
        const prevIds = prevEventsRef.current;
        if (prevIds.length > 0) {
            const newIds = currentIds.filter((id) => !prevIds.includes(id));
            if (newIds.length) {
                setFlashEvents((prev) => [...prev, ...newIds]);
                const t = setTimeout(
                    () => setFlashEvents((prev) => prev.filter((id) => !newIds.includes(id))),
                    3000
                );
                prevEventsRef.current = currentIds;
                return () => clearTimeout(t);
            }
        }
        prevEventsRef.current = currentIds;
    }, [call?.events]);

    useEffect(() => {
        if (call && !dirty) {
            setFormData(fromServer(call));
        }
    }, [call, dirty]);

    // Автосброс подсветки проблемного поля
    useEffect(() => {
        if (!flashId) return;
        const t = setTimeout(() => setFlashId(null), 2500);
        return () => clearTimeout(t);
    }, [flashId]);

    // Подсветка и фокус проблемного поля по тексту ошибки сервера
    const handleSaveError = (err) => {
        const msg = err?.response?.data?.error || 'Ошибка сохранения';
        setFormError(msg);
        const m = msg.match(/^"([^"]+)"/);
        const field = m ? m[1] : null;
        if (field) {
            const root = field.split('[')[0];
            const id = root.startsWith('victims_') ? 'victims-block' : root;
            const el = document.getElementById(id);
            if (el) {
                el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                setFlashId(id);
            }
        }
    };

    const setField = (field, value) => {
        setDirty(true);
        setFormData((prev) => ({ ...prev, [field]: value }));
    };
    const setFieldNow = (field) => setField(field, nowLocalInput());
    const handleNumber = (field) => (e) => {
        setField(field, e.target.value === '' ? '' : Number(e.target.value));
    };

    // ---------- Справочники ----------
    const fireCats = Array.isArray(catsQuery.data) ? catsQuery.data : [];
    const fireCauses = Array.isArray(causesQuery.data) ? causesQuery.data : [];
    const nonAccReasons = Array.isArray(nonAccQuery.data) ? nonAccQuery.data : [];

    const catsById = useMemo(() => {
        const m = {};
        for (const c of fireCats) m[c.id] = c;
        return m;
    }, [fireCats]);

    const catsByParent = useMemo(() => {
        const m = {};
        for (const c of fireCats) {
            const pid = c.parent_id || '__ROOT__';
            if (!m[pid]) m[pid] = [];
            m[pid].push(c);
        }
        for (const k in m) m[k].sort((a, b) => String(a.code || '').localeCompare(String(b.code || ''), 'ru') || String(a.name).localeCompare(String(b.name), 'ru'));
        return m;
    }, [fireCats]);

    // Каскад: выбранные категории [lvl1, lvl2, lvl3]
    const catPath = useMemo(() => {
        const cid = formData.fire_category_id;
        if (!cid || !catsById[cid]) return [];
        const arr = [];
        let node = catsById[cid];
        while (node) {
            arr.unshift(node);
            node = node.parent_id ? catsById[node.parent_id] : null;
        }
        return arr;
    }, [formData.fire_category_id, catsById]);

    const cat1 = catPath[0];
    const cat2 = catPath[1];
    const cat3 = catPath[2];
    const cat2Options = cat1 ? (catsByParent[cat1.id] || []) : [];
    const cat3Options = cat2 ? (catsByParent[cat2.id] || []) : [];

    const handleCategoryChange = (cid) => setField('fire_category_id', cid);

    const causeOptions = fireCauses.map((c) => ({ value: c.id, label: c.name }));
    const selectedCause = fireCauses.find((c) => c.id === formData.fire_cause_id);
    const isOtherCause = selectedCause && selectedCause.name.includes('Иные причины');

    // ---------- Сохранение ----------
    const handleSave = () => {
        if (!call || updateCall.isPending) return;
        const payload = {
            type: formData.type || 'Пожар',
            rank: formData.rank || '',
            address: formData.address || '',
            description: formData.description || '',
            area_type: formData.area_type || 'urban',
            fire_category_id: formData.fire_category_id || null,
            fire_cause_id: formData.fire_cause_id || null,
            fire_cause_other: formData.fire_cause_other || '',
            not_accounted_fire: !!formData.not_accounted_fire,
            not_accounted_reason_id: formData.not_accounted_reason_id || null,
            object_name: (formData.object_name || '').trim(),
        };
        for (const k of DATETIME_FIELDS) payload[k] = toIso(formData[k]);
        for (const k of VICTIM_NUMBER_FIELDS) {
            payload[k] = formData[k] === '' || formData[k] === null ? null : Number(formData[k]);
        }
        for (const k of VICTIM_DATA_FIELDS) payload[k] = formData[k] || [];
        payload.dtp_circumstances = formData.dtp_circumstances || '';
        payload.dtp_vehicle_marks = formData.dtp_vehicle_marks || [];
        payload.dtp_work_description = formData.dtp_work_description || '';
        payload.fire_leaders = (formData.fire_leaders || []).map((row) => ({
            fio: row.fio || '',
            position: row.position || '',
        }));
        payload.fire_extinguishing_means = (formData.fire_extinguishing_means || []).map((row) => ({
            uid: row.uid || null,
            name: row.name || '',
            qty: row.qty === '' || row.qty == null ? null : (Number(row.qty) || null),
            text: row.text || '',
        }));
        payload.gdzs_used = !!formData.gdzs_used;
        payload.gdzs_units = (formData.gdzs_units || []).map((row) => ({
            subdivision: (row.subdivision || '').trim(),
            people: row.people === '' || row.people == null ? 0 : Number(row.people) || 0,
            minutes: row.minutes === '' || row.minutes == null ? 0 : Number(row.minutes) || 0,
        }));
        payload.objects = (formData.objects || []).map((obj) => ({
            items: (obj.items || []).map((it) => ({
                param: (it.param || '').trim(),
                value: (it.value || '').trim(),
            })),
        }));

        updateCall.mutate(
            { id, data: payload },
            {
                onSuccess: (res) => {
                    const updated = res?.data || res;
                    if (updated) setFormData(fromServer(updated));
                    setDirty(false);
                    setFormError('');
                },
                onError: handleSaveError,
            }
        );
    };

    // ---------- Валидация пострадавших ----------
    const victimsInvalid = VICTIM_NUMBER_FIELDS.some((key, i) => {
        if (i % 2 !== 1) return false; // только children-поля
        const totalKey = VICTIM_NUMBER_FIELDS[i - 1];
        const total = Number(formData[totalKey]);
        const child = Number(formData[key]);
        return !isNaN(total) && !isNaN(child) && total > 0 && child > total;
    });

    // ---------- Статус (с подтверждением) ----------
    const [statusConfirm, setStatusConfirm] = useState(null);
    const handleConfirmStatus = () => {
        if (!statusConfirm) return;
        setStatus.mutate({ id, status: statusConfirm.value });
        setStatusConfirm(null);
    };

    // ---------- Техника ----------
    const [unitToRemove, setUnitToRemove] = useState(null);
    // Диалог добавления привлекаемой техники
    const [addUnitOpen, setAddUnitOpen] = useState(false);
    const [unitAddError, setUnitAddError] = useState(null);
    const attachedUnits = call?.units || [];
    const attachedIds = new Set(attachedUnits.map((u) => u.unit_id));
    const availableUnits = Array.isArray(unitsQuery.data) ? unitsQuery.data : (unitsQuery.data?.data || []);

    const allStatuses = Array.isArray(unitStatusesQuery.data) ? unitStatusesQuery.data : [];
    const availableCallsRows = Array.isArray(availableCallsQuery.data) ? availableCallsQuery.data : [];

    const deptsRaw = deptsQuery.data;
    const allDepts = Array.isArray(deptsRaw) ? deptsRaw : (deptsRaw?.data || []);
    const userDeptIds = user?.department_ids || (user?.departments || []).map((d) => d.id) || [];
    const accessibleDepts = user?.can_view_all
        ? allDepts
        : allDepts.filter((d) => userDeptIds.includes(d.id));
    // Подразделения имеют 2 уровня. Разворачиваем иерархию в flat-массив
    // правильного порядка: каждое корневое → сразу его дети.
    // allDepts уже отсортирован по родителю/sort_order/имени (см. departmentService),
    // поэтому порядок детей и корневых сохраняется.
    const flatAccessDepts = useMemo(() => {
        const childrenMap = new Map();
        const deptSet = new Set(accessibleDepts.map((d) => d.id));
        const roots = [];
        for (const d of accessibleDepts) {
            if (d.parent_id && deptSet.has(d.parent_id)) {
                if (!childrenMap.has(d.parent_id)) childrenMap.set(d.parent_id, []);
                childrenMap.get(d.parent_id).push(d);
            } else {
                roots.push(d);
            }
        }
        const flat = [];
        for (const r of roots) {
            flat.push(r);
            flat.push(...(childrenMap.get(r.id) || []));
        }
        return flat;
    }, [accessibleDepts]);
    const filteredDepts = flatAccessDepts.filter(
        (d) => !accessSearch.trim() || String(d.name || '').toLowerCase().includes(accessSearch.toLowerCase())
    );

    const handleApplyUnitStatus = (payload) => {
        const { unit_id, ...data } = payload;
        setUnitErr(null);
        changeUnitStatus.mutate(
            { id: unit_id, data },
            { onError: (e) => setUnitErr({ unitId: unit_id, message: e?.response?.data?.error || 'Ошибка' }) }
        );
    };

    const handleApplyUnitDates = (unit, dates) => {
        // Сохраняем даты через единый endpoint смены статуса (текущий статус техники)
        const id = unit.unit_id;
        setUnitErr(null);
        changeUnitStatus.mutate(
            {
                id,
                data: {
                    status_id: unit.status_id || null,
                    call_id: call.id,
                    dispatch_at: dates.dispatch_at,
                    arrival_at: dates.arrival_at,
                    canceled_at: dates.canceled_at,
                    clear_canceled: !!dates.clear_canceled,
                    return_at: dates.return_at,
                    add_event: false,
                },
            },
            { onError: (e) => setUnitErr({ unitId: id, message: e?.response?.data?.error || 'Ошибка' }) }
        );
    };

    // Открытие диалога добавления техники: всегда запрашиваем свежий список
    // с сервера — статусы техники могли измениться с момента загрузки карточки.
    const openAddUnitDialog = () => {
        setUnitAddError(null);
        setAddUnitOpen(true);
        unitsQuery.refetch();
        unitStatusesQuery.refetch();
    };

    const handleAddUnit = (unitId) => {
        if (!unitId || !call || setUnits.isPending) return;
        if (attachedIds.has(unitId)) return;
        setUnitAddError(null);
        setUnits.mutate(
            { id, unitIds: [...attachedIds, unitId] },
            {
                onError: (e) =>
                    setUnitAddError(e?.response?.data?.error || 'Не удалось добавить технику'),
            }
        );
    };
    const confirmRemoveUnit = () => {
        if (!unitToRemove || !canRemoveUnit) return;
        const next = [...attachedIds].filter((x) => x !== unitToRemove);
        setUnits.mutate({ id, unitIds: next });
        setUnitToRemove(null);
    };

    // ---------- Ход событий ----------
    const [eventOpen, setEventOpen] = useState(false);
    const [eventAt, setEventAt] = useState(nowLocalInput());
    const [eventText, setEventText] = useState('');
    // id редактируемого события; null — диалог в режиме добавления
    const [eventEditId, setEventEditId] = useState(null);
    const [eventToDelete, setEventToDelete] = useState(null);
    const [leaderToDelete, setLeaderToDelete] = useState(null);
    // Открытый список предустановленных должностей РТП (индекс строки или null)
    const [leaderPosOpen, setLeaderPosOpen] = useState(null);
    // Подтверждение удаления средства пожаротушения
    const [fireMeansToDelete, setFireMeansToDelete] = useState(null);
    // Подтверждение удаления звена ГДЗС
    const [gdzsToDelete, setGdzsToDelete] = useState(null);

    const openEventDialog = () => {
        setEventEditId(null);
        setEventAt(nowLocalInput());
        setEventText('');
        setEventOpen(true);
    };
    const openEventEditDialog = (ev) => {
        setEventEditId(ev.id);
        setEventAt(toLocalInput(ev.event_at) || nowLocalInput());
        setEventText(ev.text || '');
        setEventOpen(true);
    };
    const handleAddEvent = () => {
        if (!eventText.trim() || !eventAt || addEvent.isPending || updateEvent.isPending) return;
        const data = { event_at: toIso(eventAt), text: eventText.trim() };
        if (eventEditId) {
            updateEvent.mutate(
                { id, eventId: eventEditId, data },
                {
                    onSuccess: () => {
                        setEventOpen(false);
                        setEventEditId(null);
                    },
                }
            );
            return;
        }
        addEvent.mutate(
            { id, data },
            { onSuccess: () => setEventOpen(false) }
        );
    };

    // ---------- Типовые фразы хода событий ----------
    const templates = Array.isArray(templatesQuery.data) ? templatesQuery.data : [];
    const canManageGlobal = isDeveloper || has('calls.manage_event_templates');
    const [newPhraseText, setNewPhraseText] = useState('');
    const [newPhraseScope, setNewPhraseScope] = useState('personal');
    // Объект фразы, которая подтверждена к удалению: { id, text, ... } или null.
    const [templateToDelete, setTemplateToDelete] = useState(null);

    const addPhraseToText = (text) =>
        setEventText((prev) => (prev && prev.trim() ? prev + '\n' : '') + text);

    const canDeleteTemplate = (tpl) =>
        tpl.scope === 'global'
            ? canManageGlobal
            : canManageGlobal || String(tpl.created_by) === String(user?.id);

    // Фраза с таким же текстом уже есть в списке — добавлять нельзя.
    const phraseExists =
        !!newPhraseText.trim() &&
        templates.some(
            (tpl) =>
                String(tpl.text || '').trim().toLowerCase() ===
                newPhraseText.trim().toLowerCase()
        );

    const submitNewPhrase = () => {
        const text = newPhraseText.trim();
        if (!text || createTemplate.isPending) return;
        createTemplate.mutate(
            { text, scope: newPhraseScope },
            {
                onSuccess: () => {
                    setNewPhraseText('');
                    setNewPhraseScope('personal');
                },
                onError: (e) =>
                    setFormError(e?.response?.data?.error || 'Не удалось сохранить фразу'),
            }
        );
    };

    const confirmDeleteTemplate = () => {
        const { id } = templateToDelete || {};
        if (typeof id !== 'string' || !id || deleteTemplate.isPending) return;
        // id приходит из объекта, положенного в состояние кликом по корзине, —
        // гарантированно существующий uuid, никакой расхождений с кэшем.
        deleteTemplate.mutate(id, {
            onSuccess: () => setTemplateToDelete(null),
            onError: () => setTemplateToDelete(null),
        });
    };

    // ---------- Справочник значений поля «Объект» ----------
    const objectTemplates = Array.isArray(objectTemplatesQuery.data) ? objectTemplatesQuery.data : [];
    const canManageGlobalObjects = isDeveloper || has('calls.manage_object_templates');
    const [objectOpen, setObjectOpen] = useState(false);
    const [newObjectName, setNewObjectName] = useState('');
    const [newObjectScope, setNewObjectScope] = useState('personal');
    // Объект значения, подтверждённого к удалению: { id, name, ... } или null.
    const [objectToDelete, setObjectToDelete] = useState(null);

    const canDeleteObject = (tpl) =>
        tpl.scope === 'global'
            ? canManageGlobalObjects
            : canManageGlobalObjects || String(tpl.created_by) === String(user?.id);

    // Значение с таким же текстом уже есть в списке — добавлять нельзя.
    const objectExists =
        !!newObjectName.trim() &&
        objectTemplates.some(
            (tpl) =>
                String(tpl.name || '').trim().toLowerCase() ===
                newObjectName.trim().toLowerCase()
        );

    const submitNewObject = () => {
        const name = newObjectName.trim();
        if (!name || createObjectTemplate.isPending) return;
        createObjectTemplate.mutate(
            { name, scope: newObjectScope },
            {
                onSuccess: () => {
                    setNewObjectName('');
                    setNewObjectScope('personal');
                },
                onError: (e) =>
                    setFormError(e?.response?.data?.error || 'Не удалось сохранить значение'),
            }
        );
    };

    const confirmDeleteObject = () => {
        const { id } = objectToDelete || {};
        if (typeof id !== 'string' || !id || deleteObjectTemplate.isPending) return;
        deleteObjectTemplate.mutate(id, {
            onSuccess: () => setObjectToDelete(null),
            onError: () => setObjectToDelete(null),
        });
    };

    // ---------- Справочник должностей РТП (как значения поля «Объект») ----------
    const rtpPositionTemplates = Array.isArray(rtpPositionsQuery.data) ? rtpPositionsQuery.data : [];
    const canManageGlobalRtpPositions = isDeveloper || has('calls.manage_rtp_positions');
    const [newRtpPositionName, setNewRtpPositionName] = useState('');
    const [newRtpPositionScope, setNewRtpPositionScope] = useState('personal');
    const [rtpPositionToDelete, setRtpPositionToDelete] = useState(null);

    const canDeleteRtpPosition = (tpl) =>
        tpl.scope === 'global'
            ? canManageGlobalRtpPositions
            : canManageGlobalRtpPositions || String(tpl.created_by) === String(user?.id);

    // Должность с таким же текстом уже есть в списке — добавлять нельзя.
    const rtpPositionExists =
        !!newRtpPositionName.trim() &&
        rtpPositionTemplates.some(
            (tpl) =>
                String(tpl.name || '').trim().toLowerCase() ===
                newRtpPositionName.trim().toLowerCase()
        );

    const submitNewRtpPosition = () => {
        const name = newRtpPositionName.trim();
        if (!name || createRtpPositionTemplate.isPending) return;
        createRtpPositionTemplate.mutate(
            { name, scope: newRtpPositionScope },
            {
                onSuccess: () => {
                    setNewRtpPositionName('');
                    setNewRtpPositionScope('personal');
                },
                onError: (e) =>
                    setFormError(e?.response?.data?.error || 'Не удалось сохранить должность'),
            }
        );
    };

    const confirmDeleteRtpPosition = () => {
        const { id } = rtpPositionToDelete || {};
        if (typeof id !== 'string' || !id || deleteRtpPositionTemplate.isPending) return;
        deleteRtpPositionTemplate.mutate(id, {
            onSuccess: () => setRtpPositionToDelete(null),
            onError: () => setRtpPositionToDelete(null),
        });
    };

    // ---------- Уход со страницы с несохранёнными данными ----------
    const blocker = useBlocker(
        ({ currentLocation, nextLocation }) =>
            dirty && currentLocation.pathname !== nextLocation.pathname
    );

    useEffect(() => {
        if (!dirty) return;
        const handler = (e) => {
            e.preventDefault();
            e.returnValue = '';
        };
        window.addEventListener('beforeunload', handler);
        return () => window.removeEventListener('beforeunload', handler);
    }, [dirty]);

    // ---------- Загрузка ----------
    if (callQuery.isLoading && !call) {
        return (
            <div className="flex justify-center items-center h-64">
                <Loader2 className="h-8 w-8 animate-spin text-orange-500" />
            </div>
        );
    }
    if (callQuery.error && !call) {
        return (
            <div className="bg-red-50 text-red-600 p-4 rounded-lg border border-red-200">
                Ошибка загрузки вызова
            </div>
        );
    }
    if (!call) {
        return (
            <div className="bg-red-50 text-red-600 p-4 rounded-lg border border-red-200">
                Вызов не найден
            </div>
        );
    }

    const statusMeta = CALL_STATUS_META[call.status] || { label: call.status, badge: 'bg-slate-500 dark:bg-slate-500/40' };
    const transitions = (CALL_STATUS_TRANSITIONS[call.status] || []).filter(
        (t) => t.value !== 'closed' || canCloseCall
    );

    const selectedCallType = callTypes.find((t) => t.name === formData.type);
    const enabledBlocks = new Set(
        selectedCallType?.blocks ||
        call?.type_blocks ||
        []
    );
    const showBlock = (key) => enabledBlocks.has(key);
    const showEvents = showBlock('events');

    const evacTotal = Number(formData.victims_evacuated_total);
    const evacChildren = Number(formData.victims_evacuated_children);
    const evacInvalid = !isNaN(evacTotal) && !isNaN(evacChildren) && evacTotal > 0 && evacChildren > evacTotal;

    // ---------- Руководители тушения пожара (РТП) ----------
    const fireLeaders = Array.isArray(formData.fire_leaders) ? formData.fire_leaders : [];
    const addFireLeader = () => {
        setField('fire_leaders', [...fireLeaders, { fio: '', position: '' }]);
    };
    const setFireLeader = (idx, field, value) => {
        setField('fire_leaders', fireLeaders.map((row, i) => (i === idx ? { ...row, [field]: value } : row)));
    };
    const confirmRemoveFireLeader = () => {
        if (leaderToDelete == null) return;
        setField('fire_leaders', fireLeaders.filter((_, i) => i !== leaderToDelete));
        setLeaderToDelete(null);
    };

    // ---------- ГДЗС (газодымозащитная служба) ----------
    const gdzsUnits = Array.isArray(formData.gdzs_units) ? formData.gdzs_units : [];
    const addGdzsUnit = () => {
        setField('gdzs_units', [...gdzsUnits, { subdivision: '', people: '', minutes: '' }]);
    };
    const setGdzsUnit = (idx, field, value) => {
        setField('gdzs_units', gdzsUnits.map((row, i) => (i === idx ? { ...row, [field]: value } : row)));
    };
    const confirmRemoveGdzsUnit = () => {
        if (gdzsToDelete == null) return;
        setField('gdzs_units', gdzsUnits.filter((_, i) => i !== gdzsToDelete));
        setGdzsToDelete(null);
    };
    const totalGdzsPeople = gdzsUnits.reduce((sum, r) => sum + (Number(r.people) || 0), 0);
    const totalGdzsMinutes = gdzsUnits.reduce((sum, r) => sum + (Number(r.minutes) || 0), 0);

    // ---------- Средства пожаротушения (справочник из БД) ----------
    const meansRows = Array.isArray(formData.fire_extinguishing_means) ? formData.fire_extinguishing_means : [];
    const fireMeanDef = (name) => fireMeansDict.find((m) => m.name === name) || null;
    const addFireMeans = (name) => {
        const def = fireMeanDef(name);
        if (!def) return;
        // Одно и то же средство нельзя добавить повторно, если у него нет свободного текста
        if (!def.has_text && meansRows.some((r) => r.name === def.name)) return;
        // Уникальный ключ, который переживает сохранение/перезагрузку
        const uid = `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
        setField('fire_extinguishing_means', [...meansRows, {
            uid,
            name: def.name,
            qty: def.has_qty ? 1 : null,
            text: def.has_text ? '' : null,
        }]);
    };
    const setFireMeans = (idx, field, value) => {
        setField('fire_extinguishing_means', meansRows.map((r, i) => (i === idx ? { ...r, [field]: value } : r)));
    };
    const confirmRemoveFireMeans = () => {
        if (!fireMeansToDelete) return;
        setField('fire_extinguishing_means', meansRows.filter((r) => r.uid !== fireMeansToDelete));
        setFireMeansToDelete(null);
    };
    const fireMeansRowName = (uid) => {
        const row = meansRows.find((r) => r.uid === uid);
        return row ? (row.name || 'Средство') : 'Средство';
    };
    // Доступные для добавления: уже добавленные скрываем (кроме средств со свободным текстом)
    const addedMeansNames = new Set(meansRows.map((r) => r.name));
    const meansSelectOptions = fireMeansDict
        .filter((m) => m.has_text || !addedMeansNames.has(m.name))
        .map((m) => ({ value: m.name, label: m.name, search: m.name.toLowerCase() }));

    return (
        <div className="space-y-4">
            {/* Шапка — фиксированная при скролле, ниже меню сайта */}
            <div className="sticky top-16 z-30 -mx-4 px-4 py-2 bg-white/95 backdrop-blur border-b border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 flex-wrap">
                        <Button variant="ghost" onClick={() => navigate('/calls')} className="rounded-lg h-8 w-8 p-0" title="К списку вызовов">
                            <ArrowLeft className="h-4 w-4" />
                        </Button>
                        <h1 className="text-xl font-bold text-slate-800 flex items-center gap-2">
                            <Siren className="h-5 w-5 text-red-500" /> Вызов
                        </h1>
                        <Badge className={`${statusMeta.badge} text-white`}>{statusMeta.label}</Badge>
                        {dirty && <Badge className="bg-amber-500 text-white">есть несохранённые изменения</Badge>}
                        {call.creator_username && (
                            <span className="text-sm text-slate-500 flex items-center gap-1">
                                <User className="h-3.5 w-3.5 text-slate-400" />
                                Создал: <span className="font-medium text-slate-700 max-w-[200px] block overflow-hidden text-ellipsis whitespace-nowrap">
  {call.creator_username}
</span>
                            </span>
                        )}
                        {(call.call_code || canEditIdentity) && (
                            <span
                                className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-700"
                                title={`Вызов №${call.number}`}
                            >
                                <span
                                    className="inline-block h-3.5 w-3.5 rounded-sm border border-slate-300"
                                    style={{ backgroundColor: call.color || '#e42525' }}
                                />
                                {call.call_code || '—'}
                                {canEditIdentity && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setIdentityError('');
                                            setIdentityOpen(true);
                                        }}
                                        className="ml-0.5 text-slate-400 hover:text-orange-600"
                                        title="Изменить идентификатор и цвет"
                                    >
                                        <Pencil className="h-3.5 w-3.5" />
                                    </button>
                                )}
                            </span>
                        )}
                        <div
                            className="inline-flex items-center gap-1.5 text-sm"
                            title={
                                !call.closed_at
                                    ? 'Дата закрытия проставляется автоматически при первом закрытии вызова'
                                    : canEditCloseDate
                                        ? 'Дата закрытия вызова'
                                        : 'Изменять дату закрытия может пользователь с правом «Дата закрытия вызова»'
                            }
                        >
                            <span className="text-slate-500 whitespace-nowrap">Дата закрытия:</span>
                            <Input
                                id="closed_at"
                                type="datetime-local"
                                step="60"
                                value={closedAtDraft}
                                onChange={(e) => {
                                    setClosedAtDraft(e.target.value);
                                    setCloseDateError('');
                                }}
                                disabled={!canEditCloseDateValue || updateCloseDate.isPending}
                                className="h-8 w-[190px] rounded-lg text-xs"
                            />
                            {canEditCloseDateValue && closedAtDirty && (
                                <Button
                                    type="button"
                                    size="sm"
                                    onClick={handleSaveCloseDate}
                                    disabled={updateCloseDate.isPending}
                                    className="h-8 rounded-lg px-2"
                                    title="Сохранить дату закрытия"
                                >
                                    {updateCloseDate.isPending
                                        ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                        : <Save className="h-3.5 w-3.5" />}
                                </Button>
                            )}
                        </div>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                        {callStatus === 'deleted' && canRestoreCall && (
                            <Button
                                variant="outline"
                                onClick={() => {
                                    setFormError('');
                                    restoreCall.mutate(call.id, {
                                        onError: (err) =>
                                            setFormError(
                                                err?.response?.data?.error || 'Ошибка восстановления вызова'
                                            ),
                                    });
                                }}
                                disabled={restoreCall.isPending || hardDeleteCall.isPending}
                                className="rounded-lg border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 hover:text-amber-900"
                                title="Восстановить вызов"
                            >
                                {restoreCall.isPending
                                    ? <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                                    : <RotateCcw className="h-4 w-4 mr-2" />}
                                Восстановить
                            </Button>
                        )}
                        {callStatus === 'deleted' && canHardDeleteCall && (
                            <Button
                                variant="outline"
                                onClick={() => {
                                    setFormError('');
                                    setHardDeleteConfirmOpen(true);
                                }}
                                disabled={hardDeleteCall.isPending || restoreCall.isPending}
                                className="rounded-lg border-red-300 bg-red-50 text-red-700 hover:bg-red-100 hover:text-red-800"
                                title="Удалить вызов безвозвратно из базы данных"
                            >
                                <Trash2 className="h-4 w-4 mr-2" /> Удалить безвозвратно
                            </Button>
                        )}
                        {canDeleteCall && callStatus !== 'deleted' && (
                            <Button
                                variant="outline"
                                onClick={() => setDeleteConfirmOpen(true)}
                                className="rounded-lg border-red-200 text-red-600 hover:bg-red-50 hover:text-red-700 hover:border-red-300"
                                title="Удалить вызов"
                            >
                                <Trash2 className="h-4 w-4 mr-2" /> Удалить
                            </Button>
                        )}
                        <Button variant="outline" onClick={() => setHistoryOpen(true)} className="rounded-lg border-slate-200 h-9 w-9 p-0 hover:bg-orange-50 hover:text-orange-600 hover:border-orange-200" title="История редактирования вызова">
                            <History className="h-4 w-4" />
                        </Button>
                        {callStatus !== 'deleted' && (
                            <Button variant="outline" onClick={() => setAccessOpen(true)} className="rounded-lg border-slate-200 hover:bg-orange-50 hover:text-orange-600 hover:border-orange-200" title="Настроить доступ к вызову">
                                <Shield className="h-4 w-4 mr-2" /> Доступ
                            </Button>
                        )}
                        {canChangeStatus && transitions.map((t) => {
                            const colorCls = t.value === 'closed'
                                ? 'bg-gradient-to-r from-green-500 to-emerald-600 hover:from-green-600 hover:to-emerald-700 text-white hover:text-white border-transparent'
                                : t.value === 'report_preparation'
                                    ? 'bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700 text-white hover:text-white border-transparent'
                                    : '';
                            return (
                                <Button key={t.value} variant="outline" onClick={() => setStatusConfirm(t)} className={`rounded-lg ${colorCls}`}>{t.label}</Button>
                            );
                        })}
                        {canEdit && (
                            <Button onClick={handleSave} disabled={updateCall.isPending || !dirty || victimsInvalid} title={victimsInvalid ? 'Исправьте количество детей (не больше общего числа)' : undefined} className="rounded-lg bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700">
                                {updateCall.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
                                Сохранить
                            </Button>
                        )}
                    </div>
                </div>
                {callStatus === 'deleted' && (
                    <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 px-3 py-2 text-sm">
                        <span className="font-medium">Вызов удалён.</span>{' '}
                        <span className="break-words">
                            Такой вызов не учитывается в списках, мониторинге, журналах и отчётах.
                            {canRestoreCall
                                ? ' Нажмите «Восстановить», чтобы вернуть его в работу.'
                                : ' Восстановить его может пользователь с правом «Восстановление удалённых вызовов».'}
                        </span>
                    </div>
                )}
                {closeDateError && (
                    <div className="mt-2 rounded-lg border border-red-200 bg-red-50 text-red-700 px-3 py-2 text-sm">
                        {closeDateError}
                    </div>
                )}
                {formError && (
                    <div className="mt-2 rounded-lg border border-red-200 bg-red-50 text-red-700 px-3 py-2 text-sm flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="font-medium">Не удалось сохранить:</span>
                        <span className="break-words">{formError}</span>
                    </div>
                )}
            </div>

            <div className={`grid gap-6 ${showEvents ? 'lg:grid-cols-3' : 'lg:grid-cols-1'}`}>
                {/* ---------- Левая колонка ---------- */}
                <div className={`${showEvents ? 'lg:col-span-2' : ''} space-y-4`}>
                    {/* Общая информация (включая описание) */}
                    <div className="rounded-xl border border-slate-200 bg-white shadow-[3px_5px_11px_1px_#0000002e] p-4">
                        <h2 className="text-base font-semibold text-slate-700 mb-3">Общая информация</h2>
                        <div className="grid gap-3 sm:grid-cols-2">
                            <div className="space-y-2 sm:col-span-2">
                                <Label htmlFor="address">Адрес места происшествия</Label>
                                <div className="flex items-center gap-2">
                                    <div className="flex-1 min-w-0">
                                        <AddressAutocomplete
                                            id="address"
                                            placeholder="Адрес"
                                            value={formData.address}
                                            onChange={(v) => setField('address', v)}
                                            disabled={!canEdit}
                                            enabled={enableAddressAutocomplete}
                                        />
                                    </div>
                                    {showMapButton && (
                                        <a
                                            href={mapUrl}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            title="Открыть карту"
                                            className="h-9 w-9 shrink-0 rounded-lg border border-slate-200 flex items-center justify-center text-orange-600 hover:bg-orange-50 hover:text-orange-700 transition-colors"
                                        >
                                            <MapIcon className="h-4 w-4" />
                                        </a>
                                    )}
                                </div>
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="type">Тип вызова</Label>
                                <NativeSelect value={formData.type} onChange={(e) => setField('type', e.target.value)} disabled={!canEdit} className="w-full">
                                    {callTypes.map((t) => <NativeSelectOption key={t.name} value={t.name}>{t.name}</NativeSelectOption>)}
                                </NativeSelect>
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="object_name">Объект</Label>
                                <div className="relative">
                                    <div className="flex items-center gap-1.5">
                                        <Input
                                            id="object_name"
                                            // Отключаем браузерное автодополнение/автозаполнение
                                            // (как в поле «Адрес» — AddressAutocomplete)
                                            autoComplete="off"
                                            autoCorrect="off"
                                            spellCheck={false}
                                            value={formData.object_name || ''}
                                            disabled={!canEdit}
                                            onChange={(e) => setField('object_name', e.target.value)}
                                            onBlur={() => {
                                                const raw = formData.object_name || '';
                                                const trimmed = raw.trim();
                                                // Помечаем несохранённые изменения только если
                                                // действительно было что обрезать.
                                                if (trimmed !== raw) setField('object_name', trimmed);
                                            }}
                                            placeholder="Выберите из списка или введите своё"
                                            className="flex-1 min-w-0 rounded-lg"
                                        />
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            disabled={!canEdit}
                                            onClick={() => setObjectOpen((v) => !v)}
                                            title="Предустановленные значения"
                                            className="h-9 w-9 shrink-0 p-0 rounded-lg"
                                        >
                                            <ChevronDown className={`h-4 w-4 transition-transform ${objectOpen ? 'rotate-180' : ''}`} />
                                        </Button>
                                    </div>
                                    {objectOpen && (
                                        <div className="absolute left-0 right-0 z-30 mt-1 rounded-lg border border-slate-200 bg-white shadow-lg">
                                            <div className="max-h-44 overflow-y-auto p-1">
                                                {objectTemplates.length === 0 && (
                                                    <p className="px-2 py-1 text-xs text-slate-400">Пока нет доступных значений.</p>
                                                )}
                                                {objectTemplates.map((tpl) => (
                                                    <div key={tpl.id} className="flex items-center gap-1 rounded-md px-1 py-0.5 hover:bg-slate-100">
                                                        {tpl.scope === 'global' && (
                                                            <span className="shrink-0 text-sky-500" title="Доступно всем">
                                                                <Globe className="h-3 w-3" />
                                                            </span>
                                                        )}
                                                        <button
                                                            type="button"
                                                            onClick={() => { setField('object_name', tpl.name); setObjectOpen(false); }}
                                                            className="flex-1 min-w-0 text-left text-sm truncate hover:text-orange-600"
                                                            title="Подставить значение"
                                                        >
                                                            {tpl.name}
                                                        </button>
                                                        {canDeleteObject(tpl) && (
                                                            <button
                                                                type="button"
                                                                onClick={() => setObjectToDelete(tpl)}
                                                                className="h-5 w-5 shrink-0 text-red-500 hover:text-red-700"
                                                                title="Удалить значение"
                                                            >
                                                                <Trash2 className="h-3.5 w-3.5" />
                                                            </button>
                                                        )}
                                                    </div>
                                                ))}
                                            </div>
                                            {canEdit && (
                                                <div className="border-t border-slate-200 p-2 space-y-1.5">
                                                    <Input
                                                        value={newObjectName}
                                                        autoComplete="off"
                                                        autoCorrect="off"
                                                        spellCheck={false}
                                                        onChange={(e) => setNewObjectName(e.target.value)}
                                                        onKeyDown={(e) => { if (e.key === 'Enter') submitNewObject(); }}
                                                        placeholder="Новое значение..."
                                                        className="w-full rounded-lg"
                                                    />
                                                    <div className="flex items-center gap-1.5">
                                                        {canManageGlobalObjects && (
                                                            <NativeSelect
                                                                value={newObjectScope}
                                                                onChange={(e) => setNewObjectScope(e.target.value)}
                                                                className="flex-1 rounded-lg"
                                                            >
                                                                <NativeSelectOption value="personal">Для себя</NativeSelectOption>
                                                                <NativeSelectOption value="global">Для всех</NativeSelectOption>
                                                            </NativeSelect>
                                                        )}
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            onClick={submitNewObject}
                                                            disabled={createObjectTemplate.isPending || !newObjectName.trim() || objectExists}
                                                            title={objectExists ? 'Значение уже есть в списке' : undefined}
                                                            className="flex-1 whitespace-nowrap rounded-lg"
                                                        >
                                                            <Plus className="h-3.5 w-3.5 mr-1" />Добавить
                                                        </Button>
                                                    </div>
                                                    {objectExists && (
                                                        <p className="text-[11px] text-amber-600">Такое значение уже есть в списке</p>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            </div>
                            <DateTimeField id="message_received_at" label="Время получения сообщения" value={formData.message_received_at} onChange={(v) => setField('message_received_at', v)} disabled={!canEdit} locked={!canEditSetTimes && !!call?.message_received_at} onFocusSetNow={() => setFieldNow('message_received_at')} />
                        </div>
                        <div className="space-y-2 mt-3">
                            <Label htmlFor="description">Описание</Label>
                            <Textarea id="description" rows={4} placeholder="Описание вызова..." value={formData.description} onChange={(e) => setField('description', e.target.value)} disabled={!canEdit} className="rounded-lg" />
                        </div>
                    </div>

                    {/* Привлекаемая техника */}
                    {showBlock('units') && (
                    <div className="rounded-xl border border-slate-200 bg-white shadow-[3px_5px_11px_1px_#0000002e] p-4">
                        <h2 className="text-base font-semibold text-slate-700 mb-3">Привлекаемая техника МЧС</h2>
                        {canEdit && (
                            <Button
                                type="button"
                                variant="outline"
                                onClick={openAddUnitDialog}
                                className="rounded-lg mb-3"
                            >
                                <Plus className="h-4 w-4 mr-1.5" />
                                Добавить технику
                            </Button>
                        )}
                        {!canEdit && !attachedUnits.length && <p className="text-sm text-slate-400">Техника не привлекалась</p>}
                        {attachedUnits.map((u) => (
                            <UnitCallControl
                                key={u.unit_id}
                                unit={u}
                                statuses={allStatuses}
                                calls={availableCallsRows}
                                canEdit={canEdit}
                                currentCallId={call.id}
                                callStatus={call.status}
                                canEditSetTimes={canEditSetTimes}
                                onRemove={canRemoveUnit ? () => setUnitToRemove(u.unit_id) : null}
                                onSubmitStatus={handleApplyUnitStatus}
                                onSubmitDates={handleApplyUnitDates}
                                pending={changeUnitStatus.isPending}
                                error={unitErr && unitErr.unitId === u.unit_id ? unitErr.message : null}
                            />
                        ))}
                    </div>
                    )}

                    {/* Руководители тушения пожара */}
                    {showBlock('fire_leaders') && (
                        <div className="rounded-xl border border-slate-200 bg-white shadow-[3px_5px_11px_1px_#0000002e] p-4">
                            <h2 className="text-base font-semibold text-slate-700 mb-3">Руководители тушения пожара</h2>
                            <div className="space-y-2">
                                {fireLeaders.length === 0 && !canEdit && (
                                    <p className="text-sm text-slate-400">Руководители не указаны</p>
                                )}
                                {fireLeaders.map((row, idx) => (
                                    <div key={idx} className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-2">
                                        <span className="shrink-0 rounded-md bg-slate-100 px-2 py-1.5 text-xs font-semibold text-slate-700 whitespace-nowrap">
                                            РТП {idx + 1}
                                        </span>
                                        <Input
                                            value={row.fio || ''}
                                            disabled={!canEdit}
                                            onChange={(e) => setFireLeader(idx, 'fio', e.target.value)}
                                            placeholder="ФИО"
                                            className="flex-1 min-w-0 rounded-lg"
                                        />
                                        <div className="relative flex-1 min-w-0">
                                            <div className="flex items-center gap-1.5">
                                                <Input
                                                    value={row.position || ''}
                                                    disabled={!canEdit}
                                                    autoComplete="off"
                                                    autoCorrect="off"
                                                    spellCheck={false}
                                                    onChange={(e) => setFireLeader(idx, 'position', e.target.value)}
                                                    onBlur={() => {
                                                        const raw = row.position || '';
                                                        const trimmed = raw.trim();
                                                        if (trimmed !== raw) setFireLeader(idx, 'position', trimmed);
                                                    }}
                                                    placeholder="Выберите из списка или введите своё"
                                                    className="flex-1 min-w-0 rounded-lg"
                                                />
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    disabled={!canEdit}
                                                    onClick={() => setLeaderPosOpen((v) => (v === idx ? null : idx))}
                                                    title="Предустановленные должности"
                                                    className="h-9 w-9 shrink-0 p-0 rounded-lg"
                                                >
                                                    <ChevronDown className={`h-4 w-4 transition-transform ${leaderPosOpen === idx ? 'rotate-180' : ''}`} />
                                                </Button>
                                            </div>
                                            {leaderPosOpen === idx && (
                                                <div className="absolute left-0 right-0 z-30 mt-1 rounded-lg border border-slate-200 bg-white shadow-lg">
                                                    <div className="max-h-60 overflow-y-auto p-1">
                                                        {rtpPositionTemplates.length === 0 && (
                                                            <p className="px-2 py-1 text-xs text-slate-400">Пока нет доступных значений.</p>
                                                        )}
                                                        {rtpPositionTemplates.map((tpl) => (
                                                            <div key={tpl.id} className="flex items-center gap-1 rounded-md px-1 py-0.5 hover:bg-slate-100">
                                                                {tpl.scope === 'global' && (
                                                                    <span className="shrink-0 text-sky-500" title="Доступно всем">
                                                                        <Globe className="h-3 w-3" />
                                                                    </span>
                                                                )}
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        setFireLeader(idx, 'position', tpl.name);
                                                                        setLeaderPosOpen(null);
                                                                    }}
                                                                    className="flex-1 min-w-0 text-left text-sm truncate hover:text-orange-600"
                                                                    title="Подставить должность"
                                                                >
                                                                    {tpl.name}
                                                                </button>
                                                                {canDeleteRtpPosition(tpl) && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => setRtpPositionToDelete(tpl)}
                                                                        className="h-5 w-5 shrink-0 text-red-500 hover:text-red-700"
                                                                        title="Удалить значение"
                                                                    >
                                                                        <Trash2 className="h-3.5 w-3.5" />
                                                                    </button>
                                                                )}
                                                            </div>
                                                        ))}
                                                    </div>
                                                    {canEdit && (
                                                        <div className="border-t border-slate-200 p-2 space-y-1.5">
                                                            <Input
                                                                value={newRtpPositionName}
                                                                autoComplete="off"
                                                                autoCorrect="off"
                                                                spellCheck={false}
                                                                onChange={(e) => setNewRtpPositionName(e.target.value)}
                                                                onKeyDown={(e) => { if (e.key === 'Enter') submitNewRtpPosition(); }}
                                                                placeholder="Новая должность..."
                                                                className="w-full rounded-lg"
                                                            />
                                                            <div className="flex items-center gap-1.5">
                                                                {canManageGlobalRtpPositions && (
                                                                    <NativeSelect
                                                                        value={newRtpPositionScope}
                                                                        onChange={(e) => setNewRtpPositionScope(e.target.value)}
                                                                        className="flex-1 rounded-lg"
                                                                    >
                                                                        <NativeSelectOption value="personal">Для себя</NativeSelectOption>
                                                                        <NativeSelectOption value="global">Для всех</NativeSelectOption>
                                                                    </NativeSelect>
                                                                )}
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    onClick={submitNewRtpPosition}
                                                                    disabled={createRtpPositionTemplate.isPending || !newRtpPositionName.trim() || rtpPositionExists}
                                                                    title={rtpPositionExists ? 'Такая должность уже есть в списке' : undefined}
                                                                    className="flex-1 whitespace-nowrap rounded-lg"
                                                                >
                                                                    <Plus className="h-3.5 w-3.5 mr-1" />Добавить
                                                                </Button>
                                                            </div>
                                                            {rtpPositionExists && (
                                                                <p className="text-[11px] text-amber-600">Такая должность уже есть в списке</p>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                        {canEdit && (
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                onClick={() => setLeaderToDelete(idx)}
                                                className="h-7 w-7 p-0 text-red-500 hover:text-red-700"
                                                title="Удалить"
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                            </Button>
                                        )}
                                    </div>
                                ))}
                                {canEdit && (
                                    <Button type="button" variant="outline" size="sm" onClick={addFireLeader} className="rounded-lg">
                                        <Plus className="h-4 w-4 mr-1" /> Добавить РТП
                                    </Button>
                                )}
                            </div>
                        </div>
                    )}

                    {/* ГДЗС (газодымозащитная служба) */}
                    {showBlock('gdzs') && (
                        <div className="rounded-xl border border-slate-200 bg-white shadow-[3px_5px_11px_1px_#0000002e] p-4">
                            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                                <h2 className="text-base font-semibold text-slate-700">ГДЗС</h2>
                                <div className="flex items-center gap-2">
                                    <span className="text-sm font-medium text-slate-700">Использование ГДЗС</span>
                                    <Switch
                                        checked={!!formData.gdzs_used}
                                        disabled={!canEdit}
                                        onCheckedChange={(v) => setField('gdzs_used', v)}
                                        aria-label="Использование ГДЗС"
                                    />
                                </div>
                            </div>
                            {formData.gdzs_used && (
                                <div className="space-y-2">
                                    {gdzsUnits.length === 0 && !canEdit && (
                                        <p className="text-sm text-slate-400">Звенья не указаны</p>
                                    )}
                                    {gdzsUnits.map((row, idx) => (
                                        <div key={idx} className="flex flex-wrap items-center gap-2 sm:flex-nowrap sm:gap-3 rounded-lg border border-slate-200 bg-white p-2">
                                            <span className="shrink-0 rounded-md bg-slate-100 px-2 py-1.5 text-xs font-semibold text-slate-700 whitespace-nowrap">
                                                Звено {idx + 1}
                                            </span>
                                            <Input
                                                value={row.subdivision || ''}
                                                disabled={!canEdit}
                                                onChange={(e) => setGdzsUnit(idx, 'subdivision', e.target.value)}
                                                placeholder="Подразделение"
                                                title="Подразделение"
                                                className="flex-1 min-w-[150px] rounded-lg"
                                            />
                                            <div className="flex-1 min-w-[120px] flex items-center gap-2">
                                                <Input
                                                    type="number"
                                                    min="0"
                                                    value={row.people ?? ''}
                                                    disabled={!canEdit}
                                                    onChange={(e) => setGdzsUnit(idx, 'people', e.target.value)}
                                                    placeholder="Количество человек"
                                                    className="w-full rounded-lg"
                                                />
                                                <span className="text-xs text-slate-500 whitespace-nowrap">чел.</span>
                                            </div>
                                            <div className="flex-1 min-w-0 flex items-center gap-2">
                                                <Input
                                                    type="number"
                                                    min="0"
                                                    value={row.minutes ?? ''}
                                                    disabled={!canEdit}
                                                    onChange={(e) => setGdzsUnit(idx, 'minutes', e.target.value)}
                                                    placeholder="Время работы"
                                                    className="w-full rounded-lg"
                                                />
                                                <span className="text-xs text-slate-500 whitespace-nowrap">мин.</span>
                                            </div>
                                            {canEdit && (
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => setGdzsToDelete(idx)}
                                                    className="h-7 w-7 p-0 text-red-500 hover:text-red-700"
                                                    title="Удалить"
                                                >
                                                    <Trash2 className="h-3.5 w-3.5" />
                                                </Button>
                                            )}
                                        </div>
                                    ))}
                                    {canEdit && (
                                        <Button type="button" variant="outline" size="sm" onClick={addGdzsUnit} className="rounded-lg">
                                            <Plus className="h-4 w-4 mr-1" /> Добавить звено
                                        </Button>
                                    )}
                                    {gdzsUnits.length > 0 && (
                                        <div className="grid gap-2 sm:grid-cols-2 mt-1">
                                            <div className="flex items-center justify-between rounded-lg bg-sky-50 border border-sky-200 px-3 py-2">
                                                <span className="text-sm font-medium text-slate-700">Общее количество человек ГДЗС</span>
                                                <span className="text-base font-bold text-sky-700">{totalGdzsPeople}</span>
                                            </div>
                                            <div className="flex items-center justify-between rounded-lg bg-sky-50 border border-sky-200 px-3 py-2">
                                                <span className="text-sm font-medium text-slate-700">Общее время работы ГДЗС</span>
                                                <span className="text-base font-bold text-sky-700">{totalGdzsMinutes} мин.</span>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                    {/* Оперативно-тактическая обстановка и объекты пожара */}
                    {showBlock('tactical') && (
                        <div className="rounded-xl border border-slate-200 bg-white shadow-[3px_5px_11px_1px_#0000002e] p-4">
                            <h2 className="text-base font-semibold text-slate-700 mb-3">Оперативно-тактическая обстановка и объекты пожара</h2>
                            <div className="grid gap-3 sm:grid-cols-2">
                                <div className="space-y-2">
                                    <Label htmlFor="rank">Ранг вызова</Label>
                                    <NativeSelect value={formData.rank} onChange={(e) => setField('rank', e.target.value)} disabled={!canEdit} className="w-full">
                                        <NativeSelectOption value="">Не указан</NativeSelectOption>
                                        {CALL_RANKS.map((r) => <NativeSelectOption key={r} value={r}>{r}</NativeSelectOption>)}
                                    </NativeSelect>
                                </div>
                                <DateTimeField id="first_barrel_at" label="Подача 1-го ствола" value={formData.first_barrel_at} onChange={(v) => setField('first_barrel_at', v)} disabled={!canEdit} locked={!canEditSetTimes && !!call?.first_barrel_at} onFocusSetNow={() => setFieldNow('first_barrel_at')} />
                            </div>
                            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 mt-3">
                                <DateTimeField id="localization_at" label="Локализация пожара" value={formData.localization_at} onChange={(v) => setField('localization_at', v)} disabled={!canEdit} locked={!canEditSetTimes && !!call?.localization_at} onFocusSetNow={() => setFieldNow('localization_at')} />
                                <DateTimeField id="open_fire_eliminated_at" label="Ликвидация открытого горения" value={formData.open_fire_eliminated_at} onChange={(v) => setField('open_fire_eliminated_at', v)} disabled={!canEdit} locked={!canEditSetTimes && !!call?.open_fire_eliminated_at} onFocusSetNow={() => setFieldNow('open_fire_eliminated_at')} />
                                <DateTimeField id="fire_eliminated_at" label="Ликвидация пожара" value={formData.fire_eliminated_at} onChange={(v) => setField('fire_eliminated_at', v)} disabled={!canEdit} locked={!canEditSetTimes && !!call?.fire_eliminated_at} onFocusSetNow={() => setFieldNow('fire_eliminated_at')} />
                            </div>
                        </div>
                    )}

                    {/* Средства пожаротушения */}
                    {showBlock('means') && (
                        <div className="rounded-xl border border-slate-200 bg-white shadow-[3px_5px_11px_1px_#0000002e] p-4">
                            <h2 className="text-base font-semibold text-slate-700 mb-3">Средства пожаротушения</h2>
                            <div className="space-y-2">
                                {meansRows.length === 0 && !canEdit && (
                                    <p className="text-sm text-slate-400">Средства не указаны</p>
                                )}
                                {meansRows.map((row, idx) => {
                                    const def = fireMeanDef(row.name);
                                    return (
                                        <div key={row.uid || idx} className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-2">
                                            <span className="flex-1 min-w-0 text-sm text-slate-700 truncate block">{row.name || '—'}</span>
                                            {def?.has_qty ? (
                                                canEdit ? (
                                                    <Input type="number" min="0" value={row.qty ?? ''} onChange={(e) => setFireMeans(idx, 'qty', e.target.value)} className="w-24 rounded-lg" />
                                                ) : (
                                                    <span className="text-sm text-slate-700 shrink-0">{(row.qty == null || row.qty === '') ? '' : `${row.qty} шт.`}</span>
                                                )
                                            ) : def?.has_text ? (
                                                canEdit ? (
                                                    <Input value={row.text || ''} onChange={(e) => setFireMeans(idx, 'text', e.target.value)} placeholder="Что за средство..." className="flex-1 min-w-0 rounded-lg" />
                                                ) : (
                                                    <span className="text-sm text-slate-600 flex-1 min-w-0 truncate block">{row.text || ''}</span>
                                                )
                                            ) : null}
                                            {canEdit && (
                                                <Button variant="ghost" size="sm" onClick={() => setFireMeansToDelete(row.uid)} className="h-7 w-7 p-0 text-red-500 hover:text-red-700" title="Удалить">
                                                    <Trash2 className="h-3.5 w-3.5" />
                                                </Button>
                                            )}
                                        </div>
                                    );
                                })}
                                {canEdit && (
                                    <SearchableSelect
                                        options={meansSelectOptions}
                                        value=""
                                        onChange={addFireMeans}
                                        placeholder="Добавить средство..."
                                        emptyText="Нет доступных средств"
                                    />
                                )}
                            </div>
                        </div>
                    )}

                    {/* Категорирование пожара */}
                    {showBlock('category') && (
                        <div className="rounded-xl border border-slate-200 bg-white shadow-[3px_5px_11px_1px_#0000002e] p-4">
                            <h2 className="text-base font-semibold text-slate-700 mb-3">Категорирование пожара</h2>
                            <div className="grid gap-3 sm:grid-cols-2">
                                <div className="space-y-2">
                                    <Label>Местность</Label>
                                    <NativeSelect value={formData.area_type || 'urban'} onChange={(e) => setField('area_type', e.target.value)} disabled={!canEdit} className="w-full">
                                        {AREA_TYPES.map((a) => <NativeSelectOption key={a.value} value={a.value}>{a.label}</NativeSelectOption>)}
                                    </NativeSelect>
                                </div>
                                <div className="space-y-2">
                                    <Label>Категория пожара</Label>
                                    <NativeSelect value={cat1 ? cat1.id : ''} onChange={(e) => handleCategoryChange(e.target.value)} disabled={!canEdit} className="w-full">
                                        <NativeSelectOption value="">Не выбрано</NativeSelectOption>
                                        {(catsByParent['__ROOT__'] || []).map((c) => <NativeSelectOption key={c.id} value={c.id}>{c.code ? c.code + ' ' : ''}{c.name}</NativeSelectOption>)}
                                    </NativeSelect>
                                </div>
                                {cat1 && cat2Options.length > 0 && (
                                    <div className="space-y-2">
                                        <Label>Подкатегория</Label>
                                        <NativeSelect value={cat2 ? cat2.id : ''} onChange={(e) => handleCategoryChange(e.target.value)} disabled={!canEdit} className="w-full">
                                            <NativeSelectOption value="">Не выбрано</NativeSelectOption>
                                            {cat2Options.map((c) => <NativeSelectOption key={c.id} value={c.id}>{c.name}</NativeSelectOption>)}
                                        </NativeSelect>
                                    </div>
                                )}
                                {cat2 && cat3Options.length > 0 && (
                                    <div className="space-y-2">
                                        <Label>Пункт</Label>
                                        <NativeSelect value={cat3 ? cat3.id : ''} onChange={(e) => handleCategoryChange(e.target.value)} disabled={!canEdit} className="w-full">
                                            <NativeSelectOption value="">Не выбрано</NativeSelectOption>
                                            {cat3Options.map((c) => <NativeSelectOption key={c.id} value={c.id}>{c.name}</NativeSelectOption>)}
                                        </NativeSelect>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* Причина пожара */}
                    {showBlock('cause') && (
                        <div className="rounded-xl border border-slate-200 bg-white shadow-[3px_5px_11px_1px_#0000002e] p-4">
                            <h2 className="text-base font-semibold text-slate-700 mb-3">Причина пожара</h2>
                            <div className="grid gap-3 sm:grid-cols-2 items-end">
                                <div className="space-y-2">
                                    <Label htmlFor="fire_cause">Причина</Label>
                                    <NativeSelect value={formData.fire_cause_id || ''} onChange={(e) => setField('fire_cause_id', e.target.value)} disabled={!canEdit} className="w-full">
                                        <NativeSelectOption value="">Не указана</NativeSelectOption>
                                        {causeOptions.map((c) => <NativeSelectOption key={c.value} value={c.value}>{c.label}</NativeSelectOption>)}
                                    </NativeSelect>
                                </div>
                                {isOtherCause && (
                                    <div className="space-y-2">
                                        <Label htmlFor="fire_cause_other">Укажите причину</Label>
                                        <Input id="fire_cause_other" value={formData.fire_cause_other || ''} disabled={!canEdit} onChange={(e) => setField('fire_cause_other', e.target.value)} placeholder="Причина..." className="rounded-lg" />
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* Пожар не подлежит учёту */}
                    {showBlock('nonaccount') && (
                        <div className="rounded-xl border border-slate-200 bg-white shadow-[3px_5px_11px_1px_#0000002e] p-4">
                            <label className="flex items-center gap-2 cursor-pointer">
                                <input type="checkbox" checked={!!formData.not_accounted_fire} disabled={!canEdit} onChange={(e) => setField('not_accounted_fire', e.target.checked)} className="h-4 w-4 accent-orange-600" />
                                <span className="text-sm font-medium text-slate-700">Пожар не подлежит учёту</span>
                            </label>
                            {formData.not_accounted_fire && (
                                <div className="space-y-2 mt-3">
                                    <Label>Причина неучёта</Label>
                                    <LongOptionsSelect
                                        value={formData.not_accounted_reason_id || ''}
                                        options={nonAccReasons.map((r) => ({ value: r.id, label: r.name }))}
                                        onChange={(v) => setField('not_accounted_reason_id', v)}
                                        disabled={!canEdit}
                                        placeholder="Выберите..."
                                    />
                                </div>
                            )}
                        </div>
                    )}
{/* Характеристика ДТП */}
                    {showBlock('dtp') && (
                        <div className="rounded-xl border border-slate-200 bg-white shadow-[3px_5px_11px_1px_#0000002e] p-4">
                            <h2 className="text-base font-semibold text-slate-700 mb-3">Характеристика ДТП</h2>
                            <div className="space-y-4">
                                <div className="space-y-2">
                                    <Label htmlFor="dtp_circumstances">Обстоятельства происшествия</Label>
                                    <Textarea id="dtp_circumstances" rows={3} placeholder="Обстоятельства происшествия..." value={formData.dtp_circumstances || ''} disabled={!canEdit} onChange={(e) => setField('dtp_circumstances', e.target.value)} className="rounded-lg" />
                                </div>
                                <VictimsGroup
                                    title="Марки автомобилей участников ДТП"
                                    dataKey="dtp_vehicle_marks"
                                    values={formData}
                                    data={formData.dtp_vehicle_marks || []}
                                    disabled={!canEdit}
                                    inline
                                    onChangeValue={setField}
                                    onChangeData={(k, arr) => setField(k, arr)}
                                    fields={DTP_VEHICLE_FIELDS}
                                    shadow="#ffd9d9"
                                />
                                <div className="space-y-2">
                                    <Label htmlFor="dtp_work_description">Описание выполненных работ на месте происшествия</Label>
                                    <Textarea id="dtp_work_description" rows={3} placeholder="Описание выполненных работ..." value={formData.dtp_work_description || ''} disabled={!canEdit} onChange={(e) => setField('dtp_work_description', e.target.value)} className="rounded-lg" />
                                </div>
                            </div>
                        </div>
                    )}
                    {/* Пострадавшие */}
                    {showBlock('victims') && (
                        <div id="victims-block" className={`rounded-xl border border-slate-200 bg-white shadow-[3px_5px_11px_1px_#0000002e] p-4 transition-all ${flashId === 'victims-block' ? 'ring-2 ring-red-400 animate-pulse' : ''}`}>
                            <h2 className="text-base font-semibold text-slate-700 mb-3">Пострадавшие</h2>
                            <div className="space-y-4">
                                {VICTIM_GROUPS.map((g) => (
                                    <VictimsGroup
                                        key={g.dataKey}
                                        {...g}
                                        title={g.title}
                                        values={formData}
                                        data={formData[g.dataKey] || []}
                                        disabled={!canEdit}
                                        onChangeValue={setField}
                                        onChangeData={(k, arr) => setField(k, arr)}
                                    />
                                ))}
                                <div className="rounded-xl border border-slate-200 bg-white p-4" style={{ boxShadow: 'inset 0px -1px 19px 0px #cae8ff' }}>
                                    <h3 className="text-sm font-semibold text-slate-700 mb-3">Эвакуировано людей, чел.</h3>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                                        <div className="space-y-1">
                                            <Label className="text-xs text-slate-500">Эвакуировано</Label>
                                            <Input type="number" min="0" value={formData.victims_evacuated_total ?? ''} disabled={!canEdit} onChange={handleNumber('victims_evacuated_total')} className="rounded-lg" />
                                        </div>
                                        <div className="space-y-1">
                                            <Label className="text-xs text-slate-500">в т.ч. детей</Label>
                                            <Input type="number" min="0" value={formData.victims_evacuated_children ?? ''} disabled={!canEdit} onChange={handleNumber('victims_evacuated_children')} className={`rounded-lg ${evacInvalid ? 'border-red-400 ring-1 ring-red-300' : ''}`} />
                                        </div>
                                    </div>
                                    {evacInvalid && (
                                        <p className="text-xs text-red-600 mt-1">
                                            Количество детей не может превышать общее количество людей
                                        </p>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Объекты */}
                    {showBlock('objects') && (
                    <div className="rounded-xl border border-slate-200 bg-white shadow-[3px_5px_11px_1px_#0000002e] p-4">
                        <h2 className="text-base font-semibold text-slate-700 mb-3">Объекты</h2>
                        <ObjectParamsBlock
                            objects={formData.objects || []}
                            onChange={(next) => setField('objects', next)}
                            disabled={!canEdit}
                            canManage={canManageObjectParams}
                        />
                    </div>
                    )}

                </div>

                {/* ---------- Правая колонка: ход событий (фиксированная) ---------- */}
                {showEvents && (
                <div className="rounded-xl border border-slate-200 bg-white shadow-[3px_5px_11px_1px_#0000002e] p-4 self-start lg:sticky lg:top-[8.5rem]">
                    <div className="flex items-center justify-between mb-3">
                        <h2 className="text-base font-semibold text-slate-700">Ход событий</h2>
                        {canEdit && (
                            <Button variant="outline" size="sm" onClick={openEventDialog} className="rounded-lg h-8">
                                <Plus className="h-4 w-4 mr-1" /> Добавить
                            </Button>
                        )}
                    </div>
                    <div className="max-h-[60vh] lg:max-h-[calc(100vh-16rem)] overflow-y-auto pr-1">
                        {call.events.length === 0 && <p className="text-sm text-slate-400">Событий пока нет</p>}
                        <div className="space-y-2">
                            {call.events.map((ev) => (
                                <div key={ev.id} className={`rounded-lg border px-3 py-2 transition-colors ${flashEvents.includes(ev.id) ? 'border-amber-300 bg-amber-50 ring-2 ring-amber-300 animate-pulse' : 'border-slate-200 bg-white'}`}>
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="text-[11px] font-semibold text-slate-500 whitespace-nowrap">{formatDateTime(ev.event_at)}</span>
                                        <span className="text-[11px] text-slate-400 truncate flex-1">· {ev.author_username || '—'}</span>
                                        {canEdit && (
                                            <>
                                                <Button variant="ghost" size="sm" onClick={() => openEventEditDialog(ev)} className="h-6 w-6 p-0 text-slate-500 hover:text-slate-800" title="Редактировать событие">
                                                    <Pencil className="h-3.5 w-3.5" />
                                                </Button>
                                                <Button variant="ghost" size="sm" onClick={() => setEventToDelete(ev.id)} className="h-6 w-6 p-0 text-red-500 hover:text-red-700" title="Удалить событие">
                                                    <Trash2 className="h-3.5 w-3.5" />
                                                </Button>
                                            </>
                                        )}
                                    </div>
                                    <p className="text-sm whitespace-pre-wrap mt-1">{ev.text}</p>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
                )}
            </div>

            {/* Подтверждение удаления руководителя тушения пожара */}
            <AlertDialog open={leaderToDelete != null} onOpenChange={(o) => { if (!o) setLeaderToDelete(null); }}>
                <AlertDialogContent className="rounded-2xl">
                    <AlertDialogHeader>
                        <AlertDialogTitle>Удаление руководителя тушения пожара</AlertDialogTitle>
                        <AlertDialogDescription>
                            Удалить РТП {leaderToDelete != null ? leaderToDelete + 1 : ''} из списка? Это действие нельзя отменить.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel className="rounded-lg">Отмена</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={confirmRemoveFireLeader}
                            className="bg-red-600 hover:bg-red-700 rounded-lg"
                        >
                            Удалить
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Подтверждение удаления средства пожаротушения */}
            <AlertDialog open={!!fireMeansToDelete} onOpenChange={(o) => { if (!o) setFireMeansToDelete(null); }}>
                <AlertDialogContent className="rounded-2xl">
                    <AlertDialogHeader>
                        <AlertDialogTitle>Удаление средства пожаротушения</AlertDialogTitle>
                        <AlertDialogDescription>
                            Удалить «{fireMeansToDelete ? fireMeansRowName(fireMeansToDelete) : ''}» из списка? Это действие нельзя отменить.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel className="rounded-lg">Отмена</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={confirmRemoveFireMeans}
                            className="bg-red-600 hover:bg-red-700 rounded-lg"
                        >
                            Удалить
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Редактирование идентификатора и цвета вызова */}
            <CallIdentityDialog
                open={identityOpen}
                onOpenChange={(o) => {
                    setIdentityOpen(o);
                    if (!o) setIdentityError('');
                }}
                call={call}
                pending={updateIdentity.isPending}
                error={identityError}
                onSubmit={(data) => {
                    setIdentityError('');
                    updateIdentity.mutate(
                        { id: call.id, data },
                        {
                            onSuccess: () => setIdentityOpen(false),
                            onError: (e) =>
                                setIdentityError(
                                    e?.response?.data?.error || 'Ошибка сохранения идентификатора'
                                ),
                        }
                    );
                }}
            />

            {/* Подтверждение удаления вызова */}
            <AlertDialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
                <AlertDialogContent className="rounded-2xl">
                    <AlertDialogHeader>
                        <AlertDialogTitle>Удаление вызова</AlertDialogTitle>
                        <AlertDialogDescription>
                            Удалить вызов {call.type || ''} {call.call_code || ''}? Вызов будет переведён в
                            статус «Удалён» и перестанет учитываться в списках, мониторинге, журналах и
                            отчётах. Привязанная техника будет отвязана от вызова. Восстановить вызов сможет
                            пользователь с правом «Восстановление удалённых». Сообщение об удалении будет
                            отправлено в общий чат.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel className="rounded-lg" disabled={deleteCall.isPending}>
                            Отмена
                        </AlertDialogCancel>
                        <AlertDialogAction
                            onClick={(e) => {
                                e.preventDefault();
                                deleteCall.mutate(call.id, {
                                    onSuccess: () => navigate('/calls'),
                                    onError: (err) =>
                                        setFormError(
                                            err?.response?.data?.error || 'Ошибка удаления вызова'
                                        ),
                                });
                            }}
                            disabled={deleteCall.isPending}
                            className="bg-red-600 hover:bg-red-700 rounded-lg"
                        >
                            {deleteCall.isPending ? 'Удаление...' : 'Удалить'}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Красное предупреждение о безвозвратном удалении вызова из БД */}
            <AlertDialog
                open={hardDeleteConfirmOpen}
                onOpenChange={(o) => {
                    if (!o && !hardDeleteCall.isPending) setHardDeleteConfirmOpen(false);
                }}
            >
                <AlertDialogContent className="rounded-2xl border-2 border-red-300 bg-red-50">
                    <AlertDialogHeader>
                        <AlertDialogTitle className="text-red-700">
                            Безвозвратное удаление вызова
                        </AlertDialogTitle>
                        <AlertDialogDescription className="text-red-800">
                            Вызов {call.type || ''} {call.call_code || ''} будет удалён из базы данных
                            без возможности восстановления. Все связанные данные (техника, события,
                            доступы и история) также будут очищены из БД.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel
                            className="rounded-lg"
                            disabled={hardDeleteCall.isPending}
                        >
                            Отмена
                        </AlertDialogCancel>
                        <AlertDialogAction
                            onClick={(e) => {
                                e.preventDefault();
                                hardDeleteCall.mutate(call.id, {
                                    onSuccess: () => navigate('/calls'),
                                    onError: (err) => {
                                        setHardDeleteConfirmOpen(false);
                                        setFormError(
                                            err?.response?.data?.error ||
                                                'Ошибка безвозвратного удаления вызова'
                                        );
                                    },
                                });
                            }}
                            disabled={hardDeleteCall.isPending}
                            className="rounded-lg bg-red-600 hover:bg-red-700"
                        >
                            {hardDeleteCall.isPending ? 'Удаление...' : 'Удалить безвозвратно'}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Подтверждение удаления звена ГДЗС */}
            <AlertDialog open={gdzsToDelete != null} onOpenChange={(o) => { if (!o) setGdzsToDelete(null); }}>
                <AlertDialogContent className="rounded-2xl">
                    <AlertDialogHeader>
                        <AlertDialogTitle>Удаление звена ГДЗС</AlertDialogTitle>
                        <AlertDialogDescription>
                            Удалить Звено {gdzsToDelete != null ? gdzsToDelete + 1 : ''} из списка? Это действие нельзя отменить.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel className="rounded-lg">Отмена</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={confirmRemoveGdzsUnit}
                            className="bg-red-600 hover:bg-red-700 rounded-lg"
                        >
                            Удалить
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Диалог добавления/редактирования события */}
            <Dialog open={eventOpen} onOpenChange={(o) => { setEventOpen(o); if (!o) setEventEditId(null); }}>
                <DialogContent className="sm:max-w-3xl rounded-2xl">
                    <DialogHeader><DialogTitle className="text-xl">{eventEditId ? 'Редактировать ход событий' : 'Добавить ход событий'}</DialogTitle></DialogHeader>
                    <div className="grid sm:grid-cols-2 gap-4 py-4 items-start">
                        {/* Левая колонка: ввод */}
                        <div className="space-y-3">
                            <div className="space-y-2">
                                <Label htmlFor="event_at">Дата и время</Label>
                                <Input id="event_at" type="datetime-local" value={eventAt} onChange={(e) => setEventAt(e.target.value)} className="rounded-lg" />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="event_text">Описание хода</Label>
                                <Textarea id="event_text" rows={6} placeholder="Например: локализация пожара, в помощь отправлена АЦ..." value={eventText} onChange={(e) => setEventText(e.target.value)} className="rounded-lg" />
                            </div>
                        </div>

                        {/* Правая колонка: типовые фразы + добавление */}
                        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 flex flex-col min-w-0">
                            <div className="flex items-center justify-between gap-2">
                                <p className="text-sm font-semibold text-slate-700">Типовые фразы</p>
                                <span className="text-[10px] text-slate-400">клик — добавить в текст</span>
                            </div>
                            <div className="flex-1 min-h-[200px] max-h-[220px] overflow-y-auto mt-1 space-y-1 pr-1">
                                {templates.length === 0 && (
                                    <p className="text-xs text-slate-400">Пока нет доступных фраз.</p>
                                )}
                                {templates.map((tpl) => (
                                    <div key={tpl.id} className="flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1">
                                        <button
                                            type="button"
                                            onClick={() => addPhraseToText(tpl.text)}
                                            title="Добавить в текст"
                                            className="flex-1 min-w-0 text-left text-[11px] truncate font-medium hover:text-orange-600"
                                        >
                                            {tpl.text}
                                        </button>
                                        {canDeleteTemplate(tpl) && (
                                            <button
                                                type="button"
                                                onClick={() => setTemplateToDelete(tpl)}
                                                className="h-5 w-5 shrink-0 p-0 text-red-500 hover:text-red-700"
                                                title="Удалить фразу"
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                            </button>
                                        )}
                                    </div>
                                ))}
                            </div>
                            {canEdit && (
                                <div className="mt-2 border-t border-slate-200 pt-2 space-y-2">
                                    <Input
                                        value={newPhraseText}
                                        onChange={(e) => setNewPhraseText(e.target.value)}
                                        onKeyDown={(e) => { if (e.key === 'Enter') submitNewPhrase(); }}
                                        placeholder="Новая фраза..."
                                        className="w-full rounded-lg"
                                    />
                                    <div className="flex items-center gap-1.5">
                                        {canManageGlobal && (
                                            <NativeSelect
                                                value={newPhraseScope}
                                                onChange={(e) => setNewPhraseScope(e.target.value)}
                                                className="flex-1 rounded-lg"
                                            >
                                                <NativeSelectOption value="personal">Для себя</NativeSelectOption>
                                                <NativeSelectOption value="global">Для всех</NativeSelectOption>
                                            </NativeSelect>
                                        )}
                                        <Button
                                            type="button"
                                            size="sm"
                                            onClick={submitNewPhrase}
                                            disabled={createTemplate.isPending || !newPhraseText.trim() || phraseExists}
                                            title={phraseExists ? 'Фраза уже есть в списке' : undefined}
                                            className="flex-1 whitespace-nowrap rounded-lg"
                                        >
                                            <Plus className="h-3.5 w-3.5 mr-1" />Добавить
                                        </Button>
                                    </div>
                                </div>
                            )}
                            {phraseExists && (
                                <p className="text-[11px] text-amber-600 mt-1">Такая фраза уже есть в списке</p>
                            )}
                        </div>
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => { setEventOpen(false); setEventEditId(null); }} className="rounded-lg">Отмена</Button>
                        <Button type="button" onClick={handleAddEvent} disabled={addEvent.isPending || updateEvent.isPending || !eventText.trim() || !eventAt} className="rounded-lg bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700">{(addEvent.isPending || updateEvent.isPending) ? 'Сохранение...' : eventEditId ? 'Сохранить' : 'Добавить'}</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Подтверждение удаления типовой фразы */}
            <AlertDialog open={!!templateToDelete} onOpenChange={(o) => { if (!o) setTemplateToDelete(null); }}>
                <AlertDialogContent className="rounded-2xl">
                    <AlertDialogHeader>
                        <AlertDialogTitle>Удалить фразу</AlertDialogTitle>
                        <AlertDialogDescription>
                            {templateToDelete ? `Удалить фразу «${templateToDelete.text}» из списка? Это действие нельзя отменить.` : 'Удалить эту типовую фразу из списка? Это действие нельзя отменить.'}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel className="rounded-lg">Отмена</AlertDialogCancel>
                        <AlertDialogAction onClick={confirmDeleteTemplate} className="bg-red-600 hover:bg-red-700 rounded-lg">Удалить</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Диалог подтверждения смены статуса */}
            <AlertDialog open={!!statusConfirm} onOpenChange={(o) => { if (!o) setStatusConfirm(null); }}>
                {statusConfirm && (
                    <AlertDialogContent className="rounded-2xl">
                        <AlertDialogHeader>
                            <AlertDialogTitle>Смена статуса вызова</AlertDialogTitle>
                            <AlertDialogDescription>{statusConfirm.description}</AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                            <AlertDialogCancel className="rounded-lg">Отмена</AlertDialogCancel>
                            <AlertDialogAction onClick={handleConfirmStatus} className="rounded-lg bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700">{statusConfirm.label}</AlertDialogAction>
                        </AlertDialogFooter>
                    </AlertDialogContent>
                )}
            </AlertDialog>

            {/* Диалог добавления привлекаемой техники */}
            <AddUnitDialog
                open={addUnitOpen}
                onOpenChange={(o) => {
                    setAddUnitOpen(o);
                    if (!o) setUnitAddError(null);
                }}
                units={availableUnits}
                attachedIds={attachedIds}
                onAdd={handleAddUnit}
                pending={setUnits.isPending}
                loading={unitsQuery.isLoading}
                refreshing={unitsQuery.isFetching}
                error={unitAddError}
            />

            {/* Подтверждение удаления техники */}
            <AlertDialog open={!!unitToRemove} onOpenChange={(o) => { if (!o) setUnitToRemove(null); }}>
                <AlertDialogContent className="rounded-2xl">
                    <AlertDialogHeader>
                        <AlertDialogTitle>Убрать технику</AlertDialogTitle>
                        <AlertDialogDescription>Убрать эту технику из привлекаемых к вызову?</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel className="rounded-lg">Отмена</AlertDialogCancel>
                        <AlertDialogAction onClick={confirmRemoveUnit} className="bg-red-600 hover:bg-red-700 rounded-lg">Убрать</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Подтверждение удаления события */}
            <AlertDialog open={!!eventToDelete} onOpenChange={(o) => { if (!o) setEventToDelete(null); }}>
                <AlertDialogContent className="rounded-2xl">
                    <AlertDialogHeader>
                        <AlertDialogTitle>Удалить событие</AlertDialogTitle>
                        <AlertDialogDescription>Удалить запись из хода событий? Это действие нельзя отменить.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel className="rounded-lg">Отмена</AlertDialogCancel>
                        <AlertDialogAction onClick={() => { if (eventToDelete) deleteEvent.mutate({ id, eventId: eventToDelete }); setEventToDelete(null); }} className="bg-red-600 hover:bg-red-700 rounded-lg">Удалить</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Подтверждение удаления значения справочника «Объект» */}
            <AlertDialog open={!!objectToDelete} onOpenChange={(o) => { if (!o) setObjectToDelete(null); }}>
                <AlertDialogContent className="rounded-2xl">
                    <AlertDialogHeader>
                        <AlertDialogTitle>Удалить значение</AlertDialogTitle>
                        <AlertDialogDescription>
                            {objectToDelete ? `Удалить значение «${objectToDelete.name}» из списка? Это действие нельзя отменить.` : 'Удалить это значение из списка? Это действие нельзя отменить.'}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel className="rounded-lg">Отмена</AlertDialogCancel>
                        <AlertDialogAction onClick={confirmDeleteObject} className="bg-red-600 hover:bg-red-700 rounded-lg">Удалить</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Подтверждение удаления должности из справочника РТП */}
            <AlertDialog open={!!rtpPositionToDelete} onOpenChange={(o) => { if (!o) setRtpPositionToDelete(null); }}>
                <AlertDialogContent className="rounded-2xl">
                    <AlertDialogHeader>
                        <AlertDialogTitle>Удалить должность</AlertDialogTitle>
                        <AlertDialogDescription>
                            {rtpPositionToDelete
                                ? `Удалить должность «${rtpPositionToDelete.name}» из списка? Это действие нельзя отменить.`
                                : 'Удалить эту должность из списка? Это действие нельзя отменить.'}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel className="rounded-lg">Отмена</AlertDialogCancel>
                        <AlertDialogAction onClick={confirmDeleteRtpPosition} className="bg-red-600 hover:bg-red-700 rounded-lg">Удалить</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Предупреждение о несохранённых данных при уходе */}
            <AlertDialog open={blocker.state === 'blocked'} onOpenChange={(o) => { if (!o) blocker.reset?.(); }}>
                <AlertDialogContent className="rounded-2xl data-[size=default]:sm:max-w-md">
                    <AlertDialogHeader>
                        <AlertDialogTitle>Есть несохранённые изменения</AlertDialogTitle>
                        <AlertDialogDescription>Вы изменили параметры вызова, но не сохранили их. Сохранить изменения перед переходом?</AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <Button variant="outline" onClick={() => blocker.reset?.()} className="rounded-lg">Отмена</Button>
                        <Button variant="outline" onClick={() => blocker.proceed?.()} className="rounded-lg">Не сохранять</Button>
                        <AlertDialogAction onClick={() => { handleSave(); blocker.proceed?.(); }} className="rounded-lg bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700">Сохранить и перейти</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Диалог: история редактирования вызова */}
            <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
                <DialogContent className="sm:max-w-2xl rounded-2xl">
                    <DialogHeader>
                        <DialogTitle className="text-xl flex items-center gap-2">
                            <History className="h-5 w-5 text-orange-500" /> История редактирования
                        </DialogTitle>
                    </DialogHeader>
                    <div className="py-2">
                        {historyQuery.isLoading ? (
                            <div className="py-12 flex items-center justify-center gap-2 text-slate-400">
                                <Loader2 className="h-5 w-5 animate-spin" /> Загрузка...
                            </div>
                        ) : historyQuery.isError ? (
                            <p className="py-10 text-center text-sm text-red-600">Не удалось загрузить историю</p>
                        ) : historyRows.length === 0 ? (
                            <p className="py-10 text-center text-sm text-slate-400">Записей пока нет</p>
                        ) : (
                            <div className="max-h-[60vh] overflow-y-auto space-y-2 pr-1">
                                {historyRows.map((h) => {
                                    const meta = HISTORY_ACTION_META[h.action] || {
                                        label: 'Изменение',
                                        cls: 'bg-slate-100 text-slate-600 border-slate-200',
                                    };
                                    return (
                                        <div key={h.id} className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                                <span className="text-xs font-semibold text-slate-600 whitespace-nowrap">
                                                    {formatDateTime(h.created_at)}
                                                </span>
                                                <span className="inline-flex items-center gap-1 text-xs text-slate-500 min-w-0">
                                                    <User className="h-3 w-3 shrink-0 text-slate-400" />
                                                    <span className="truncate">{h.username || '—'}</span>
                                                </span>
                                            </div>
                                            <div className="mt-1.5 flex items-start gap-2">
                                                <span className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${meta.cls}`}>
                                                    {meta.label}
                                                </span>
                                                <span className="text-sm text-slate-700 break-words">
                                                    {h.note || 'Изменения'}
                                                </span>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setHistoryOpen(false)} className="rounded-lg">Закрыть</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Диалог: доступ к вызову */}
            <Dialog open={accessOpen} onOpenChange={setAccessOpen}>
                <DialogContent className="sm:max-w-lg rounded-2xl">
                    <DialogHeader>
                        <DialogTitle className="text-lg flex items-center gap-2">
                            <Shield className="h-5 w-5 text-orange-500" /> Доступ к вызову
                        </DialogTitle>
                    </DialogHeader>
                    <div className="py-3 space-y-3">
                        <p className="text-xs text-slate-500">
                            Выберите подразделения которые могут видеть и редактировать карточку данного вызова. Пользователи с повышенными правами, могут видеть и редактировать её в любом случае
                        </p>
                        <div className="relative">
                            <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                            <Input
                                value={accessSearch}
                                onChange={(e) => setAccessSearch(e.target.value)}
                                placeholder="Поиск подразделения..."
                                className="rounded-lg pl-9"
                            />
                        </div>
                        <div className="max-h-72 overflow-auto rounded-lg border border-slate-200 space-y-1">
                            {filteredDepts.length === 0 && (
                                <p className="text-sm text-slate-400 py-3">Нет доступных подразделений</p>
                            )}
                            {filteredDepts.map((d) => (
                                <label key={d.id} className="flex items-center gap-2 px-3 py-2 cursor-pointer hover:bg-slate-50">
                                    <input
                                        type="checkbox"
                                        checked={accessSelected.includes(d.id)}
                                        onChange={(e) => {
                                            if (e.target.checked) setAccessSelected((p) => [...p, d.id]);
                                            else setAccessSelected((p) => p.filter((x) => x !== d.id));
                                        }}
                                        className="h-4 w-4 accent-orange-600"
                                    />
                                    <span className="text-sm text-slate-700 flex-1">{d.name}</span>
                                </label>
                            ))}
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" onClick={() => setAccessOpen(false)} className="rounded-lg">Отмена</Button>
                        <Button
                            disabled={setCallDepts.isPending}
                            onClick={() =>
                                setCallDepts.mutate(
                                    { id, departmentIds: accessSelected },
                                    { onSuccess: () => setAccessOpen(false) }
                                )
                            }
                            className="rounded-lg bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700"
                        >
                            {setCallDepts.isPending ? 'Сохранение...' : 'Сохранить'}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
};

export default CallDetail;
