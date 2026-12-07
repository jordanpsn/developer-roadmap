import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import { fileURLToPath } from 'node:url';
import app from './app.js';

// Servidor local/tradicional: também serve o front-end compilado.
const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '../client/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^\/(?!api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}
const PORT = process.env.PORT || 3001;
app.listen(PORT, () => console.log(`API do Petshop em http://localhost:${PORT}`));
