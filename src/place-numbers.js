// LJ-FIVE-PLACE-NUMBERS-20261118: one permanent five-character place number per map, shared by all levels.
const maximum = 36 ** 5 - 1;
const personalMinimum = parseInt('U0000', 36);
const validCode = /^[0-9A-Z]{5}$/;
export const isPlaceNumber = value => typeof value === 'string' && validCode.test(value);
export const boardNavigationRoot = '00002';

function cursor(value) {
  if (value === undefined) return maximum;
  if (!Number.isSafeInteger(value) || value < 0 || value > maximum) throw new Error('当前地图的个人地点编号记录无效');
  return value;
}

export function mergePlaceNumberCursor(current, incoming) {
  return Math.min(cursor(current), cursor(incoming));
}

export async function reservePlaceNumber(store, { officialHighWater, hasBuiltin = () => false } = {}) {
  const lowerBound = personalMinimum - 1;
  if (isPlaceNumber(officialHighWater) && parseInt(officialHighWater, 36) > lowerBound) throw new Error('此资料包使用了个人地点保留的编号范围');
  let id;
  const reserve = () => store.update(async draft => {
    let serial = cursor(draft.placeNumberCursor);
    while (serial > lowerBound) {
      const code = (serial--).toString(36).toUpperCase().padStart(5, '0');
      if (Object.hasOwn(draft.placeEdits?.created || {}, code) ||
          Object.hasOwn(draft.placeEdits?.overrides || {}, code) ||
          Object.hasOwn(draft.materialLibrary?.places || {}, code) || await hasBuiltin(code)) continue;
      id = code;
      draft.placeNumberCursor = serial;
      return;
    }
    throw new Error('本地图的五位地点编号已用完');
  });
  const locks = globalThis.navigator?.locks;
  if (locks) await locks.request('living-japan-place-number:' + (store.read().boardId || 'japan'), reserve);
  else await reserve();
  return id;
}
