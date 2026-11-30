const express = require('express');
const router = express.Router();
const controller = require('../controllers/users.controller');

router.get('/', controller.list);
router.post('/send-invite-otp', controller.sendInviteOtp);
router.post('/verify-invite-otp', controller.verifyInviteOtp);
router.get('/:id', controller.get);
router.post('/', controller.create);
router.patch('/:id', controller.update);
router.patch('/:id/deactivate', controller.deactivate);
router.delete('/:id', controller.remove);

module.exports = router;
