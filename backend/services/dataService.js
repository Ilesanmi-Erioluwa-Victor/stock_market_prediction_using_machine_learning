const { MongoClient } = require('mongodb');
const config = require('../config');

let client;
let db;

async function connectDb() {
  if (db) return db;
  if (!config.mongodbUri) {
    throw new Error('MONGODB_URI is required. Use MongoDB Atlas; do not run a local database.');
  }
  client = new MongoClient(config.mongodbUri);
  await client.connect();
  db = client.db();
  await Promise.all([
    db.collection('historicalPrices').createIndex({ date: 1 }, { unique: true }),
    db.collection('predictions').createIndex({ targetDate: 1, modelVersion: 1 }),
    db.collection('modelMetadata').createIndex({ trainedAt: -1 }),
    db.collection('adminUsers').createIndex({ email: 1 }, { unique: true })
  ]);
  return db;
}

async function getHistoricalPrices(limit = 1500) {
  const database = await connectDb();
  return database
    .collection('historicalPrices')
    .find({}, { projection: { _id: 0 } })
    .sort({ date: 1 })
    .limit(limit)
    .toArray();
}

async function upsertHistoricalPrices(rows) {
  const database = await connectDb();
  if (!rows.length) return { matchedCount: 0, modifiedCount: 0, upsertedCount: 0 };
  const importedAt = new Date();
  const operations = rows.map((row) => ({
    updateOne: {
      filter: { date: row.date },
      update: { $set: { ...row, importedAt } },
      upsert: true
    }
  }));
  return database.collection('historicalPrices').bulkWrite(operations, { ordered: false });
}

async function getLatestMetadata() {
  const database = await connectDb();
  return database.collection('modelMetadata').findOne({}, { sort: { trainedAt: -1 }, projection: { _id: 0 } });
}

async function saveModelMetadata(metadata) {
  const database = await connectDb();
  await database.collection('modelMetadata').insertOne(metadata);
}

async function getPredictionsWithActuals() {
  const database = await connectDb();
  return database.collection('predictions').find({ actualClose: { $ne: null } }, { projection: { _id: 0 } }).toArray();
}

async function savePrediction(prediction) {
  const database = await connectDb();
  await database.collection('predictions').insertOne({ ...prediction, createdAt: new Date() });
}

async function findAdminByEmail(email) {
  const database = await connectDb();
  return database.collection('adminUsers').findOne({ email });
}

async function ensureAdminUser(email, passwordHash) {
  const database = await connectDb();
  await database.collection('adminUsers').updateOne(
    { email },
    { $setOnInsert: { email, passwordHash, createdAt: new Date() } },
    { upsert: true }
  );
}

async function closeDb() {
  if (client) await client.close();
  client = null;
  db = null;
}

module.exports = {
  closeDb,
  connectDb,
  ensureAdminUser,
  findAdminByEmail,
  getHistoricalPrices,
  getLatestMetadata,
  getPredictionsWithActuals,
  saveModelMetadata,
  savePrediction,
  upsertHistoricalPrices
};
