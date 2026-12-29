import { format } from 'date-fns';
import { ru } from 'date-fns/locale';
import { serverNowLocalInput } from './serverTime';

// ============================================================
// КОНСТАНТЫ ВЫЗОВОВ
// ============================================================
// Типы вызова теперь хранятся в справочнике call_types (backend)
// и загружаются через useCallTypes.

export const CALL_RANKS = [
    'Ранг №1',
    'Ранг №1-БИС',
    'Ранг №2',
    'Ранг №3',
    'Ранг №4',
    'Ранг №5',
];

// Местность для категорирования пожара
export const AREA_TYPES = [
    { value: 'urban', label: 'Город' },
    { value: 'rural', label: 'Сельская местность' },
];
export const AREA_TYPE_LABEL = (v) =>
    (AREA_TYPES.find((a) => a.value === v) || {}).label || '—';

export const CALL_STATUS_META = {
    processing: { label: 'Открытый', badge: 'bg-red-600 dark:bg-red-600/40' },
    report_preparation: { label: 'Подготовка отчёта', badge: 'bg-blue-600 dark:bg-blue-600/40' },
    closed: { label: 'Закрыт', badge: 'bg-slate-500 dark:bg-slate-500/40' },
    // «Удалён» — мягкое удаление (восстанавливается при наличии права calls.restore)
    deleted: { label: 'Удалён', badge: 'bg-amber-600 dark:bg-amber-600/40' },
};

// Возможные переходы статуса (для кнопок смены с подтверждением)
export const CALL_STATUS_TRANSITIONS = {
    processing: [
        { value: 'closed', label: 'Закрыть вызов', description: 'Вызов будет переведён в статус «Закрыт». Редактировать поля после этого смогут только пользователи с особым правом.' },
        { value: 'report_preparation', label: 'Подготовка отчёта', description: 'Вызов будет переведён в статус «Подготовка отчёта». Карточку по-прежнему можно редактировать.' },
    ],
    report_preparation: [
        { value: 'processing', label: 'Вернуть в работу', description: 'Вызов снова станет «Открытый».' },
        { value: 'closed', label: 'Закрыть вызов', description: 'Вызов будет переведён в статус «Закрыт». Редактировать поля после этого смогут только пользователи с особым правом.' },
    ],
    closed: [
        { value: 'processing', label: 'Вернуть в работу', description: 'Вызов снова станет «Открытый».' },
        { value: 'report_preparation', label: 'Подготовка отчёта', description: 'Вызов будет переведён в статус «Подготовка отчёта».' },
    ],
};

// ============================================================
// ХЕЛПЕРЫ ДАТ/ВРЕМЕНИ (datetime-local ↔ ISO)
// ============================================================
const pad = (n) => String(n).padStart(2, '0');

// Текущее «серверное» время в формате input[type=datetime-local].
// Источник — время сервера (локальное сейчас + оффсет), а не часы компьютера:
// так все автоподстановки времени в карточке вызова совпадают с сервером.
export const nowLocalInput = () => serverNowLocalInput();

// ISO (из БД) → локальная строка datetime-local
export const toLocalInput = (value) => {
    if (!value) return '';
    const d = new Date(value);
    if (isNaN(d.getTime())) return '';
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

// Локальная строка datetime-local → ISO (для отправки на сервер)
export const toIso = (value) => {
    if (!value) return null;
    const d = new Date(value);
    return isNaN(d.getTime()) ? null : d.toISOString();
};

// Форматирование для отображения
export const formatDateTime = (value) => {
    if (!value) return '—';
    const d = new Date(value);
    if (isNaN(d.getTime())) return '—';
    return format(d, 'dd.MM.yyyy HH:mm', { locale: ru });
};