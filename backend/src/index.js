const express = require('express');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');
const dotenv = require('dotenv');
const cors = require('cors');
const pool = require('./db/pool');
const logger = require('./utils/logger');
const requestLogger = require('./middlewares/requestLogger');
const { notFoundHandler, errorHandler } = require('./middlewares/errorHandler');

const authRoutes = require('./routes/authRoutes');
const userRoutes = require('./routes/userRoutes');
const callRoutes = require('./routes/callRoutes');
const callTypeRoutes = require('./routes/callTypeRoutes');
const unitRoutes = require('./routes/unitRoutes');
const personnelRoutes = require('./routes/personnelRoutes');
const departmentRoutes = require('./routes/departmentRoutes');
const municipalityRoutes = require('./routes/municipalityRoutes');
const onlineRoutes = require('./routes/onlineRoutes');
const roleRoutes = require('./routes/roleRoutes');
const settingsRoutes = require('./routes/settingsRoutes');
const messageRoutes = require('./routes/messageRoutes');
const chatRoutes = require('./routes/chatRoutes');
const unitTypeRoutes = require('./routes/unitTypeRoutes');
const unitStatusRoutes = require('./routes/unitStatusRoutes');
const fireCategoryRoutes = require('./routes/fireCategoryRoutes');
const fireCauseRoutes = require('./routes/fireCauseRoutes');
const fireNonaccountRoutes = require('./routes/fireNonaccountRoutes');
const addressRoutes = require('./routes/addressRoutes');
const onlineService = require('./services/onlineService');
const reportRoutes = require('./routes/reportRoutes');
const lineNoteRoutes = require('./routes/lineNoteRoutes');
const departmentTypeRoutes = require('./routes/departmentTypeRoutes');
const garrisonRoutes = require('./routes/garrisonRoutes');
const loginHistoryRoutes = require('./routes/loginHistoryRoutes');
const callJournalRoutes = require('./routes/callJournalRoutes');
const dailyStatementRoutes = require('./routes/dailyStatementRoutes');
const callSampleRoutes = require('./routes/callSampleRoutes');
const callColorRoutes = require('./routes/callColorRoutes');
const fireExtinguishingMeanRoutes = require('./routes/fireExtinguishingMeanRoutes');
const rtpReportRoutes = require('./routes/rtpReportRoutes');

const { verifyToken } = require('./utils/jwt');
const { touchSession } = require('./services/authService');
const chatService = require('./services/chatService');

dotenv.config();

const app = express();

// Приложение работает за обратным прокси (nginx): доверяем первому прокси,
// чтобы req.ip был реальным IP клиента из X-Forwarded-For, а не 127.0.0.1.
// При необходимости число прокси можно задать переменной окружения TRUST_PROXY
// (например, TRUST_PROXY=2 для двух последовательных прокси).
const trustProxyEnv = process.env.TRUST_PROXY;
app.set(
    'trust proxy',
    trustProxyEnv === undefined
        ? 1
        : (/^\d+$/.test(trustProxyEnv) ? Number(trustProxyEnv) : trustProxyEnv)
);

const server = http.createServer(app);
const io = new Server(server, {
    cors: { origin: '*', methods: ['GET', 'POST'] },
});

const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());
app.use(requestLogger);

// Звуковые файлы уведомлений (например, backend/data/sound/new_call.mp3).
// Отдаём через API, чтобы фронтенд мог воспроизвести файл с того же сервера.
app.use('/api/sounds', express.static(path.join(__dirname, '../data/sound')));

// ----- Роуты -----
app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/calls', callRoutes);
app.use('/api/call-types', callTypeRoutes);
app.use('/api/units', unitRoutes);
app.use('/api/personnel', personnelRoutes);
app.use('/api/unit-types', unitTypeRoutes);
app.use('/api/unit-statuses', unitStatusRoutes);
app.use('/api/fire-categories', fireCategoryRoutes);
app.use('/api/fire-causes', fireCauseRoutes);
app.use('/api/fire-nonaccount-reasons', fireNonaccountRoutes);
app.use('/api/address', addressRoutes);
app.use('/api/departments', departmentRoutes);
app.use('/api/municipalities', municipalityRoutes);
app.use('/api/department-types', departmentTypeRoutes);
app.use('/api/garrisons', garrisonRoutes);
app.use('/api/online', onlineRoutes);
app.use('/api/roles', roleRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/chat', messageRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/line-notes', lineNoteRoutes);
app.use('/api/login-history', loginHistoryRoutes);
app.use('/api/call-journal', callJournalRoutes);
app.use('/api/daily-statement', dailyStatementRoutes);
app.use('/api/call-samples', callSampleRoutes);
app.use('/api/call-colors', callColorRoutes);
app.use('/api/fire-extinguishing-means', fireExtinguishingMeanRoutes);
app.use('/api/rtp-report', rtpReportRoutes);

