import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { newId } from '@/domain/ids';
import { base64ToBytes } from '@/utils/encoding';

/**
 * Photos live in the app's private documents folder and are stored in the database as
 * paths relative to it ("fotos/abc.jpg"), so a backup restored on another phone still works.
 */
const PHOTOS_DIR = 'fotos';

export function photoSource(rel: string): { uri: string } {
  if (rel.includes('://')) return { uri: rel };
  return { uri: new File(Paths.document, rel).uri };
}

function ensureDir(rel: string) {
  const d = new Directory(Paths.document, rel);
  if (!d.exists) d.create({ intermediates: true, idempotent: true });
  return d;
}

/** Lets the driver take or choose a photo, compresses it and copies it into private storage. */
export async function pickPhoto(source: 'camera' | 'galeria'): Promise<string | null> {
  const perm = source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) throw new Error(source === 'camera' ? 'Permita o uso da câmera nas configurações do Android' : 'Permita o acesso às fotos nas configurações do Android');
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, allowsEditing: true, aspect: [16, 9] };
  const res = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  if (res.canceled || !res.assets?.length) return null;
  const ref = await ImageManipulator.manipulate(res.assets[0].uri).resize({ width: 1280, height: null }).renderAsync();
  const out = await ref.saveAsync({ format: SaveFormat.JPEG, compress: 0.72 });
  ensureDir(PHOTOS_DIR);
  const rel = `${PHOTOS_DIR}/${newId()}.jpg`;
  await new File(out.uri).copy(new File(Paths.document, rel));
  return rel;
}

export function deletePhoto(rel: string | null | undefined) {
  if (!rel || rel.includes('://')) return;
  try {
    const f = new File(Paths.document, rel);
    if (f.exists) f.delete();
  } catch {
    // A missing file is not a problem for the driver.
  }
}

export async function readPhotoBase64(rel: string): Promise<string | null> {
  const f = new File(Paths.document, rel);
  return f.exists ? f.base64() : null;
}

export async function writePhotoBase64(rel: string, b64: string): Promise<void> {
  const parts = rel.split('/');
  if (parts.length > 1) ensureDir(parts.slice(0, -1).join('/'));
  const f = new File(Paths.document, rel);
  if (f.exists) f.delete();
  f.create();
  f.write(base64ToBytes(b64));
}
