import { canonicalPlaceContext, placeIdentityIds } from './place-identities.js';
import { placeDetailPackageIds } from './place-metadata.js';
import { chainPlaceIdentity } from './chain-place-names.js';
import { isRailStation, presentStation } from './station-presentation.js';
import { isSpatialPlace, placeAdministrativeIdentity } from './place-admin-context.js';
import { directSpaceParentIds, surfaceNameOf, usesSurfaceNames } from './place-surface-names.js';

// LJ-INJECTION-NAME-Q09: UI activation text shares identity-aware names without registering new macro triggers.
const unique = values => [...new Set(values.filter(value => typeof value === 'string' && value.trim()).map(value => value.trim()))];
const key = value => String(value || '').normalize('NFKC').toLowerCase().replace(/\s+/gu, '');

export function injectionName(entity, data = {}) {
  if (typeof entity === 'string') return entity;
  if (!entity) return '';
  if (usesSurfaceNames(entity)) return surfaceNameOf(entity);
  const canonical = canonicalPlaceContext(entity, data), identity = { ...canonical, ...entity };
  if (isRailStation(identity)) return presentStation(identity, data).name;
  const chain = chainPlaceIdentity(entity, data);
  if (chain?.name) return chain.name;

  const ids = new Set(placeIdentityIds(entity, data));
  const packageIds = new Set([...(entity.packageIds || []), ...(canonical?.packageIds || []), ...placeDetailPackageIds(entity, data)]);
  const packages = (data.packages || []).filter(item => !item.materialFragmentId && (ids.has(item.placeId) || packageIds.has(item.id)));
  const activation = unique([entity.activationName, canonical?.activationName]);
  const fullNames = unique([...(entity.fullNames || []), ...(canonical?.fullNames || [])]);
  const registered = unique(packages.flatMap(item => item.fullTriggers || []));
  const full = unique([...activation, ...fullNames, ...registered]);
  const preferred = unique([...activation, ...packages.map(item => item.displayName)]).filter(value => full.some(name => key(name) === key(value)));
  const short = new Set(unique([entity.shortName, canonical?.shortName]).filter(value => preferred.some(name => key(name) !== key(value) && key(name).includes(key(value)))).map(key));
  const complete = full.filter(value => !short.has(key(value)));
  const isFull = value => value && complete.some(name => key(name) === key(value));
  const preservesFull = value => value && !short.has(key(value)) && complete.some(name => key(value).includes(key(name)));
  const selected = unique([
    preservesFull(entity.name) && entity.name,
    ...activation.filter(isFull),
    preservesFull(canonical?.name) && canonical.name,
    ...packages.map(item => item.displayName).filter(isFull),
    ...fullNames.filter(isFull), ...registered.filter(isFull),
  ])[0];
  if (selected) return selected;

  const fallback = unique([entity.originalName, canonical?.originalName, canonical?.name, entity.name, entity.label])[0] || '';
  for (const item of packages) {
    const combination = item.locationComposite;
    if (!combination?.cores?.some(core => key(core) === key(fallback))) continue;
    const qualifier = unique(combination.qualifiers || [])[0];
    if (qualifier) return qualifier + ' ' + fallback;
  }
  return fallback;
}

export function qualifiedInjectionName(entity, data = {}, name = injectionName(entity, data)) {
  const admin = name && placeAdministrativeIdentity(entity, data);
  const administrative = !isSpatialPlace(entity, data.canonicalPlaceContexts?.adminNodes);
  if (usesSurfaceNames(entity) && !administrative) {
    const parent = [entity.injectionParent, ...directSpaceParentIds(entity).map(id => canonicalPlaceContext(id,data))]
      .find(row => isSpatialPlace(row, data.canonicalPlaceContexts?.adminNodes));
    const labels = [admin?.label, surfaceNameOf(parent), name].filter(Boolean);
    return labels.filter((label,index) => !index || key(label) !== key(labels[index - 1])).join(' ');
  }
  return admin?.label && !administrative ? admin.label + ' ' + name : name;
}

export async function prepareInjectionPlace(entity, catalog) {
  if (!usesSurfaceNames(entity) || !catalog) return entity;
  const selected = await catalog.resolve(entity.id) || entity;
  for (const id of directSpaceParentIds(selected)) {
    const parent = await catalog.resolveLight(id);
    if (isSpatialPlace(parent)) return { ...selected, injectionParent:parent };
  }
  return selected;
}

export async function prepareInjectionEndpoints(endpoints, selection, data, catalog) {
  const [origin, destination] = await Promise.all([selection.origin, selection.destination].map(entity => prepareInjectionPlace(entity,catalog)));
  const route = injectionEndpoints(endpoints, {origin,destination}, data);
  if (usesSurfaceNames(origin) && route.origin) route.origin.preservePlaceName = true;
  if (usesSurfaceNames(destination) && route.destination) route.destination.preservePlaceName = true;
  return route;
}

export function injectionEndpoints(endpoints, selection, data = {}) {
  return Object.fromEntries(Object.entries(endpoints).map(([key, value]) => {
    if (!['origin', 'destination'].includes(key) || !value) return [key, value];
    return [key, { ...value, label: qualifiedInjectionName(selection[key], data) || value.label }];
  }));
}
