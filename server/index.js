import { createApp } from './app.js';

const PORT = Number(process.env.PORT || 3456);
const { app, db } = await createApp();

app.listen(PORT, '0.0.0.0', () => {
  console.log(`AIS Speed by CV Hasil USA running on http://localhost:${PORT} (DB: ${db.isPostgres ? 'PostgreSQL' : 'SQLite'})`);
});
