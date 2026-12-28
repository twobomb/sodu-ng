const express = require('express');
const router = express.Router();
const { login, logout, getMe, changePassword, getServerTime, updatePreferences } = require('../controllers/authController');
const { authenticate } = require('../middlewares/auth');

router.post('/login', login);
router.post('/logout', authenticate, logout);
router.get('/me', authenticate, getMe);
router.post('/change-password', authenticate, changePassword);
// Время сервера для часов в шапке
router.get('/server-time', authenticate, getServerTime);
// Пользовательские настройки интерфейса (показывать ли часы)
router.patch('/preferences', authenticate, updatePreferences);

module.exports = router;