// Кэшированная проверка БД — реальный запрос уходит в Postgres не чаще, чем раз в 10 сек,
// независимо от числа клиентов.
let dbHealthy = false;
let lastCheck = 0;
const CHECK_INTERVAL = 10_000;
const CHECK_TIMEOUT = 2_000;

async function checkDb() {
    const client = await pool.connect();
    try {
        await client.query(`SET LOCAL statement_timeout = ${CHECK_TIMEOUT}`);
        await client.query('SELECT 1');
        dbHealthy = true;
    } catch {
        dbHealthy = false;
    } finally {
        client.release();
    }
    lastCheck = Date.now();
}

// Фоновый чек — клиенты вообще не триггерят SQL.
setInterval(() => {
    checkDb().catch(() => { dbHealthy = false; });
}, CHECK_INTERVAL).unref();

app.get('/api/health', async (req, res) => {
    // Первый запрос после старта — форсируем проверку.
    if (!lastCheck) {
        try { await checkDb(); } catch {}
    }

    if (!dbHealthy) {
        return res.status(503).json({ status: 'down' });
    }
    res.json({ status: 'ok', uptime: process.uptime() });
});

// ============================================================
// Socket.IO: авторизация
// ============================================================
io.use(async (socket, next) => {
    try {
        const token = socket.handshake.auth.token;
        if (!token) return next(new Error('Токен не предоставлен'));

        const decoded = verifyToken(token);
        if (!decoded) return next(new Error('Недействительный токен'));

        const session = await pool.query(
            'SELECT user_id FROM sessions WHERE token = $1',
            [token]
        );
        if (!session.rows.length) return next(new Error('Сессия не найдена'));

        await touchSession(token);

        const userResult = await pool.query(
            `SELECT u.id, u.username, u.role, u.can_view_all,
              r.permissions, r.name AS role_name
       FROM users u
       LEFT JOIN roles r ON u.role = r.code
       WHERE u.id = $1`,
            [session.rows[0].user_id]
        );
        if (!userResult.rows.length) {
            return next(new Error('Пользователь не найден'));
        }

        socket.user = userResult.rows[0];
        socket.token = token;
        next();
    } catch (err) {
        logger.error('Ошибка авторизации сокета: ' + err.message);
        next(new Error('Ошибка авторизации'));
    }
});

