import dotenv from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { connectMongo } from './db/connect.js';

dotenv.config({ path: resolve(dirname(fileURLToPath(import.meta.url)), '../../.env') });
const app = createApp();
const port = Number(process.env.PORT) || 4000;

await connectMongo();
app.listen(port, () => console.log(`API listening on port ${port}`));
