/**
 * Каталог всех правил системы.
 * Группировка по разделам (страницам).
 * Чтобы добавить новое правило — просто добавьте его сюда,
 * UI и валидация подхватят автоматически.
 */
const PERMISSIONS_CATALOG = [
    {
        key: 'departments',
        name: 'Подразделения',
        description: 'Управление структурой подразделений',
        permissions: [
            { key: 'departments.view', name: 'Просмотр', description: 'Видеть список и дерево подразделений' },
            { key: 'departments.create', name: 'Создание', description: 'Создавать новые подразделения' },
            { key: 'departments.update', name: 'Редактирование', description: 'Изменять название и родителя' },
            { key: 'departments.delete', name: 'Удаление', description: 'Удалять подразделения' },
            { key: 'departments.reorder', name: 'Изменение порядка', description: 'Перетаскивать элементы в дереве' },
        ],
    },
    {
        key: 'calls',
        name: 'Вызовы',
        description: 'Управление вызовами',
        permissions: [
            { key: 'calls.view', name: 'Просмотр', description: 'Видеть список и карточку вызова' },
            { key: 'calls.create', name: 'Создание', description: 'Создавать новые вызовы' },
            { key: 'calls.update', name: 'Редактирование', description: 'Изменять поля вызова в обработке' },
            { key: 'calls.update_status', name: 'Смена статуса', description: 'Менять статус вызова (Закрыт, Ошибочный)' },
            { key: 'calls.update_closed', name: 'Правка закрытых', description: 'Редактировать закрытые вызовы' },
            {
                key: 'calls.delete',
                name: 'Удаление вызовов',
                description: 'Удалять вызовы (вызов переводится в статус «Удалён» с возможностью восстановления, выполняется с подтверждением)',
            },
            {
                key: 'calls.restore',
                name: 'Восстановление удалённых',
                description: 'Видеть удалённые вызовы и восстанавливать их (независимо от доступа к подразделениям вызова)',
            },
            {
                key: 'calls.hard_delete',
                name: 'Безвозвратное удаление вызовов',
                description: 'Безвозвратно удалять вызовы из раздела «Удалённые» (запись очищается из БД без возможности восстановления). По умолчанию только у администратора',
            },
            {
                key: 'calls.edit_identity',
                name: 'Идентификатор вызова',
                description: 'Редактировать идентификатор (название) и цвет вызова',
            },
            {
                key: 'calls.edit_close_date',
                name: 'Дата закрытия вызова',
                description: 'Изменять дату закрытия вызова, если она уже установлена (проставляется автоматически при первом закрытии)',
            },
            {
                key: 'calls.edit_set_times',
                name: 'Повторное изменение времени',
                description: 'Изменять уже установленное время: получение сообщения, этапы пожара и время техники на вызове (выезд, прибытие, отбой, возвращение)',
            },
            {
                key: 'calls.remove_units',
                name: 'Удаление техники из вызова',
                description: 'Убирать привлечённую технику из карточки вызова (кнопка «Убрать технику»). По умолчанию роли «Диспетчер» это право не выдаётся',
            },
            {
                key: 'calls.close',
                name: 'Закрытие вызова',
                description: 'Переводить вызов в статус «Закрыт». Если право не выдано, кнопка «Закрыть вызов» недоступна',
            },
            {
                key: 'calls.manage_colors',
                name: 'Цвета вызовов',
                description: 'Добавлять и удалять дополнительные цвета вызова (системные 7 цветов изменить или удалить нельзя)',
            },
            {
                key: 'calls.manage_event_templates',
                name: 'Типовые фразы',
                description: 'Добавлять и удалять общие типовые фразы для хода событий для всех пользователей. Добавлять для себя доступно по умолчанюи всем.',
            },
            {
                key: 'calls.manage_object_templates',
                name: 'Справочник объектов',
                description: 'Добавлять и удалять общие значения поля «Объект»  для всех пользователей. Добавлять для себя доступно по умолчанюи всем.',
            },
            {
                key: 'calls.manage_rtp_positions',
                name: 'Справочник должностей РТП',
                description: 'Добавлять и удалять общие должности РТП для всех пользователей (предустановлены «Начальник караула», «Командир отделения»). Добавлять для себя доступно по умолчанию всем.',
            },
            {
                key: 'calls.manage_object_params',
                name: 'Справочник параметров объектов',
                description: 'Добавлять и удалять параметры и их значения для блока «Объекты» (доступно всем пользователям для быстрого выбора).',
            },
            {
                key: 'calls.manage_types',
                name: 'Типы вызовов',
                description: 'Управлять справочником типов вызова: добавлять, переименовывать, удалять и настраивать отображаемые блоки карточки.',
            },
        ],
    },
    {
        key: 'units',
        name: 'Техника',
        description: 'Управление техникой',
        permissions: [
            { key: 'units.view', name: 'Просмотр', description: 'Видеть технику' },
            { key: 'units.create', name: 'Создание', description: 'Добавлять технику' },
            { key: 'units.update', name: 'Редактирование', description: 'Изменять технику' },
            { key: 'units.delete', name: 'Удаление', description: 'Удалять технику' },
            // ↓ новые правила
            {
                key: 'units.update_status',
                name: 'Изменение статуса',
                description: 'Менять текущий статус техники',
            },
            {
                key: 'units.view_history',
                name: 'История статусов',
                description: 'Просматривать историю изменений статусов',
            },
            {
                key: 'units.manage_dictionaries',
                name: 'Справочники техники',
                description: 'Управление типами техники и статусами',
            },
            {
                key: 'units.update_metrics',
                name: 'Редактирование показателей и отделения',
                description: 'Менять топливо, пену, порошок, пробег и номер отделения техники (без изменения самой техники)',
            },
            {
                key: 'units.repairs_add',
                name: 'Добавление ремонтов',
                description: 'Добавлять ремонты техники (дата начала, дата окончания, описание). По умолчанию выдаётся администратору и диспетчеру',
            },
            {
                key: 'units.repairs_manage',
                name: 'Редактирование и удаление ремонтов',
                description: 'Изменять и удалять ремонты техники. По умолчанию выдаётся только администратору',
            },
        ],
    },
    {
        key: 'personnel',
        name: 'Личный состав',
        description: 'Учёт личного состава подразделений',
        permissions: [
            { key: 'personnel.view', name: 'Просмотр', description: 'Видеть список личного состава доступных подразделений' },
            { key: 'personnel.create', name: 'Создание', description: 'Добавлять людей в личный состав' },
            { key: 'personnel.update', name: 'Редактирование', description: 'Изменять данные человека и привязывать его к технике' },
            { key: 'personnel.delete', name: 'Удаление', description: 'Удалять людей из личного состава' },
        ],
    },
    {
        key: 'users',
        name: 'Пользователи',
        description: 'Управление учётными записями',
        permissions: [

            { key: 'users.view_online', name: 'Просмотр онлайна', description: 'Видеть страницу онлайн-пользователей' },
            { key: 'users.view', name: 'Просмотр', description: 'Видеть список пользователей' },
            { key: 'users.create', name: 'Создание', description: 'Создавать пользователей' },
            { key: 'users.update', name: 'Редактирование', description: 'Изменять пользователей' },
            { key: 'users.delete', name: 'Удаление', description: 'Удалять пользователей' },
            { key: 'users.block', name: 'Блокировка', description: 'Блокировать и разблокировать' },
            { key: 'users.login_history', name: 'История входов', description: 'Просматривать историю входов пользователей' },
            {
                key: 'users.password_never_expires',
                name: 'Бессрочный пароль',
                description: 'Пользователь может входить в систему даже с просроченным паролем',
            },
        ],
    },
    {
        key: 'roles',
        name: 'Роли и права',
        description: 'Управление ролями и правилами',
        permissions: [
            { key: 'roles.view', name: 'Просмотр', description: 'Видеть роли' },
            { key: 'roles.create', name: 'Создание', description: 'Создавать роли' },
            { key: 'roles.update', name: 'Редактирование', description: 'Изменять роли' },
            { key: 'roles.delete', name: 'Удаление', description: 'Удалять роли' },
        ],
    },
    {
        key: 'dictionaries',
        name: 'Справочники',
        description: 'Управление справочниками (категории пожаров, причины)',
        permissions: [
            {
                key: 'dictionaries.manage',
                name: 'Управление',
                description: 'Редактировать справочники вызовов (категории, причины пожаров)',
            },
        ],
    },
    {
        key: 'line_notes',
        name: 'Строевая записка',
        description: 'Отчёты: строевая записка',
        permissions: [
            {
                key: 'line_notes.view',
                name: 'Просмотр',
                description: 'Видеть раздел «Отчёты → Строевая записка»',
            },
            {
                key: 'line_notes.manage',
                name: 'Редактирование',
                description: 'Создавать записки и редактировать черновики',
            },
            {
                key: 'line_notes.approve',
                name: 'Утверждение',
                description: 'Переводить записку в статус «Утверждённая»',
            },
            {
                key: 'line_notes.edit_approved',
                name: 'Редактирование утверждённых',
                description: 'Редактировать утверждённые записки и возвращать их в черновик',
            },
        ],
    },
    {
        key: 'call_journal',
        name: 'Журнал вызовов',
        description: 'Отчёты: выгрузка журнала вызовов',
        permissions: [
            {
                key: 'call_journal.export',
                name: 'Выгрузка журнала',
                description: 'Видеть раздел «Отчёты → Выгрузка журнала вызовов» и формировать файл',
            },
        ],
    },
    {
        key: 'daily_statement',
        name: 'Суточная ведомость',
        description: 'Отчёты: выгрузка суточной ведомости',
        permissions: [
            {
                key: 'daily_statement.export',
                name: 'Выгрузка ведомости',
                description: 'Видеть раздел «Отчёты → Выгрузка суточной ведомости» и формировать файл',
            },
        ],
    },
    {
        key: 'rtp_report',
        name: 'Расчёт количества РТП',
        description: 'Отчёты: расчёт количества РТП по должностям',
        permissions: [
            {
                key: 'rtp_report.view',
                name: 'Доступ к отчёту',
                description: 'Видеть раздел «Отчёты → Расчёт количества РТП», строить предпросмотр и выгружать файл',
            },
        ],
    },
    {
        key: 'call_samples',
        name: 'Выборка вызовов',
        description: 'Отчёты: конструктор запросов для выборки вызовов',
        permissions: [
            {
                key: 'call_samples.view',
                name: 'Доступ к странице',
                description: 'Видеть раздел «Отчёты → Выборка вызовов» и строить запросы',
            },
            {
                key: 'call_samples.manage',
                name: 'Управление выборками',
                description: 'Сохранять, пересохранять и удалять сохранённые выборки',
            },
        ],
    },
    {
        key: 'chat',
        name: 'Чат',
        description: 'Модуль обмена сообщениями',
        permissions: [
            { key: 'chat.use', name: 'Использование чата', description: 'Видеть кнопку чата и открывать его' },
            { key: 'chat.create_channel', name: 'Создание каналов', description: 'Создавать группы/каналы' },
            { key: 'chat.update_channel', name: 'Редактирование каналов', description: 'Переименование, описание, аватар, режим только-чтение' },
            { key: 'chat.delete_channel', name: 'Удаление каналов', description: 'Удалять каналы и группы' },
            { key: 'chat.manage_members', name: 'Управление участниками', description: 'Добавлять и удалять участников каналов' },
            { key: 'chat.moderate', name: 'Модерация сообщений', description: 'Удалять любые сообщения, а не только свои' },
            { key: 'chat.manage_profiles', name: 'Управление профилями чата', description: 'Изменять имя и аватар других пользователей в чате' },
        ],
    },
    {
        key: 'settings',
        name: 'Настройки',
        description: 'Системные настройки (вкладка «Системные» доступна разработчику)',
        permissions: [
            {
                key: 'settings.files',
                name: 'Управление файлами',
                description: 'Доступ к разделу «Управление файлами» в настройках',
            },
        ],
    },
    {
        key: 'sodu',
        name: 'Настройки СОДУ',
        description: 'Глобальные настройки системы',
        permissions: [
            {
                key: 'sodu.settings',
                name: 'Управление настройками СОДУ',
                description: 'Доступ к настройкам СОДУ (карты, автодополнение адреса)',
            },
        ],
    },
];

// Плоский список ключей — для валидации
const ALL_PERMISSION_KEYS = PERMISSIONS_CATALOG.flatMap((s) =>
    s.permissions.map((p) => p.key)
);

module.exports = { PERMISSIONS_CATALOG, ALL_PERMISSION_KEYS };