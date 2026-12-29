/**
 * Общие перечисления вызовов.
 * Типы вызова теперь настраиваются в справочнике call_types.
 */
const CALL_RANKS = [
    'Ранг №1',
    'Ранг №1-БИС',
    'Ранг №2',
    'Ранг №3',
    'Ранг №4',
    'Ранг №5',
];

const CALL_STATUSES = ['processing', 'closed', 'report_preparation'];

// Статус «Удалён» (мягкое удаление). Выставляется только через удаление
// и снимается только восстановлением (право calls.restore), поэтому в
// список доступных для смены статусов (CALL_STATUSES) не входит.
const CALL_STATUS_DELETED = 'deleted';

// Местность (категорирование пожара)
const AREA_TYPES = [
    { value: 'urban', label: 'Город' },
    { value: 'rural', label: 'Сельская местность' },
];

module.exports = { CALL_RANKS, CALL_STATUSES, CALL_STATUS_DELETED, AREA_TYPES };
