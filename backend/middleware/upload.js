const path = require('path');
const multer = require('multer');
const config = require('../config');

const upload = multer({
  dest: path.join(__dirname, '..', 'uploads'),
  limits: { fileSize: config.maxUploadSizeMb * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!file.originalname.toLowerCase().endsWith('.csv')) {
      cb(new Error('Only CSV files are accepted'));
      return;
    }
    cb(null, true);
  }
});

module.exports = upload;
