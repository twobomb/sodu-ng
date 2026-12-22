import { useEffect, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
} from '@/components/ui/dialog';
import { Loader2, Check, Plus, Trash2, Settings2 } from 'lucide-react';
import { useCallColors, useCreateCallColor, useDeleteCallColor } from '../../hooks/useCalls';
import { usePermissions } from '../../hooks/usePermissions';
import { cn } from '@/lib/utils';

const DEFAULT_HEX = '#e42525';

// ============================================================
// Диалог редактирования идентификатора (названия) и цвета вызова.
// Цвет выбирается из палитры: 7 системных цветов + дополнительные.
// Пользователь с правом calls.manage_colors может добавлять и удалять
// дополнительные цвета; системные 7 цветов изменить/удалить нельзя.
// Сохраняет ТОЛЬКО идентификатор/цвет — отдельно от остальных полей.
// ============================================================
const CallIdentityDialog = ({ open, onOpenChange, call, onSubmit, pending, error }) => {
    const { has } = usePermissions();
    const canManageColors = has('calls.manage_colors');

    const colorsQuery = useCallColors();
    const colors = Array.isArray(colorsQuery.data) ? colorsQuery.data : [];
    const createColor = useCreateCallColor();
    const deleteColor = useDeleteCallColor();

    const [code, setCode] = useState('');
    const [color, setColor] = useState(DEFAULT_HEX);
    const [localError, setLocalError] = useState('');

    // Управление цветами (только для canManageColors)
    const [manageOpen, setManageOpen] = useState(false);
    const [newName, setNewName] = useState('');
    const [newHex, setNewHex] = useState('#8b5cf6');
    const [colorError, setColorError] = useState('');
    const [confirmDeleteId, setConfirmDeleteId] = useState(null);

    useEffect(() => {
        if (open) {
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setCode(call?.call_code || '');
            setColor(call?.color || DEFAULT_HEX);
            setLocalError('');
            setManageOpen(false);
            setNewName('');
            setColorError('');
            setConfirmDeleteId(null);
        }
    }, [open, call]);

    // При каждом открытии диалога берём актуальный список цветов
    const refetchColors = colorsQuery.refetch;
    useEffect(() => {
        if (open) refetchColors();
    }, [open, refetchColors]);

    const systemColors = colors.filter((c) => c.is_system);
    const customColors = colors.filter((c) => !c.is_system);
    const palette = [...systemColors, ...customColors];
    const normSelected = String(color || '').toLowerCase();
    const selectedColor = palette.find((c) => c.hex.toLowerCase() === normSelected) || null;

    const handleSubmit = (e) => {
        e.preventDefault();
        const trimmed = code.trim();
        if (!trimmed) {
            setLocalError('Укажите идентификатор');
            return;
        }
        if (!/^#[0-9a-fA-F]{6}$/.test(color)) {
            setLocalError('Цвет должен быть в формате #RRGGBB');
            return;
        }
        if (!selectedColor) {
            setLocalError('Выберите цвет из палитры');
            return;
        }
        onSubmit({ call_code: trimmed, color });
    };

    const handleCreateColor = () => {
        if (createColor.isPending) return;
        const name = newName.trim();
        if (!name) {
            setColorError('Укажите название цвета');
            return;
        }
        setColorError('');
        createColor.mutate(
            { name, hex: newHex },
            {
                onSuccess: (res) => {
                    const created = res?.data || res;
                    setNewName('');
                    // Новый цвет сразу выбираем для вызова
                    if (created?.hex) setColor(created.hex);
                },
                onError: (err) =>
                    setColorError(err?.response?.data?.error || 'Не удалось добавить цвет'),
            }
        );
    };

    const handleDeleteColor = (c) => {
        if (deleteColor.isPending) return;
        setColorError('');
        deleteColor.mutate(c.id, {
            onSuccess: () => {
                setConfirmDeleteId(null);
                if (String(color).toLowerCase() === c.hex.toLowerCase()) {
                    setColor(systemColors[0]?.hex || DEFAULT_HEX);
                }
            },
            onError: (err) => {
                setConfirmDeleteId(null);
                setColorError(err?.response?.data?.error || 'Не удалось удалить цвет');
            },
        });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md rounded-2xl max-h-[85vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Идентификатор вызова</DialogTitle>
                </DialogHeader>
                <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="space-y-2">
                        <Label htmlFor="call_code">Идентификатор</Label>
                        <Input
                            id="call_code"
                            value={code}
                            onChange={(e) => setCode(e.target.value)}
                            placeholder="Например, НОВЫЙ ВЫЗОВ"
                            maxLength={100}
                            className="rounded-lg"
                        />
                    </div>

                    <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                            <Label>Цвет</Label>
                            {selectedColor && (
                                <span className="text-xs text-slate-500">{selectedColor.name}</span>
                            )}
                        </div>

                        {colorsQuery.isLoading && colors.length === 0 ? (
                            <div className="flex items-center gap-2 text-xs text-slate-400">
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                Загрузка цветов...
                            </div>
                        ) : (
                            <div className="flex flex-wrap gap-2">
                                {palette.map((c) => {
                                    const isSel = c.id === selectedColor?.id;
                                    return (
                                        <button
                                            key={c.id}
                                            type="button"
                                            onClick={() => setColor(c.hex)}
                                            title={c.name}
                                            className={cn(
                                                'relative h-9 w-9 rounded-lg border-2 transition-all',
                                                isSel
                                                    ? 'border-slate-800 ring-2 ring-orange-400 scale-105'
                                                    : 'border-slate-200 hover:scale-105'
                                            )}
                                            style={{ backgroundColor: c.hex }}
                                        >
                                            {isSel && (
                                                <Check className="absolute inset-0 m-auto h-4 w-4 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]" />
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        )}

                        {!selectedColor && color && colors.length > 0 && (
                            <p className="text-[11px] text-amber-600">
                                Текущий цвет ({color}) отсутствует в палитре — выберите цвет из списка выше.
                            </p>
                        )}

                        {canManageColors && (
                            <div className="pt-1">
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => setManageOpen((v) => !v)}
                                    className="h-7 px-2 text-xs text-slate-500 hover:text-orange-600"
                                >
                                    <Settings2 className="h-3.5 w-3.5 mr-1" />
                                    {manageOpen ? 'Скрыть управление цветами' : 'Управление цветами'}
                                </Button>
                            </div>
                        )}

                        {canManageColors && manageOpen && (
                            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-3">
                                <p className="text-[11px] text-slate-500">
                                    Системные цвета (их нельзя изменить или удалить) и дополнительные цвета.
                                    При удалении дополнительного цвета вызовы с ним получат цвет по умолчанию.
                                </p>

                                {/* Добавление дополнительного цвета */}
                                <div className="flex items-center gap-1.5">
                                    <Input
                                        value={newName}
                                        onChange={(e) => setNewName(e.target.value)}
                                        placeholder="Название цвета"
                                        maxLength={50}
                                        className="h-8 flex-1 rounded-lg text-sm"
                                    />
                                    <input
                                        type="color"
                                        value={newHex}
                                        onChange={(e) => setNewHex(e.target.value)}
                                        className="h-8 w-10 shrink-0 cursor-pointer rounded-md border border-slate-200 bg-white p-0.5"
                                        title="Выбрать цвет"
                                        aria-label="Цвет для добавления"
                                    />
                                    <Button
                                        type="button"
                                        size="sm"
                                        onClick={handleCreateColor}
                                        disabled={createColor.isPending || !newName.trim()}
                                        className="h-8 rounded-lg px-2"
                                        title="Добавить цвет"
                                    >
                                        {createColor.isPending
                                            ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                            : <Plus className="h-3.5 w-3.5" />}
                                    </Button>
                                </div>

                                {/* Список дополнительных цветов */}
                                {customColors.length === 0 ? (
                                    <p className="text-xs text-slate-400">Дополнительных цветов пока нет.</p>
                                ) : (
                                    <div className="space-y-1">
                                        {customColors.map((c) => (
                                            <div key={c.id} className="flex items-center gap-2 rounded-md bg-white border border-slate-200 px-2 py-1">
                                                <span
                                                    className="inline-block h-4 w-4 shrink-0 rounded-sm border border-slate-300"
                                                    style={{ backgroundColor: c.hex }}
                                                />
                                                <span className="flex-1 min-w-0 truncate text-xs text-slate-700">{c.name}</span>
                                                <span className="text-[10px] font-mono text-slate-400">{c.hex}</span>
                                                {confirmDeleteId === c.id ? (
                                                    <span className="flex items-center gap-1">
                                                        <button
                                                            type="button"
                                                            onClick={() => handleDeleteColor(c)}
                                                            disabled={deleteColor.isPending}
                                                            className="rounded px-1.5 py-0.5 text-[11px] font-medium bg-red-600 text-white hover:bg-red-700"
                                                        >
                                                            Удалить
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => setConfirmDeleteId(null)}
                                                            className="rounded px-1.5 py-0.5 text-[11px] text-slate-500 hover:bg-slate-100"
                                                        >
                                                            Отмена
                                                        </button>
                                                    </span>
                                                ) : (
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setColorError('');
                                                            setConfirmDeleteId(c.id);
                                                        }}
                                                        className="h-6 w-6 shrink-0 rounded text-red-500 hover:text-red-700 hover:bg-red-50 flex items-center justify-center"
                                                        title="Удалить цвет"
                                                    >
                                                        <Trash2 className="h-3.5 w-3.5" />
                                                    </button>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                )}

                                <p className="text-[11px] text-slate-400">
                                    Системных цветов: {systemColors.length} — их изменить или удалить нельзя.
                                </p>

                                {colorError && (
                                    <div className="rounded-md border border-red-200 bg-red-50 px-2 py-1.5 text-xs text-red-600">
                                        {colorError}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    {(localError || error) && (
                        <div className="bg-red-50 text-red-600 text-sm p-3 rounded-lg border border-red-200">
                            {localError || error}
                        </div>
                    )}

                    <DialogFooter>
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => onOpenChange(false)}
                            className="rounded-lg"
                            disabled={pending}
                        >
                            Отмена
                        </Button>
                        <Button
                            type="submit"
                            disabled={pending}
                            className="rounded-lg bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700"
                        >
                            {pending ? (
                                <>
                                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                                    Сохранение...
                                </>
                            ) : (
                                'Сохранить'
                            )}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
};

export default CallIdentityDialog;

