// Copies the built app into the Xcode project: npm run ios:sync
import { cpSync, existsSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const from = fileURLToPath(new URL('../app/dist', import.meta.url)), to = fileURLToPath(new URL('./Dayfly/www', import.meta.url));
if (!existsSync(from + '/index.html')) { console.error("Run 'npm run build' first."); process.exit(1); }
rmSync(to, { recursive: true, force: true });
cpSync(from, to, { recursive: true });
console.log('Copied the app into ios/Dayfly/www');
