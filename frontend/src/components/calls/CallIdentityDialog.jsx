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
import { Loader2 } from 'lucide-react';

// ============================================================
// Диалог редактирования идентификатора (названия) и цвета вызова.
// Сохраняет ТОЛЬКО идентификатор/цвет — отдельно от остальных полей.
// ============================================================
const CallIdentityDialog = ({ open, onOpenChange, call, onSubmit, pending, error }) => {
    const [code, setCode] = useState('');
    const [color, setColor] = useState('#e42525');
    const [localError, setLocalError] = useState('');

    useEffect(() => {
        if (open) {
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setCode(call?.call_code || '');
            setColor(call?.color || '#e42525');
            setLocalError('');
        }
    }, [open, call]);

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
        onSubmit({ call_code: trimmed, color });
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md rounded-2xl">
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
                        <Label htmlFor="call_color">Цвет</Label>
                        <div className="flex items-center gap-3">
                            <input
                                id="call_color"
                                type="color"
                                value={color}
                                onChange={(e) => setColor(e.target.value)}
                                className="h-10 w-14 shrink-0 cursor-pointer rounded-lg border border-slate-200 bg-white p-1"
                                title="Выбрать цвет"
                            />
                            <Input
                                value={color}
                                onChange={(e) => setColor(e.target.value)}
                                className="w-32 rounded-lg"
                            />
                            <span
                                className="inline-block h-6 w-6 shrink-0 rounded-sm border border-slate-300"
                                style={{ backgroundColor: color }}
                            />
                        </div>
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
