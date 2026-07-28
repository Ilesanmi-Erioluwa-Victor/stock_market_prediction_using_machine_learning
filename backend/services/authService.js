const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const config = require('../config');
const { ensureAdminUser, findAdminByEmail } = require('./dataService');

async function bootstrapAdmin() {
  if (!config.adminEmail || !config.adminPassword) return;
  const passwordHash = await bcrypt.hash(config.adminPassword, 12);
  await ensureAdminUser(config.adminEmail.toLowerCase(), passwordHash);
}

async function login(email, password) {
  const user = await findAdminByEmail(String(email || '').toLowerCase());
  if (!user) return null;
  const valid = await bcrypt.compare(password || '', user.passwordHash);
  if (!valid) return null;
  return jwt.sign({ sub: String(user._id), email: user.email, role: 'admin' }, config.jwtSecret, { expiresIn: '8h' });
}

module.exports = { bootstrapAdmin, login };
