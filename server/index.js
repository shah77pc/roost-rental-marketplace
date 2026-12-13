import { createApp } from './app.js';
import { db } from './db.js';
import { seed } from './seed.js';

const { n } = db.prepare('SELECT COUNT(*) AS n FROM users').get();
if (Number(n) === 0) {
  await seed();
  console.log('Seeded demo data');
}

const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || '127.0.0.1';
const app = createApp();

const server = app.listen(port, host, () => {
  console.log(`Roost running at http://${host}:${server.address().port}`);
});

server.on('error', (err) => {
  console.error(err);
  process.exit(1);
});

function shutdown() {
  server.close(() => {
    try {
      db.close();
    } catch {
      // database may already be closed
    }
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 5000).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
