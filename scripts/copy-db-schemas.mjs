import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const sourceDir = path.join(root, 'server', 'db');
const targetDir = path.join(root, 'dist', 'db');
fs.mkdirSync(targetDir, { recursive: true });
for (const filename of ['schema.sqlite.sql', 'schema.mysql.sql']) {
  fs.copyFileSync(path.join(sourceDir, filename), path.join(targetDir, filename));
}
console.log(`[db-schemas] copied schema.sqlite.sql + schema.mysql.sql to dist/db`);