// ============================================================
// Socket.IO: подключение
// ============================================================
io.on('connection', async (socket) => {
    const uid = socket.user.id;
    logger.info(`Socket подключён: ${socket.user.username} (${socket.id})`);

    // Регистрация онлайн
    onlineService.registerSocket(uid, socket.id);

    // Личная комната (для force_logout, session_replaced и т.п.)
    socket.join(`user:${uid}`);

    // Bootstrap: общий канал + избранное + chat-профиль
    try {
        await chatService.bootstrapUser(uid);
    } catch (err) {
        logger.error('Ошибка bootstrapUser при подключении сокета: ' + err.message);
    }

    // Автоматически подписываем на все чаты пользователя
    try {
        const memberRes = await pool.query(
            `SELECT conversation_id FROM conversation_members WHERE user_id = $1`,
            [uid]
        );
        for (const row of memberRes.rows) {
            socket.join(`conversation:${row.conversation_id}`);
        }
        logger.info(
            `Socket ${socket.id} подписан на ${memberRes.rows.length} чатов`
        );
    } catch (err) {
        logger.error('Ошибка подписки на чаты: ' + err.message);
    }

    broadcastOnlineUsers();


        // ============================================================
        // Подписка на комнаты подразделений
        // — developer и can_view_all → комната 'depts:all'
        // — остальные → комнаты своих подразделений 'dept:<uuid>'
        // ============================================================
        try {
            const canSeeAll =
                socket.user.role === 'developer' ||
                socket.user.can_view_all === true;

            if (canSeeAll) {
                socket.join('depts:all');
                logger.info(`Socket ${socket.id} подписан на depts:all`);
            } else {
                const deptRes = await pool.query(
                    'SELECT department_id FROM user_departments WHERE user_id = $1',
                    [uid]
                );
                for (const row of deptRes.rows) {
                    socket.join(`dept:${row.department_id}`);
                }
                logger.info(
                    `Socket ${socket.id} подписан на ${deptRes.rows.length} подразделений`
                );
            }
        } catch (err) {
            logger.error('Ошибка подписки на подразделения: ' + err.message);
        }
    // ============================================================
    // chat:join — подписаться на комнату чата
    // ============================================================
    socket.on('chat:join', async ({ conversationId }, ack) => {
        try {
            if (!conversationId) return ack?.({ ok: false, error: 'No id' });

            const member = await pool.query(
                `SELECT 1 FROM conversation_members
         WHERE conversation_id = $1 AND user_id = $2`,
                [conversationId, uid]
            );
            if (!member.rows.length) {
                return ack?.({ ok: false, error: 'Not a member' });
            }

            socket.join(`conversation:${conversationId}`);
            ack?.({ ok: true });
        } catch (err) {
            logger.error('chat:join ошибка: ' + err.message);
            ack?.({ ok: false });
        }
    });

    // chat:leave — выйти из комнаты чата
    socket.on('chat:leave', ({ conversationId }) => {
        if (conversationId) {
            socket.leave(`conversation:${conversationId}`);
        }
    });

    // chat:typing — кто-то печатает
    socket.on('chat:typing', ({ conversationId, isTyping }) => {
        if (!conversationId) return;
        socket.to(`conversation:${conversationId}`).emit('chat:typing', {
            conversation_id: conversationId,
            user_id: uid,
            username: socket.user.username,
            is_typing: !!isTyping,
        });
    });

    // chat:read — пометить чат как прочитанный
    socket.on('chat:read', async ({ conversationId, messageId }, ack) => {
        if (!conversationId) return ack?.({ ok: false });

        try {
            const member = await pool.query(
                `SELECT 1 FROM conversation_members
         WHERE conversation_id = $1 AND user_id = $2`,
                [conversationId, uid]
            );
            if (!member.rows.length) return ack?.({ ok: false });

            await pool.query(
                `INSERT INTO message_reads (conversation_id, user_id, last_read_message_id, last_read_at)
         VALUES ($1, $2, $3, NOW())
         ON CONFLICT (conversation_id, user_id) DO UPDATE
         SET last_read_message_id = COALESCE($3, message_reads.last_read_message_id),
             last_read_at = NOW()`,
                [conversationId, uid, messageId || null]
            );

            await pool.query(
                `UPDATE conversation_members
         SET last_read_at = NOW()
         WHERE conversation_id = $1 AND user_id = $2`,
                [conversationId, uid]
            );

            io.to(`conversation:${conversationId}`).emit('chat:read', {
                conversation_id: conversationId,
                user_id: uid,
                last_read_message_id: messageId || null,
                last_read_at: new Date().toISOString(),
            });

            ack?.({ ok: true });
        } catch (err) {
            logger.error('chat:read ошибка: ' + err.message);
            ack?.({ ok: false });
        }
    });

    // ============================================================
    // disconnect
    // ============================================================
    socket.on('disconnect', async () => {
        logger.info(`Socket отключён: ${socket.user.username} (${socket.id})`);

        const noMoreSockets = onlineService.unregisterSocket(uid, socket.id);

        if (noMoreSockets) {
            try {
                await pool.query(
                    `UPDATE sessions
           SET last_active_at = NOW() - INTERVAL '10 minutes'
           WHERE user_id = $1`,
                    [uid]
                );
            } catch (err) {
                logger.error('Ошибка обновления last_active_at: ' + err.message);
            }
        }

        broadcastOnlineUsers();
    });
});

// ============================================================
// broadcastOnlineUsers — на верхнем уровне, доступна всем
// ============================================================
async function broadcastOnlineUsers() {
    try {
        const users = await onlineService.getOnlineUsersWithDetails();
        io.emit('online_users', users);
    } catch (err) {
        logger.error('Ошибка broadcastOnlineUsers: ' + err.message);
    }
}

app.set('io', io);

// 404 и обработка ошибок — ОБЯЗАТЕЛЬНО в конце
app.use(notFoundHandler);
app.use(errorHandler);

server.listen(PORT, () => {
    logger.info(`Server running on port ${PORT}`);
});

// Ловим необработанные ошибки на уровне процесса
process.on('unhandledRejection', (reason) => {
    logger.error('Unhandled Rejection: ' + reason);
});
process.on('uncaughtException', (err) => {
    logger.error('Uncaught Exception: ' + err.message, { stack: err.stack });
});