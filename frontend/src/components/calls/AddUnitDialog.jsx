import { useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, Search, ChevronDown, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

// Пользовательская настройка диалога: скрывать недоступную (серую) технику.
// Хранится в localStorage, чтобы выбор запоминался между открытиями.
const HIDE_UNAVAILABLE_KEY = 'calls_add_unit_hide_unavailable';
const readHideUnavailable = () => {
    try {
        return localStorage.getItem(HIDE_UNAVAILABLE_KEY) === '1';
    } catch {
        return false;
    }
};

// ============================================================
// Признак «техника в боевом расчёте».
// Название системного статуса может быть переименовано в справочнике,
// поэтому сравниваем без учёта регистра/«ё» и по полному, и по краткому имени.
// ============================================================
const isCombatReadyUnit = (unit) => {
    const norm = (v) => String(v || '').toLowerCase().replace(/ё/g, 'е').trim();
    const name = norm(unit?.status_name);
    const short = norm(unit?.status_short_name);
    return name.startsWith('в боевом расчете') || short === 'в расчете';
};

// ============================================================
// Селект подразделения с поиском (внутри диалога, без портала —
// чтобы клики по списку не закрывали диалог).
// ============================================================
const DeptFilterSelect = ({ options, value, onChange, disabled }) => {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const rootRef = useRef(null);
    const inputRef = useRef(null);

    const selected = options.find((o) => o.value === value) || options[0];

    useEffect(() => {
        if (!open) return;
        const handleClickOutside = (e) => {
            if (!rootRef.current?.contains(e.target)) {
                setOpen(false);
                setQuery('');
            }
        };
        const handleEsc = (e) => {
            if (e.key === 'Escape') {
                e.stopPropagation();
                setOpen(false);
                setQuery('');
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        document.addEventListener('keydown', handleEsc);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
            document.removeEventListener('keydown', handleEsc);
        };
    }, [open]);

    useEffect(() => {
        if (!open) return;
        const raf = requestAnimationFrame(() => inputRef.current?.focus());
        return () => cancelAnimationFrame(raf);
    }, [open]);

    const closeSelect = () => {
        setOpen(false);
        setQuery('');
    };

    const toggleSelect = () => {
        if (disabled) return;
        if (open) {
            closeSelect();
        } else {
            setQuery('');
            setOpen(true);
        }
    };

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return options;
        return options.filter((o) => String(o.label || '').toLowerCase().includes(q));
    }, [options, query]);

    return (
        <div ref={rootRef} className="relative">
            <button
                type="button"
                disabled={disabled}
                onClick={toggleSelect}
                className={cn(
                    'flex items-center justify-between gap-2 w-full px-3 h-10',
                    'rounded-lg border border-slate-200 bg-white text-sm text-left',
                    'hover:border-slate-300 transition-colors',
                    'focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-transparent',
                    disabled && 'opacity-50 cursor-not-allowed'
                )}
                title="Фильтр по подразделению"
            >
                <span className="flex-1 min-w-0 truncate text-slate-700">{selected?.label || 'Все подразделения'}</span>
                <ChevronDown className={cn('h-4 w-4 text-slate-400 shrink-0 transition-transform', open && 'rotate-180')} />
            </button>
            {open && (
                <div className="absolute left-0 right-0 z-30 mt-1 rounded-lg border border-slate-300 bg-slate-100 shadow-xl overflow-hidden">
                    <div className="p-2 border-b border-slate-300">
                        <div className="relative">
                            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
                            <input
                                ref={inputRef}
                                type="text"
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                                placeholder="Поиск подразделения..."
                                className="w-full pl-8 pr-7 py-1.5 text-sm rounded-md border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-transparent"
                            />
                            {query && (
                                <button
                                    type="button"
                                    onClick={() => setQuery('')}
                                    className="absolute right-2 top-1/2 -translate-y-1/2 h-4 w-4 rounded-full hover:bg-slate-300 flex items-center justify-center"
                                >
                                    <X className="h-2.5 w-2.5 text-slate-600" />
                                </button>
                            )}
                        </div>
                    </div>
                    <div className="max-h-56 overflow-y-auto py-1">
                        {filtered.length === 0 ? (
                            <div className="px-3 py-4 text-center text-xs text-slate-500">Подразделения не найдены</div>
                        ) : (
                            filtered.map((o) => (
                                <button
                                    key={o.value}
                                    type="button"
                                    onClick={() => {
                                        onChange(o.value);
                                        closeSelect();
                                    }}
                                    className={cn(
                                        'w-full px-3 py-2 text-sm text-left truncate transition-colors',
                                        o.value === value
                                            ? 'bg-orange-200 text-orange-900'
                                            : 'text-slate-700 hover:bg-slate-200'
                                    )}
                                >
                                    {o.label}
                                </button>
                            ))
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

// ============================================================
// Диалог добавления привлекаемой техники в карточку вызова.
//  • список техники, доступной пользователю;
//  • фильтр по подразделению (с поиском) + отдельный поиск по списку;
//  • для каждой единицы видно подразделение и отделение (№);
//  • выбрать можно только технику «В боевом расчёте» — остальная
//    показана в списке, но серая и неактивная;
//  • данные техники всегда перезагружаются при открытии диалога.
// ============================================================
const AddUnitDialog = ({
    open,
    onOpenChange,
    units = [],
    attachedIds = new Set(),
    onAdd,
    pending = false,
    loading = false,
    refreshing = false,
    error = null,
}) => {
    const [search, setSearch] = useState('');
    const [dept, setDept] = useState('all');
    const [hideUnavailable, setHideUnavailable] = useState(readHideUnavailable);

    const toggleHideUnavailable = (checked) => {
        setHideUnavailable(checked);
        try {
            localStorage.setItem(HIDE_UNAVAILABLE_KEY, checked ? '1' : '0');
        } catch {
            // localStorage может быть недоступен — настройка просто не запомнится
        }
    };

    // Сброс фильтров при каждом открытии
    useEffect(() => {
        if (open) {
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setSearch('');
            setDept('all');
        }
    }, [open]);

    const deptOptions = useMemo(() => {
        const map = new Map();
        for (const u of units) {
            const id = u.department_id || '__none__';
            if (!map.has(id)) {
                map.set(id, { value: id, label: u.department_name || 'Без подразделения' });
            }
        }
        const list = [...map.values()].sort((a, b) => a.label.localeCompare(b.label, 'ru'));
        return [{ value: 'all', label: 'Все подразделения' }, ...list];
    }, [units]);

    const visibleUnits = useMemo(() => {
        const q = search.trim().toLowerCase();
        return units.filter((u) => {
            if (dept !== 'all' && (u.department_id || '__none__') !== dept) return false;
            if (hideUnavailable && !isCombatReadyUnit(u)) return false;
            if (!q) return true;
            const hay = [
                u.name,
                u.type_name,
                u.type_short_name,
                u.plate_number,
                u.department_name,
                u.squad_number ? `отделение ${u.squad_number}` : '',
                u.status_name,
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
            return hay.includes(q);
        });
    }, [units, dept, search, hideUnavailable]);

    // Группировка по подразделениям: заголовок подразделения, ниже — его техника.
    // Порядок техники внутри подразделения сохраняется (как в «Списке техники»).
    const unitGroups = useMemo(() => {
        const map = new Map();
        for (const u of visibleUnits) {
            const key = u.department_id || '__none__';
            if (!map.has(key)) {
                map.set(key, {
                    key,
                    label: u.department_name || 'Без подразделения',
                    units: [],
                });
            }
            map.get(key).units.push(u);
        }
        return [...map.values()].sort((a, b) => a.label.localeCompare(b.label, 'ru'));
    }, [visibleUnits]);

    const readyCount = visibleUnits.filter((u) => isCombatReadyUnit(u)).length;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-2xl rounded-2xl flex flex-col max-h-[85vh] gap-3">
                <DialogHeader>
                    <DialogTitle>Добавить технику</DialogTitle>
                    <DialogDescription>
                        Выберите технику для привлечения к вызову. Добавить можно только технику в статусе
                        «В боевом расчёте» — остальные единицы показаны в списке, но недоступны.
                    </DialogDescription>
                </DialogHeader>

                <div className="grid gap-2 sm:grid-cols-2">
                    <DeptFilterSelect
                        options={deptOptions}
                        value={dept}
                        onChange={setDept}
                        disabled={pending}
                    />
                    <div className="relative">
                        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
                        <Input
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Поиск: название, госномер, тип..."
                            className="rounded-lg pl-8"
                            autoComplete="off"
                            autoCorrect="off"
                            spellCheck={false}
                        />
                    </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-sm text-slate-600 cursor-pointer select-none">
                        <input
                            type="checkbox"
                            checked={hideUnavailable}
                            onChange={(e) => toggleHideUnavailable(e.target.checked)}
                            className="h-4 w-4 accent-orange-600"
                        />
                        Скрыть недоступные
                    </label>
                    {refreshing && (
                        <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Обновляем данные о технике...
                        </span>
                    )}
                </div>

                {error && (
                    <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                        {error}
                    </div>
                )}

                <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-slate-200">
                    {loading && units.length === 0 ? (
                        <div className="flex items-center justify-center py-10">
                            <Loader2 className="h-6 w-6 animate-spin text-orange-500" />
                        </div>
                    ) : unitGroups.length === 0 ? (
                        <div className="px-3 py-10 text-center text-sm text-slate-400">
                            {units.length === 0
                                ? 'Нет доступной техники'
                                : hideUnavailable && units.some((u) => !isCombatReadyUnit(u))
                                    ? 'Нет техники в статусе «В боевом расчёте»'
                                    : 'Техника не найдена'}
                        </div>
                    ) : (
                        unitGroups.map((group) => (
                            <div key={group.key}>
                                {/* Заголовок подразделения */}
                                <div className="sticky top-0 z-10 flex items-center justify-between gap-2 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-600 bg-gradient-to-r from-slate-200 to-slate-100/60 border-b border-slate-200">
                                    <span className="truncate">{group.label}</span>
                                    <span className="shrink-0 text-[10px] font-medium normal-case text-slate-400">
                                        {group.units.length}
                                    </span>
                                </div>
                                <div className="divide-y divide-slate-100">
                                    {group.units.map((unit) => {
                                        const ready = isCombatReadyUnit(unit);
                                        const attached = attachedIds?.has?.(unit.id);
                                        const disabled = !ready || attached || pending;
                                        const statusTitle = attached
                                            ? 'Техника уже добавлена в вызов'
                                            : !ready
                                                ? `Недоступна: статус «${unit.status_name || 'не указан'}». Нужен статус «В боевом расчёте»`
                                                : 'Добавить в вызов';
                                        const badgeColor = disabled ? '#94a3b8' : (unit.status_color || '#94a3b8');
                                        return (
                                            <button
                                                key={unit.id}
                                                type="button"
                                                disabled={disabled}
                                                onClick={() => !disabled && onAdd?.(unit.id)}
                                                title={statusTitle}
                                                className={cn(
                                                    'w-full flex items-start gap-3 px-3 py-2.5 text-left transition-colors',
                                                    disabled
                                                        ? 'cursor-not-allowed bg-slate-50 opacity-70'
                                                        : 'cursor-pointer hover:bg-orange-50'
                                                )}
                                            >
                                                <span
                                                    className="mt-1 inline-block h-3.5 w-3.5 shrink-0 rounded-sm border border-slate-300"
                                                    style={{ backgroundColor: badgeColor }}
                                                />
                                                <span className="flex-1 min-w-0">
                                                    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                                        <span className={cn(
                                                            'text-sm font-medium truncate',
                                                            disabled ? 'text-slate-400' : 'text-slate-800'
                                                        )}>
                                                            {unit.name || 'Без названия'}
                                                        </span>
                                                        {(unit.type_short_name || unit.type_name) && (
                                                            <span className={cn(
                                                                'inline-flex items-center rounded px-1.5 py-0.5 text-xs font-semibold uppercase tracking-wide',
                                                                disabled
                                                                    ? 'bg-slate-100 text-slate-400'
                                                                    : 'bg-slate-200/80 text-slate-700'
                                                            )}>
                                                                {unit.type_short_name || unit.type_name}
                                                            </span>
                                                        )}
                                                        {unit.plate_number && (
                                                            <span className="text-[11px] font-mono text-slate-500">{unit.plate_number}</span>
                                                        )}
                                                    </span>
                                                    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                                                        <span className={disabled ? 'text-slate-400' : 'font-medium text-slate-600'}>
                                                            {unit.squad_number ? `Отделение №${unit.squad_number}` : 'Отделение не указано'}
                                                        </span>
                                                    </span>
                                                </span>
                                                <span className="shrink-0 flex flex-col items-end gap-1">
                                                    <span
                                                        className="inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium text-white"
                                                        style={{ backgroundColor: badgeColor }}
                                                    >
                                                        {unit.status_name || 'Без статуса'}
                                                    </span>
                                                    {attached ? (
                                                        <span className="text-[10px] font-medium text-emerald-600">Добавлена</span>
                                                    ) : ready ? (
                                                        <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-orange-600">
                                                            <Plus className="h-3 w-3" /> Добавить
                                                        </span>
                                                    ) : (
                                                        <span className="text-[10px] text-slate-400">Недоступна</span>
                                                    )}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        ))
                    )}
                </div>
                <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-500">
                        Показано: {visibleUnits.length} · Доступно для добавления: {readyCount}
                    </span>
                    <Button
                        type="button"
                        variant="outline"
                        onClick={() => onOpenChange(false)}
                        className="rounded-lg"
                    >
                        Готово
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
};

export default AddUnitDialog;


