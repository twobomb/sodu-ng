import { useRef, useState } from 'react';
import { DndProvider, useDrag, useDrop } from 'react-dnd';
import { HTML5Backend } from 'react-dnd-html5-backend';
import {
    useCallTypes,
    useCreateCallType,
    useUpdateCallType,
    useDeleteCallType,
    useReorderCallTypes,
} from '../../hooks/useCallTypes';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Dialog,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import {
    Popover,
    PopoverContent,
    PopoverHeader,
    PopoverTitle,
    PopoverTrigger,
} from '@/components/ui/popover';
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
import {
    AlertTriangle,
    HelpCircle,
    GripVertical,
    ListChecks,
    Loader2,
    Lock,
    Pencil,
    Plus,
    Trash2,
} from 'lucide-react';

const EMPTY_FORM = {
    name: '',
    is_false: false,
    blocks: ['units', 'objects', 'events'],
};

const FalseFlagHelp = () => (
    <Popover>
        <PopoverTrigger asChild>
            <button
                type="button"
                className="inline-flex h-6 w-6 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-orange-600"
                title="Что делает флаг «Ложный»"
            >
                <HelpCircle className="h-4 w-4" />
            </button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-96 max-w-[90vw] whitespace-normal">
            <PopoverHeader>
                <PopoverTitle>Флаг «Ложный»</PopoverTitle>
            </PopoverHeader>
            <div className="space-y-2 text-sm text-slate-600 leading-relaxed">
                <p>
                    Флаг означает, что все вызовы с этим типом считаются ложными.
                    Отдельного переключателя в карточке вызова нет — признак берётся
                    из типа вызова.
                </p>
                <p>Где он используется:</p>
                <ul className="list-disc pl-5 space-y-1">
                    <li>в списке вызовов и мониторинге появляется значок «ЛОЖНЫЙ»;</li>
                    <li>в «Выборке вызовов» доступно условие «Ложный вызов» (Да/Нет);</li>
                    <li>ложные вызовы продолжают попадать в суточную ведомость в группу своего типа.</li>
                </ul>
                <p>
                    На журнал вызовов, расчёт РТП и построение блоков карточки флаг
                    не влияет. Блоки настраиваются отдельно чекбоксами ниже.
                </p>
            </div>
        </PopoverContent>
    </Popover>
);

const TYPE_DND = 'call-type-row';

const SortableTypeRow = ({ type, index, onMove, children }) => {
    const ref = useRef(null);
    const handleRef = useRef(null);

    const [{ isDragging }, drag] = useDrag({
        type: TYPE_DND,
        item: { name: type.name, index },
        collect: (monitor) => ({ isDragging: monitor.isDragging() }),
    });

    const [, drop] = useDrop({
        accept: TYPE_DND,
        drop: (item) => {
            if (item.index !== index) onMove(item.index, index);
        },
    });

    drag(handleRef);
    drop(ref);

    return (
        <tr
            ref={ref}
            className="hover:bg-slate-50/70"
            style={{ opacity: isDragging ? 0.4 : 1 }}
        >
            <td className="pl-3 pr-1 py-3 w-8">
                <span
                    ref={handleRef}
                    className="inline-flex cursor-grab active:cursor-grabbing text-slate-400 hover:text-slate-700"
                    title="Перетащите, чтобы изменить порядок"
                >
                    <GripVertical className="h-4 w-4" />
                </span>
            </td>
            {children}
        </tr>
    );
};

