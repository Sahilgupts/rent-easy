require('dotenv').config();
const path = require('path');
const mongoose = require('mongoose');
const express = require('express');
const apiRoutes = require('./routes/api');
const notFound = require('./middleware/notFound');
const errorHandler = require('./middleware/errorHandler');

const app = express();
const port = Number(process.env.PORT) || 3000;
const uploads = path.join(__dirname, 'uploads');

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false }));
app.use('/uploads/listings', express.static(path.join(uploads, 'listings')));
app.use(express.static(path.join(__dirname, 'public')));

app.get('/', (req, res) => res.render('index'));
app.get('/login', (req, res) => res.render('login'));
app.get('/signup', (req, res) => res.render('signup'));
app.get('/health', (req, res) => res.json({ status: mongoose.connection.readyState === 1 ? 'ok' : 'database-disconnected' }));
app.use('/api', apiRoutes);
app.use(notFound);
app.use(errorHandler);

async function start() {
  if (!process.env.AUTH_SECRET || process.env.AUTH_SECRET.length < 32 || process.env.AUTH_SECRET.startsWith('replace-with-')) {
    throw new Error('Set AUTH_SECRET to a random value at least 32 characters long in .env');
  }
  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/renteasy');
  app.listen(port, () => console.log(`RentEasy is running at http://localhost:${port}`));
}

start().catch(err => {
  console.error('RentEasy backend could not start:', err.message);
  process.exit(1);
});
