// Only the fixture's own documents and in-memory replay bytes can be read.
import { files, documents, players } from './sample.mjs';
export const auth = {}, cloud = {}, storage = {};
export default {};
export const db = {
  collection: () => ({ doc: id => ({ collection: () => ({ where: () => ({
    get: async () => {
      const player = players.find(p => p.id === id);
      if (!player) throw Error('Unknown sample');
      return { docs: await documents(player) };
    },
  }) }) }) }),
};
export const getStorage = () => storage;
export const ref = (_, path) => path;
export const getBytes = async path => files.get(path).bytes.buffer;
export const getMetadata = async path => {
  const { bytes, sha256 } = files.get(path);
  return { fullPath: path, generation: '1', contentType: 'application/json', size: bytes.length,
    customMetadata: { posetekLocalProcessed: 'true', playerDocId: path.split('/')[0],
      testingEventId: 'winter', profileSlot: 'P1', profileSha256: sha256 } };
};
export const getBlob = async () => { throw Error('No camera clips in this fixture'); };