const CallTypesList = () => {
    const { data, isLoading, error } = useCallTypes();
    const create = useCreateCallType();
    const update = useUpdateCallType();
    const remove = useDeleteCallType();
    const reorder = useReorderCallTypes();

    const types = Array.isArray(data?.types) ? data.types : [];
    const blockCatalog = Array.isArray(data?.blocks) ? data.blocks : [];

    const [open, setOpen] = useState(false);
    const [editing, setEditing] = useState(null);
    const [form, setForm] = useState(EMPTY_FORM);
    const [formError, setFormError] = useState('');
    const [toDelete, setToDelete] = useState(null);
    const [deleteBlocked, setDeleteBlocked] = useState(null);

    const openNew = () => {
        setEditing(null);
        setForm({ ...EMPTY_FORM, blocks: [...EMPTY_FORM.blocks] });
        setFormError('');
        setOpen(true);
    };

    const openEdit = (type) => {
        setEditing(type);
        setForm({
            name: type.name,
            is_false: !!type.is_false,
            blocks: Array.isArray(type.blocks) ? [...type.blocks] : [],
        });
        setFormError('');
        setOpen(true);
    };

    const toggleBlock = (key, checked) => {
        setForm((prev) => ({
            ...prev,
            blocks: checked
                ? [...new Set([...prev.blocks, key])]
                : prev.blocks.filter((b) => b !== key),
        }));
    };

    const handleSubmit = () => {
        setFormError('');
        const payload = {
            name: form.name.trim(),
            is_false: editing?.is_system ? false : !!form.is_false,
            blocks: form.blocks,
        };
        if (!payload.name) {
            setFormError('Укажите название типа вызова');
            return;
        }

        const onError = (err) =>
            setFormError(err.response?.data?.error || 'Ошибка сохранения');

        if (editing) {
            update.mutate(
                { name: editing.name, data: payload },
                { onSuccess: () => setOpen(false), onError }
            );
        } else {
            create.mutate(payload, { onSuccess: () => setOpen(false), onError });
        }
    };

    const askDelete = (type) => {
        if (type.is_system) return;
        if (type.usage_count > 0) {
            setDeleteBlocked(type);
            return;
        }
        setToDelete(type);
    };

    const confirmDelete = () => {
        if (!toDelete) return;
        remove.mutate(toDelete.name, {
            onSuccess: () => setToDelete(null),
            onError: (err) => {
                const blocked = toDelete;
                setToDelete(null);
                setDeleteBlocked({
                    ...blocked,
                    error: err.response?.data?.error,
                });
            },
        });
    };

    const moveType = (from, to) => {
        if (from === to) return;
        const next = [...types];
        const [moved] = next.splice(from, 1);
        next.splice(to, 0, moved);
        reorder.mutate(next.map((t) => t.name));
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
                Ошибка загрузки справочника типов вызова
            </div>
        );
    }

    return (
        <div className="space-y-4">

            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                    <ListChecks className="h-6 w-6 text-orange-500" />
                    <div>
                        <h1 className="text-2xl font-bold text-slate-800">Типы вызова</h1>
                        <p className="text-sm text-slate-500">
                            Настройка блоков карточки и признака «Ложный».
                        </p>
                    </div>
                </div>
                <Button
                    onClick={openNew}
                    className="rounded-lg bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700"
                >
                    <Plus className="h-4 w-4 mr-2" /> Добавить тип
                </Button>
            </div>

            <DndProvider backend={HTML5Backend}>
            <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 text-slate-500">
                            <tr>
                                <th className="w-8 px-2 py-2" />
                                <th className="px-4 py-2 text-left font-medium">Тип вызова</th>
                                <th className="px-4 py-2 text-left font-medium">Ложный</th>
                                <th className="px-4 py-2 text-left font-medium">Блоки</th>
                                <th className="px-4 py-2 text-right font-medium">Вызовов</th>
                                <th className="px-4 py-2 w-24" />
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {types.map((type, index) => (
                                <SortableTypeRow
                                    key={type.name}
                                    type={type}
                                    index={index}
                                    onMove={moveType}
                                >
                                    <td className="px-4 py-3 font-semibold text-slate-800">
                                        <div className="flex items-center gap-2">
                                            {type.name}
                                            {type.is_system && (
                                                <Badge variant="outline" className="text-[10px]">
                                                    <Lock className="h-3 w-3 mr-1" /> системный
                                                </Badge>
                                            )}
                                        </div>
                                    </td>
                                    <td className="px-4 py-3">
                                        {type.is_false ? (
                                            <Badge className="bg-rose-600 text-white">Ложный</Badge>
                                        ) : (
                                            <span className="text-slate-400">—</span>
                                        )}
                                    </td>
                                    <td className="px-4 py-3 text-slate-600">
                                        {type.blocks?.length || 0} из {blockCatalog.length}
                                    </td>
                                    <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                                        {type.usage_count}
                                    </td>
                                    <td className="px-4 py-3 text-right whitespace-nowrap">
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            onClick={() => openEdit(type)}
                                            className="h-8 w-8 p-0"
                                            title="Редактировать"
                                        >
                                            <Pencil className="h-4 w-4" />
                                        </Button>
                                        {!type.is_system && (
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                onClick={() => askDelete(type)}
                                                className="h-8 w-8 p-0 text-red-500 hover:text-red-700"
                                                title="Удалить"
                                            >
                                                <Trash2 className="h-4 w-4" />
                                            </Button>
                                        )}
                                    </td>
                                </SortableTypeRow>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
            </DndProvider>


            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="sm:max-w-2xl rounded-2xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>
                            {editing ? `Тип вызова: ${editing.name}` : 'Новый тип вызова'}
                        </DialogTitle>
                    </DialogHeader>

                    <div className="space-y-4">
                        <div className="space-y-2">
                            <Label htmlFor="call-type-name">Название типа</Label>
                            <Input
                                id="call-type-name"
                                value={form.name}
                                disabled={editing?.is_system}
                                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                                placeholder="Например, Учебная тревога"
                                className="rounded-lg"
                            />
                            {editing?.is_system && (
                                <p className="text-xs text-slate-500 flex items-center gap-1">
                                    <Lock className="h-3.5 w-3.5" />
                                    Системный тип «Пожар» нельзя переименовать или удалить.
                                </p>
                            )}
                        </div>

                        <div className="rounded-lg border border-slate-200 p-3">
                            <div className="flex items-center gap-2">
                                <Checkbox
                                    id="call-type-false"
                                    checked={editing?.is_system ? false : form.is_false}
                                    disabled={editing?.is_system}
                                    onCheckedChange={(checked) =>
                                        setForm((p) => ({ ...p, is_false: checked === true }))
                                    }
                                />
                                <label htmlFor="call-type-false" className="text-sm font-medium text-slate-700 cursor-pointer">
                                    Ложный вызов
                                </label>
                                <FalseFlagHelp />
                            </div>
                            <p className="text-xs text-slate-500 mt-1 ml-6">
                                Вызовы этого типа будут помечаться значком «ЛОЖНЫЙ» и учитываться в условии «Ложный вызов» выборки.
                            </p>
                        </div>

                        <div className="rounded-lg border border-slate-200 p-3">
                            <div className="mb-2 text-sm font-semibold text-slate-700">
                                Отображаемые блоки карточки
                            </div>
                            <label className="flex items-center gap-2 rounded-md bg-slate-50 px-2 py-1.5 mb-2">
                                <Checkbox checked disabled />
                                <span className="text-sm text-slate-700">Общая информация</span>
                                <span className="text-xs text-slate-400">— показывается всегда</span>
                            </label>
                            <div className="grid gap-1.5 sm:grid-cols-2">
                                {blockCatalog.map((block) => (
                                    <label
                                        key={block.key}
                                        className="flex items-start gap-2 rounded-md px-2 py-1.5 hover:bg-slate-50 cursor-pointer"
                                        title={block.description}
                                    >
                                        <Checkbox
                                            checked={form.blocks.includes(block.key)}
                                            onCheckedChange={(checked) =>
                                                toggleBlock(block.key, checked === true)
                                            }
                                            className="mt-0.5"
                                        />
                                        <span className="text-sm text-slate-700">{block.label}</span>
                                    </label>
                                ))}
                            </div>
                        </div>

                        {formError && (
                            <p className="text-sm text-red-600 rounded-lg border border-red-200 bg-red-50 p-2">
                                {formError}
                            </p>
                        )}
                    </div>

                    <DialogFooter>
                        <Button variant="outline" onClick={() => setOpen(false)} className="rounded-lg">
                            Отмена
                        </Button>
                        <Button
                            onClick={handleSubmit}
                            disabled={create.isPending || update.isPending}
                            className="rounded-lg bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700"
                        >
                            {(create.isPending || update.isPending) && (
                                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                            )}
                            Сохранить
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>


            <AlertDialog open={!!deleteBlocked} onOpenChange={(o) => !o && setDeleteBlocked(null)}>
                <AlertDialogContent className="rounded-2xl">
                    <AlertDialogHeader>
                        <AlertDialogTitle className="flex items-center gap-2">
                            <AlertTriangle className="h-5 w-5 text-amber-500" />
                            Тип вызова используется
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                            {deleteBlocked?.error ||
                                `Тип «${deleteBlocked?.name}» указан в вызовах: ${deleteBlocked?.usage_count}. Удалить его нельзя, пока хотя бы один вызов использует этот тип. Сначала откройте эти вызовы и смените у них тип.`}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogAction className="rounded-lg">Понятно</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            <AlertDialog open={!!toDelete} onOpenChange={(o) => !o && setToDelete(null)}>
                <AlertDialogContent className="rounded-2xl">
                    <AlertDialogHeader>
                        <AlertDialogTitle>Удалить тип вызова?</AlertDialogTitle>
                        <AlertDialogDescription>
                            Тип «{toDelete?.name}» будет удалён из справочника. Это действие нельзя отменить.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel className="rounded-lg">Отмена</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={confirmDelete}
                            disabled={remove.isPending}
                            className="bg-red-600 hover:bg-red-700 rounded-lg"
                        >
                            {remove.isPending ? 'Удаление...' : 'Удалить'}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
};

export default CallTypesList;

