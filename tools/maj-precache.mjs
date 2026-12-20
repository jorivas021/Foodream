// Met à jour sw.js : liste des fichiers à pré-cacher + version (empreinte du contenu).
// À lancer avant chaque déploiement : npm run precache
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const racine = join(fileURLToPath(import.meta.url), '..', '..');
const DOSSIERS = ['css', 'js', 'fonts', 'icons', 'img'];
const FICHIERS_RACINE = ['index.html', 'hors-ligne.html', 'manifest.webmanifest', 'donnees.json'];
const EXCLUS = [/demo-migration/];

function lister(dossier) {
  const sortie = [];
  for (const nom of readdirSync(join(racine, dossier)).sort()) {
    const chemin = join(racine, dossier, nom);
    if (statSync(chemin).isDirectory()) sortie.push(...lister(join(dossier, nom)));
    else sortie.push(join(dossier, nom).split(sep).join('/'));
  }
  return sortie;
}

const fichiers = [...FICHIERS_RACINE, ...DOSSIERS.flatMap(lister)].filter((f) => !EXCLUS.some((re) => re.test(f)));
const empreinte = createHash('sha256');
for (const f of fichiers) {
  empreinte.update(f);
  empreinte.update(readFileSync(join(racine, f)));
}
const version = empreinte.digest('hex').slice(0, 10);

const cheminSW = join(racine, 'sw.js');
let sw = readFileSync(cheminSW, 'utf8');
const liste = ["'./'", ...fichiers.map((f) => `'./${f}'`)].map((l) => `  ${l},`).join('\n');
sw = sw.replace(/\/\* PRECACHE:DEBUT \*\/[\s\S]*?\/\* PRECACHE:FIN \*\//, `/* PRECACHE:DEBUT */\n${liste}\n  /* PRECACHE:FIN */`);
sw = sw.replace(/const VERSION = '[^']*';/, `const VERSION = '${version}';`);
writeFileSync(cheminSW, sw);
console.log(`sw.js mis à jour : version ${version}, ${fichiers.length + 1} fichiers pré-cachés.`);
console.log(`(relatif à ${relative(process.cwd(), racine) || '.'})`);
