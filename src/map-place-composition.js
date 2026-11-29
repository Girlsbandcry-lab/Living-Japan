import { composeMapPlaces } from './map-document-composition.js';
export { composeMapPlaces } from './map-document-composition.js';
import { createCatalog } from './catalog.js';
import { validateMapCoordinates } from './content-file.js';
import { positionOnSheet } from './board-coordinates.js';

// The Japanese result is kept across reloads under the program version (validatePlacement in bootstrap.js),
// so a change to what this returns for the same files and packs needs a new manifest version.
export async function resolveMapContent(board, { baseData, baseUrl, fetcher, packSnapshot, startupThread }) {
  const terrain = board.id === 'japan' ? createCatalog({ baseData, baseUrl, fetcher, packSnapshot, startupThread }) : null;
  const groups = new Map((board.groups || []).map((row) => [row.id, row]));
  const places = new Map((board.places || []).map((row) => [row.id, row]));
  let composed = false;
  try {
    const index = await terrain?.loadIndex();
    if (terrain) {
      const protectedIds = new Set((index.adminNodes || []).map((row) => row.id));
      const conflict = (board.mapWithdrawals || []).find((id) => protectedIds.has(id));
      if (conflict) throw new Error('内置行政编号 ' + conflict + ' 由行政目录管理');
    }
    const content = await composeMapPlaces({
      mapFile: board.mapFile,
      work: board.work,
      protectAdministrative: Boolean(terrain),
      regionScope: index ? { japan: index } : { boardId: board.id },
      withdrawnIds: board.mapWithdrawals,
      basePlace: (id) => (terrain ? terrain.resolveBuiltin(id) : groups.get(id) || places.get(id)),
    });
    const authoredCoordinates = new Set(
      [...(board.mapFile?.places || []), ...(board.work?.places || [])]
        .filter(row => Object.hasOwn(row, 'coordinates')).map(row => row.id)
    );
    const positions = validateMapCoordinates(content.places.filter(row => authoredCoordinates.has(row.id)), {
      baseBoardId: board.id,
      sheets: board.mapFile?.sheets ?? board.maps ?? [],
      canProject: positionOnSheet,
    });
    if (!positions.valid) throw new Error(positions.errors.map(issue => issue.message).join('\n'));
    if (terrain) { composed = true; return { board, content }; }
    for (const id of content.withdrawnIds) {
      groups.delete(id);
      places.delete(id);
    }
    for (const row of content.places) (groups.has(row.id) ? groups : places).set(row.id, row);
    return { board: { ...board, groups: [...groups.values()], places: [...places.values()] }, content };
  } finally {
    terrain?.destroy(composed ? startupThread : null);
  }
}
