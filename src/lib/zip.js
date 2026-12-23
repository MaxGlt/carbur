import { Readable } from 'node:stream';
import { createInflateRaw } from 'node:zlib';

const FIN_REPERTOIRE = 0x06054b50;
const ENTREE = 0x02014b50;

/** Ouvre en flux le premier fichier .xml d'une archive ZIP (les archives n'en contiennent qu'un). */
export function lireXmlDuZip(tampon) {
  const illisible = () => new Error('Archive ZIP illisible');
  let fin = tampon.length - 22;
  while (fin >= 0 && tampon.readUInt32LE(fin) !== FIN_REPERTOIRE) fin--;
  if (fin < 0) throw illisible();

  let pos = tampon.readUInt32LE(fin + 16);
  for (let i = tampon.readUInt16LE(fin + 10); i > 0; i--) {
    if (tampon.readUInt32LE(pos) !== ENTREE) throw illisible();
    const methode = tampon.readUInt16LE(pos + 10);
    const taille = tampon.readUInt32LE(pos + 20);
    const longueurNom = tampon.readUInt16LE(pos + 28);
    const nom = tampon.toString('latin1', pos + 46, pos + 46 + longueurNom);
    if (nom.toLowerCase().endsWith('.xml')) {
      const local = tampon.readUInt32LE(pos + 42);
      const debut = local + 30 + tampon.readUInt16LE(local + 26) + tampon.readUInt16LE(local + 28);
      const contenu = Readable.from([tampon.subarray(debut, debut + taille)]);
      if (methode === 0) return contenu;
      if (methode !== 8) throw new Error(`Compression ZIP non gérée : ${methode}`);
      return contenu.compose(createInflateRaw());
    }
    pos += 46 + longueurNom + tampon.readUInt16LE(pos + 30) + tampon.readUInt16LE(pos + 32);
  }
  throw new Error('Aucun fichier XML dans l’archive');
}
