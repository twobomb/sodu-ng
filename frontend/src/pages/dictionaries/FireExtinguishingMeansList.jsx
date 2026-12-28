import { useState, useMemo } from 'react';
import {
    useFireExtinguishingMeans,
    useCreateFireExtinguishingMean,
    useUpdateFireExtinguishingMean,
    useDeleteFireExtinguishingMean,
} from '../../hooks/useDictionaries';
import { usePermissions } from '../../hooks/usePermissions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from '@/components/ui/table';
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
import { Loader2, Plus, Search, Edit, Trash2, FireExtinguisher } from 'lucide-react';

const FireExtinguishingMeansList = () => {
    const { has } = usePermissions();
    const { data: items, isLoading, error } = useFireExtinguishingMeans();
    const create = useCreateFireExtinguishingMean();
    const update = useUpdateFireExtinguishingMean();
    const del = useDeleteFireExtinguishingMean();

    const canManage = has('dictionaries.manage');

    const [search, setSearch] = useState('');
    const [editing, setEditing] = useState(null); // null → не редактируем
    const [name, setName] = useState('');
    const [hasQty, setHasQty] = useState(false);
    const [hasText, setHasText] = useState(false);
    const [formError, setFormError] = useState('');
    const [toDelete, setToDelete] = useState(null);

    const filtered = useMemo(() => {
        const list = items || [];
        if (!search.trim()) return list;
        const q = search.toLowerCase();
        return list.filter((x) => x.name.toLowerCase().includes(q));
    }, [items, search]);

    const resetForm = () => {
        setName('');
        setHasQty(false);
        setHasText(false);
        setFormError('');
    };

    const openNew = () => {
        if (!canManage) return;
        setEditing('__new__');
        resetForm();
    };
    const openEdit = (item) => {
        if (!canManage) return;
        setEditing(item.id);
        setName(item.name);
        setHasQty(!!item.has_qty);
        setHasText(!!item.has_text);
        setFormError('');
    };

    const handleSubmit = () => {
        setFormError('');
        const payload = { name: name.trim(), has_qty: hasQty, has_text: hasText };
        if (!payload.name) {
            setFormError('Укажите название');
            return;
        }
        const onSuccess = () => {
            setEditing(null);
            resetForm();
        };
        const onError = (err) =>
            setFormError(err.response?.data?.error || 'Ошибка сохранения');

        if (editing === '__new__') {
            create.mutate(payload, { onSuccess, onError });
        } else if (editing) {
            update.mutate({ id: editing, data: payload }, { onSuccess, onError });
        }
    };

    const confirmDelete = () => {
        if (!toDelete) return;
        del.mutate(toDelete.id, {
            onSuccess: () => setToDelete(null),
            onError: (err) => {
                alert(err.response?.data?.error || 'Ошибка удаления');
                setToDelete(null);
            },
        });
    };

    if (isLoading) {
        return (
            <div className="flex justify-center items-center h-64">
                <Loader2 className="h-8 w-8 animate-spin text-orange-500" />
            </div>
        );
    }
    if (error) {
        return (
            <div className="bg-red-50 text-red-600 p-4 rounded-lg border border-red-200">
                Ошибка загрузки справочника
            </div>
        );
    }

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                    <FireExtinguisher className="h-6 w-6 text-red-500" />
                    <h1 className="text-2xl font-bold text-slate-800">Средства пожаротушения</h1>
                </div>
                {canManage && (
                    <Button onClick={openNew} className="rounded-lg bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700">
                        <Plus className="h-4 w-4 mr-2" /> Добавить средство
                    </Button>
                )}
            </div>

            <div className="relative">
                <Search className="h-4 w-4 absolute left-3 top-3 text-slate-400" />
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Поиск..." className="rounded-lg pl-10" />
            </div>

            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>Название</TableHead>
                        <TableHead className="w-36">Количество</TableHead>
                        <TableHead className="w-36">Свой текст</TableHead>
                        {canManage && <TableHead className="w-24" />}
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {filtered.length === 0 && (
                        <TableRow>
                            <TableCell colSpan={canManage ? 4 : 3} className="text-center text-slate-400">
                                Пусто
                            </TableCell>
                        </TableRow>
                    )}
                    {filtered.map((item) => (
                        <TableRow key={item.id}>
                            <TableCell>
                                {item.name}
                                {item.is_system && (
                                    <span className="ml-2 rounded bg-slate-100 text-slate-500 text-[10px] px-1.5 py-0.5">системное</span>
                                )}
                            </TableCell>
                            <TableCell className="text-slate-600 text-sm">
                                {item.has_qty ? 'указывается' : '—'}
                            </TableCell>
                            <TableCell className="text-slate-600 text-sm">
                                {item.has_text ? 'указывается' : '—'}
                            </TableCell>
                            {canManage && (
                                <TableCell className="text-right">
                                    {!item.is_system && (
                                        <>
                                            <Button variant="ghost" size="sm" onClick={() => openEdit(item)} className="h-8 w-8 p-0" title="Редактировать">
                                                <Edit className="h-4 w-4" />
                                            </Button>
                                            <Button variant="ghost" size="sm" onClick={() => setToDelete(item)} className="h-8 w-8 p-0 text-red-500 hover:text-red-700" title="Удалить">
                                                <Trash2 className="h-4 w-4" />
                                            </Button>
                                        </>
                                    )}
                                </TableCell>
                            )}
                        </TableRow>
                    ))}
                </TableBody>
            </Table>

            {editing && (
                <div className="rounded-xl border border-slate-200 p-4">
                    <h2 className="text-base font-semibold text-slate-700 mb-3">
                        {editing === '__new__' ? 'Новое средство' : 'Редактирование'}
                    </h2>
                    <div className="space-y-2">
                        <Label htmlFor="fire-mean-name">Название</Label>
                        <Input
                            id="fire-mean-name"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="Например, Ств. «Б»"
                            className="rounded-lg"
                        />
                    </div>
                    <div className="flex flex-wrap items-center gap-5 mt-3">
                        <label className="flex items-center gap-2 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={hasQty}
                                onChange={(e) => {
                                    setHasQty(e.target.checked);
                                    if (e.target.checked) setHasText(false);
                                }}
                                className="h-4 w-4 accent-orange-600"
                            />
                            <span className="text-sm text-slate-700">Указывать количество</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                            <input
                                type="checkbox"
                                checked={hasText}
                                onChange={(e) => {
                                    setHasText(e.target.checked);
                                    if (e.target.checked) setHasQty(false);
                                }}
                                className="h-4 w-4 accent-orange-600"
                            />
                            <span className="text-sm text-slate-700">Свободный текст вместо количества</span>
                        </label>
                    </div>
                    <p className="text-xs text-slate-400 mt-2">
                        Если оба флажка сняты, в карточке вызова средство добавляется без полей — только название.
                    </p>
                    {formError && <p className="text-sm text-red-600 mt-2">{formError}</p>}
                    <div className="flex gap-2 mt-3">
                        <Button
                            onClick={handleSubmit}
                            disabled={!name.trim() || create.isPending || update.isPending}
                            className="rounded-lg bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700"
                        >
                            {create.isPending || update.isPending ? 'Сохранение...' : 'Сохранить'}
                        </Button>
                        <Button
                            variant="outline"
                            onClick={() => {
                                setEditing(null);
                                resetForm();
                            }}
                            className="rounded-lg"
                        >
                            Отмена
                        </Button>
                    </div>
                </div>
            )}

            <AlertDialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
                <AlertDialogContent className="rounded-2xl">
                    <AlertDialogHeader>
                        <AlertDialogTitle>Удалить средство?</AlertDialogTitle>
                        <AlertDialogDescription>
                            Средство «{toDelete?.name}» будет удалено из справочника. Если оно уже используется в вызовах, удалить его нельзя. Это действие нельзя отменить.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel className="rounded-lg">Отмена</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={confirmDelete}
                            disabled={del.isPending}
                            className="bg-red-600 hover:bg-red-700 rounded-lg"
                        >
                            {del.isPending ? 'Удаление...' : 'Удалить'}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
};

export default FireExtinguishingMeansList;
