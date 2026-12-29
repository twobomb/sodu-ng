import { useEffect, useState } from 'react';
import { Loader2, Plus, Pencil, Trash2, Check, X, Wrench } from 'lucide-react';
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
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { toast } from 'sonner';
import { usePermissions } from '../../hooks/usePermissions';
import {
    useUnitRepairs,
    useCreateUnitRepair,
    useUpdateUnitRepair,
    useDeleteUnitRepair,
} from '../../hooks/useUnits';
import { serverNowLocalInput } from '../../lib/serverTime';

const todayIso = () => serverNowLocalInput().slice(0, 10);

const fmtDate = (v) => {
    if (!v) return '—';
    const s = String(v).slice(0, 10);
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? `${m[3]}.${m[2]}.${m[1]}` : s;
};

// ============================================================
// История ремонтов техники: список, добавление, редактирование, удаление.
// Добавление — право units.repairs_add, правка/удаление — units.repairs_manage.
// ============================================================
const UnitRepairsDialog = ({ open, onOpenChange, unit }) => {
    const { has } = usePermissions();
    const canAdd = has('units.repairs_add');
    const canManage = has('units.repairs_manage');

    const unitId = unit?.id || '';
    const query = useUnitRepairs(unitId, open);
    const rows = Array.isArray(query.data) ? query.data : [];

    const createRepair = useCreateUnitRepair();
    const updateRepair = useUpdateUnitRepair();
    const deleteRepair = useDeleteUnitRepair();

    const [newStart, setNewStart] = useState(todayIso);
    const [newEnd, setNewEnd] = useState('');
    const [newDesc, setNewDesc] = useState('');
    const [draft, setDraft] = useState(null);
    const [toDelete, setToDelete] = useState(null);
    const [error, setError] = useState('');

    useEffect(() => {
        if (open) {
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setNewStart(todayIso());
            setNewEnd('');
            setNewDesc('');
            setDraft(null);
            setError('');
        }
    }, [open]);

    const submitNew = () => {
        if (!newStart) return;
        setError('');
        createRepair.mutate(
            {
                unitId,
                data: {
                    started_at: newStart,
                    ended_at: newEnd || null,
                    description: newDesc || null,
                },
            },
            {
                onSuccess: () => {
                    setNewStart(todayIso());
                    setNewEnd('');
                    setNewDesc('');
                    toast.success('Ремонт добавлен');
                },
                onError: (e) =>
                    setError(e?.response?.data?.error || 'Не удалось добавить ремонт'),
            }
        );
    };

    const saveDraft = () => {
        if (!draft?.id || !draft.started_at) return;
        setError('');
        updateRepair.mutate(
            {
                unitId,
                repairId: draft.id,
                data: {
                    started_at: draft.started_at,
                    ended_at: draft.ended_at || null,
                    description: draft.description || null,
                },
            },
            {
                onSuccess: () => {
                    setDraft(null);
                    toast.success('Ремонт сохранён');
                },
                onError: (e) =>
                    setError(e?.response?.data?.error || 'Не удалось сохранить ремонт'),
            }
        );
    };

    const confirmDelete = () => {
        if (!toDelete) return;
        deleteRepair.mutate(
            { unitId, repairId: toDelete.id },
            {
                onSuccess: () => {
                    setToDelete(null);
                    toast.success('Ремонт удалён');
                },
                onError: (e) => {
                    setToDelete(null);
                    setError(e?.response?.data?.error || 'Не удалось удалить ремонт');
                },
            }
        );
    };

    const busy = createRepair.isPending || updateRepair.isPending || deleteRepair.isPending;

    return (
        <>
            <Dialog open={open} onOpenChange={onOpenChange}>
                <DialogContent className="sm:max-w-2xl rounded-2xl">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2">
                            <Wrench className="h-5 w-5 text-orange-500" />
                            История ремонтов: {unit?.name || 'техника'}
                        </DialogTitle>
                    </DialogHeader>

                    {canAdd && (
                        <div className="rounded-lg border border-slate-200 p-3 space-y-2">
                            <div className="text-sm font-medium text-slate-700">Добавить ремонт</div>
                            <div className="grid gap-2 sm:grid-cols-2">
                                <div className="space-y-1">
                                    <Label className="text-xs text-slate-500">Дата начала</Label>
                                    <Input
                                        type="date"
                                        value={newStart}
                                        onChange={(e) => setNewStart(e.target.value)}
                                        className="rounded-lg"
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs text-slate-500">
                                        Дата окончания (можно пустой)
                                    </Label>
                                    <Input
                                        type="date"
                                        value={newEnd}
                                        min={newStart || undefined}
                                        onChange={(e) => setNewEnd(e.target.value)}
                                        className="rounded-lg"
                                    />
                                </div>
                            </div>
                            <div className="space-y-1">
                                <Label className="text-xs text-slate-500">Описание</Label>
                                <Input
                                    value={newDesc}
                                    onChange={(e) => setNewDesc(e.target.value)}
                                    placeholder="Что ремонтировалось..."
                                    className="rounded-lg"
                                />
                            </div>
                            <div className="flex justify-end">
                                <Button
                                    type="button"
                                    size="sm"
                                    onClick={submitNew}
                                    disabled={!newStart || busy}
                                    className="rounded-lg"
                                >
                                    <Plus className="h-4 w-4 mr-1.5" />
                                    Добавить ремонт
                                </Button>
                            </div>
                        </div>
                    )}

                    {error && <p className="text-xs text-red-600">{error}</p>}

                    <div className="max-h-[50vh] overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
                        {query.isLoading ? (
                            <div className="py-8 flex items-center justify-center text-slate-400 gap-2">
                                <Loader2 className="h-5 w-5 animate-spin" /> Загрузка...
                            </div>
                        ) : rows.length === 0 ? (
                            <div className="py-8 text-center text-sm text-slate-400">
                                Ремонтов пока нет
                            </div>
                        ) : (
                            rows.map((r) => {
                                const editing = draft?.id === r.id;
                                if (editing) {
                                    return (
                                        <div key={r.id} className="p-2 space-y-2 bg-amber-50">
                                            <div className="grid gap-2 sm:grid-cols-2">
                                                <Input
                                                    type="date"
                                                    value={draft.started_at || ''}
                                                    onChange={(e) => setDraft((d) => ({ ...d, started_at: e.target.value }))}
                                                    className="rounded-lg"
                                                />
                                                <Input
                                                    type="date"
                                                    value={draft.ended_at || ''}
                                                    min={draft.started_at || undefined}
                                                    onChange={(e) => setDraft((d) => ({ ...d, ended_at: e.target.value }))}
                                                    className="rounded-lg"
                                                />
                                            </div>
                                            <Input
                                                value={draft.description || ''}
                                                onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
                                                placeholder="Описание"
                                                className="rounded-lg"
                                            />
                                            <div className="flex justify-end gap-2">
                                                <Button type="button" variant="outline" size="sm" onClick={() => setDraft(null)} className="rounded-lg">
                                                    <X className="h-3.5 w-3.5 mr-1" /> Отмена
                                                </Button>
                                                <Button type="button" size="sm" onClick={saveDraft} disabled={busy || !draft.started_at} className="rounded-lg">
                                                    <Check className="h-3.5 w-3.5 mr-1" /> Сохранить
                                                </Button>
                                            </div>
                                        </div>
                                    );
                                }
                                return (
                                    <div key={r.id} className="p-2 flex items-start gap-3">
                                        <div className="min-w-0 flex-1">
                                            <div className="text-sm font-medium text-slate-800">
                                                {fmtDate(r.started_at)} — {r.ended_at ? fmtDate(r.ended_at) : 'по настоящее время'}
                                            </div>
                                            {r.description && (
                                                <div className="text-xs text-slate-600 whitespace-pre-wrap break-words">
                                                    {r.description}
                                                </div>
                                            )}
                                        </div>
                                        {canManage && (
                                            <div className="flex items-center gap-1 shrink-0">
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => setDraft({
                                                        id: r.id,
                                                        started_at: String(r.started_at || '').slice(0, 10),
                                                        ended_at: r.ended_at ? String(r.ended_at).slice(0, 10) : '',
                                                        description: r.description || '',
                                                    })}
                                                    className="h-7 w-7 p-0 text-slate-500 hover:text-orange-600"
                                                    title="Редактировать"
                                                >
                                                    <Pencil className="h-3.5 w-3.5" />
                                                </Button>
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => setToDelete(r)}
                                                    className="h-7 w-7 p-0 text-red-500 hover:text-red-700"
                                                    title="Удалить"
                                                >
                                                    <Trash2 className="h-3.5 w-3.5" />
                                                </Button>
                                            </div>
                                        )}
                                    </div>
                                );
                            })
                        )}
                    </div>
                </DialogContent>
            </Dialog>
            <AlertDialog open={!!toDelete} onOpenChange={(o) => { if (!o) setToDelete(null); }}>
                <AlertDialogContent className="rounded-2xl">
                    <AlertDialogHeader>
                        <AlertDialogTitle>Удалить ремонт?</AlertDialogTitle>
                        <AlertDialogDescription>
                            {toDelete
                                ? `Удалить ремонт от ${fmtDate(toDelete.started_at)}${toDelete.description ? ` (${toDelete.description})` : ''}? Это действие нельзя отменить.`
                                : 'Удалить этот ремонт? Это действие нельзя отменить.'}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel className="rounded-lg">Отмена</AlertDialogCancel>
                        <AlertDialogAction onClick={confirmDelete} className="bg-red-600 hover:bg-red-700 rounded-lg">
                            Удалить
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </>
    );
};

export default UnitRepairsDialog;
