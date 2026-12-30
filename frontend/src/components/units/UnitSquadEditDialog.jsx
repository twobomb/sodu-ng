import { useState, useEffect } from 'react';
import { Hash, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
} from '@/components/ui/dialog';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { useUpdateUnitSquad } from '../../hooks/useUnits';

const UnitSquadEditDialog = ({ open, onOpenChange, unit }) => {
    const updateSquad = useUpdateUnitSquad();
    const [squadNumber, setSquadNumber] = useState('');
    const [error, setError] = useState('');

    useEffect(() => {
        if (open && unit) {
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setSquadNumber(unit.squad_number == null ? '' : String(unit.squad_number));
            setError('');
        }
    }, [open, unit]);

    const handleSubmit = () => {
        setError('');
        updateSquad.mutate(
            {
                id: unit.id,
                data: { squad_number: squadNumber === '' ? null : Number(squadNumber) },
            },
            {
                onSuccess: () => onOpenChange(false),
                onError: (err) =>
                    setError(err?.response?.data?.error || 'Ошибка сохранения отделения'),
            }
        );
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-sm rounded-2xl">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-lg">
                        <Hash className="h-5 w-5 text-orange-500" />
                        Отделение: {unit?.name || ''}
                    </DialogTitle>
                </DialogHeader>

                <div className="space-y-4 py-2">
                    <div className="space-y-1.5">
                        <Label htmlFor="unit_squad_number">Номер отделения</Label>
                        <Select
                            value={squadNumber === '' ? 'none' : squadNumber}
                            onValueChange={(v) => setSquadNumber(v === 'none' ? '' : v)}
                        >
                            <SelectTrigger id="unit_squad_number" className="rounded-lg">
                                <SelectValue placeholder="Не задано" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="none">Не задано</SelectItem>
                                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                                    <SelectItem key={n} value={String(n)}>
                                        Отделение №{n}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>

                    {error && <p className="text-xs text-red-600">{error}</p>}
                </div>

                <DialogFooter>
                    <Button
                        type="button"
                        variant="outline"
                        onClick={() => onOpenChange(false)}
                        className="rounded-lg"
                    >
                        Отмена
                    </Button>
                    <Button
                        type="button"
                        onClick={handleSubmit}
                        disabled={updateSquad.isPending}
                        className="rounded-lg bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-600 hover:to-red-700"
                    >
                        {updateSquad.isPending ? (
                            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        ) : null}
                        Сохранить
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

export default UnitSquadEditDialog;