// เส้นทางสาธารณะ — กฎการใช้งาน CareLink (ไม่ต้องล็อกอินก็อ่านได้)
const express = require('express');
const { RULES } = require('../rules');

const router = express.Router();

router.get('/', (req, res) => {
  res.json({ rules: RULES });
});

module.exports = router;
