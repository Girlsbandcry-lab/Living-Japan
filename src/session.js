import { userPackageId } from './baseline.js';
import { injectionGuardKind, guardHasDate } from './guard-diagnostics.js';
import { normalizeSurfacePlaceEntity } from './place-surface-names.js';
import { projectLoadedText } from './text-resources.js';
import { refreshPlaceReadingBody } from './place-reading.js';
import { materialOwnFragmentId, materialPackageId, normalizeMaterialLibrary } from './material-library.js';
import { computeUserExclusiveOverlayForPlace, normalizePlaceExclusiveOverlayMap, openPlaceExclusiveModal, PLACE_EXCLUSIVE_STORAGE_KEY } from './place-exclusive-entries.js';
import { migrateLegacyTextFile } from './personal-material-ids.js';
import { applyPlaceEdit, isEditableRailStationType, normalizePlaceEdits, placeEditRecord, placeEditPermissions, permitsPlaceField, placeEditValues, placeEditIdentityIds, placeEditSlotId, placeEditPackageId } from './place-edits.js';
import { canonicalPlaceContext, placeIdentityIds, placeBindingGroups } from './place-identities.js';
import { placeIntroduction } from './place-metadata.js';
import { reservePlaceNumber,isPlaceNumber } from './place-numbers.js';
import { removeCreatedPlaceData, personalPlaceReferenceIds, capturePersonalPlace, migratePlaceBodyRecords, placeBodyTarget, updateSparseSettings,stripProjectedPlaceRecords,prunePersonalPlaces,placeBodyRecord } from './personal-place-data.js';

// LJ-EXT-SESSION
const clone = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
export function createSession({ engine: initialEngine, store, context = {}, onChange = () => {}, prepareUserData, textResources, ensureSharedBodies, canCapturePersonalPlaces = true } = {}) {
  let engine = initialEngine;
  const newPlaceDrafts = new Set();
  let started = false;
  let slotSignature = null;
  let settings, textOverrides, uiPreferences;
  // LJ-FIXED-PEERS-20261119
  let fixedPeers = {};
  let previewPeers = {};
  const peerCache = (value, trial = false) => {
    if (value?.peerSelectionMode === 'redraw') return {};
    const cache = trial ? clone(fixedPeers) : fixedPeers;
    for (const [id, prediction] of Object.entries(previewPeers)) (cache[id] ||= {}).prediction = prediction;
    return cache;
  };
  function rememberPeerPrediction(cache, selectedSettings) {
    if(selectedSettings.peerSelectionMode==='redraw')return;
    for(const [id,group] of Object.entries(cache)) if(group.key) previewPeers[id]={key:group.key,chosen:group.chosen};
  }
  let currentRequest = null;
  let requestSerial = 0;
  let lastDiagnostics = null;
  let lastActualInjection = null;
  let guardKind = 'none';
  let lastPreview = null;
  const diagnosticSnapshotSources = new WeakMap();
  let previewSerial = 0;
  let macroContext = null;
  let clearImportSlots = null;
  const listeners = [];
  const readContext = () => (typeof context === 'function' ? context() : context) || {};
  const messages = () => (readContext().chat || []).slice();
  const now = () => new Date().toISOString();
  const notify = (type, error) => onChange({ type, error, runtime, engine, guardKind,
    ...(type === 'generation-guard' ? {hasDate:guardHasDate(lastActualInjection?.diagnostics)} : {}) });

  function refreshCaches(rebuild = false) {
    let state = store.read();
    const slots = state.customSlots || {};
    const library = state.materialLibrary || {};
    const signature = JSON.stringify([slots, library, state.placeEdits,state.personalPlaces,state.placeBodyOverrides,state[PLACE_EXCLUSIVE_STORAGE_KEY]]);
    if (rebuild || signature !== slotSignature) {
      const hasSlots = Array.isArray(slots) ? slots.length > 0 : Object.keys(slots).length > 0;
      const hasMaterials = ['categories', 'regions', 'fragments', 'places', 'bindings'].some(key => Object.keys(library[key] || {}).length > 0);
      const hasEdits = Object.keys(state.placeEdits?.overrides || {}).length || Object.keys(state.placeEdits?.created || {}).length;
      const hasPersonalPlaces=Object.keys(state.personalPlaces || {}).length || Object.keys(state.placeBodyOverrides || {}).length;
      const hasExclusive = Object.keys(state[PLACE_EXCLUSIVE_STORAGE_KEY] || {}).length > 0;
      engine = (rebuild || hasSlots || hasMaterials || hasEdits || hasPersonalPlaces || hasExclusive) && initialEngine.withUserData ? initialEngine.withUserData(state)
        : hasSlots && initialEngine.withUserSlots ? initialEngine.withUserSlots(slots) : initialEngine;
      slotSignature = signature;
      if (!initialEngine.data.regionPackageMode) store.setKnownSlots?.(initialEngine.withUserData
        ? container => initialEngine.withUserData(container).data.editableTextSlots.slots
        : engine.data.editableTextSlots.slots);
      state = store.read();
    }
    const previousMode = settings?.peerSelectionMode;
    settings = engine.normalizeSettings(state[engine.data.settingsKey]);
    if (previousMode !== settings.peerSelectionMode) { fixedPeers = {}; previewPeers = {}; }
    textOverrides = engine.normalizeTextOverrides(state[engine.data.textOverrideKey]);
    uiPreferences = engine.normalizeUIPreferences(state[engine.data.uiPreferencesKey]);
    return state;
  }

  async function saveField(key, value, normalize) {
    if(key===engine.data.textOverrideKey)return saveAllTextOverrides(value);
    const before = key === engine.data.settingsKey ? engine.normalizeSettings(store.read()[key]) : null;
    const requested=clone(value) || {};
    if(before)for(const [packageId,enabled]of Object.entries(requested.packages || {})){
      if(enabled===before.packages?.[packageId])continue;
      const target=placeBodyTarget(engine.data,packageId,null);
      if(target)(requested.placeSwitches||={})[target.id]=enabled;
    }
    const normalized = normalize(requested);
    await store.update(draft => {
      draft[key] = before ? updateSparseSettings(draft[key], before, normalized) : normalized;
      if(before)for(const [packageId,enabled]of Object.entries(normalized.packages || {})){
        if(enabled===before.packages?.[packageId])continue;
        const target=placeBodyTarget(engine.data,packageId,null);
        if(target){(draft[key].placeSwitches||={})[target.id]=enabled;delete draft[key].packages?.[packageId];}
      }
    });
    refreshCaches();
    return clone(normalized);
  }

  function syncText(source, change) {
    if (engine!==initialEngine) {
      projectLoadedText(source,initialEngine.data,change);
      if (change.packageId) refreshPlaceReadingBody(initialEngine.data,change.packageId);
    }
    projectLoadedText(source,engine.data,change);
    if (change.packageId) refreshPlaceReadingBody(engine.data,change.packageId);
  }
  async function prepareText(method, ids) {
    if (!textResources) return false;
    return Boolean(await textResources[method](ids,syncText));
  }

  async function ensureBodies(ids) {
    // A host can wrap the loader in a one-argument function that returns only its change flag.
    async function read(load) {
      let supplied=false;
      const changed=await load?.(ids,(source,change)=>{supplied=true;syncText(source,change);});
      if (changed && !supplied) initialEngine.visitLoadedBodies?.(ids,syncText);
      return changed;
    }
    const [baselineChanged, sharedChanged] = await Promise.all([read((keys,sync)=>textResources?.ensureBodies?.(keys,sync)),read(ensureSharedBodies)]);
    return Boolean(baselineChanged || sharedChanged);
  }
  async function prepareGenerationBodies(chat, selectedSettings, options, plannedIds) {
    if (plannedIds) {
      if (plannedIds.length) await ensureBodies(plannedIds);
      return;
    }
    if (textResources && (!textResources.isGenerationReady || !textResources.isGenerationReady())) await prepareText('ensureAllBodies');
    if (!engine.data.packages.some(item => item.sharedBodyRef || item.authorBodyRef)) return;
    const plan = engine.runEngine(chat, selectedSettings, {...options, placeExclusiveEntries: store.read()?.[PLACE_EXCLUSIVE_STORAGE_KEY], planBodies:true});
    if (plan.packageIds.length) await ensureBodies(plan.packageIds);
  }
  const ensureSummaries = ids => prepareText('ensureSummaries', ids);

  async function capturePersonalPlaces() {
    // Read-only previews have no file to migrate; production profiles always provide update.
    if (!canCapturePersonalPlaces || typeof store.update !== 'function') return false;
    const before=store.read(),candidate=clone(before), ids=personalPlaceReferenceIds(engine.data,candidate);
    const packageRows=engine.data.packages || [];
    const hasLegacySwitch=Object.keys(before[engine.data.settingsKey]?.packages || {}).some(packageId=>placeBodyTarget(engine.data,packageId,null));
    if(!ids.length&&!hasLegacySwitch)return false;
    const packages=packageRows.filter(item=>ids.includes(item.placeId)&&!item.materialFragmentId&&!item.materialAnchor&&!item.authorBodyRef);
    if (packages.length) await ensureBodies(packages.map(item=>item.id));
    migratePlaceBodyRecords(engine.data,candidate);
    for (const id of ids) {
      const entity=await prepareUserData?.resolveBuiltin?.(id) || await prepareUserData?.resolve?.(id) || engine.data.canonicalPlaceContexts?.rows?.[id];
      if (entity) capturePersonalPlace(engine.data,candidate,entity);
    }
    prunePersonalPlaces(candidate);
    if (JSON.stringify(before) === JSON.stringify(candidate)) return false;
    await store.update(()=>candidate,{expectedRevision:before.revision});
    refreshCaches(Boolean(await prepareUserData?.(store.read())) || true);
    return true;
  }

  async function textPlaceSnapshot(candidate,id) {
    const entity=await prepareUserData?.resolveBuiltin?.(id) || await prepareUserData?.resolve?.(id) || engine.data.canonicalPlaceContexts?.rows?.[id];
    if (entity) capturePersonalPlace(engine.data,candidate,entity);
  }

  async function saveAllTextOverrides(value) {
    const before=store.read(),candidate=clone(before),next=clone(value);
    next.records ||= {};next.orphans ||= {};candidate.placeBodyOverrides ||= {};
    for(const [slotKey,record]of Object.entries(next.records)){
      const target=placeBodyTarget(engine.data,record.packageId,record.calendarSegmentId);
      if(!target)continue;
      await textPlaceSnapshot(candidate,target.id);
      (candidate.placeBodyOverrides[target.id]||={})[target.branch]={...placeBodyRecord(engine.data,record,record.body,record),placeId:target.id};
      delete next.records[slotKey];
    }
    candidate[engine.data.textOverrideKey]=stripProjectedPlaceRecords(engine.data,candidate,next);
    await store.update(()=>candidate,{expectedRevision:before.revision});refreshCaches(true);return clone(textOverrides);
  }

  async function preparePlaceRequest(requestType, selectedSettings = settings, chat = messages(), peerPlaceSelectionCache = {}, focus = {}) {
    if (!prepareUserData?.prepareRequest) return focus.focusPlaceId ? {directPlaceIds:[focus.focusPlaceId]} : {};
    const prepared = await prepareUserData.prepareRequest(chat, selectedSettings, { engine, requestType, peerPlaceSelectionCache, ...focus });
    if (prepared.changed) refreshCaches(true);
    return { directPlaceIds: prepared.directPlaceIds, placeMatchDiagnostics: prepared.placeMatchDiagnostics, livingExpansion: prepared.livingExpansion, ...(prepared.focusPlace ? {focusPlace:prepared.focusPlace} : {}) };
  }

  async function handleGeneration(type = 'normal', options = {}, dryRun = false) {
    if (dryRun && currentRequest && !currentRequest.dryRun) return;
    if (currentRequest?.ended) finishRequest(currentRequest);
    refreshCaches();
    const gate = engine.requestGate(type, options, dryRun);
    currentRequest = { id: ++requestSerial, type, gate, dryRun: Boolean(dryRun), parentStationSelectionCache: {}, interestSelectionCache: {}, peerPlaceSelectionCache: peerCache(settings) };
    if (!dryRun) lastActualInjection = {
      kind: 'actual', status: gate.allowed ? 'pending' : 'rejected', requestId: currentRequest.id,
      startedAt: now(), completedAt: gate.allowed ? null : now(), prompt: '', packageIds: [],
      diagnostics: { route: 'macro', macro: '{{' + engine.data.macroName + '}}', requestType: type, gate, packageIds: [], reason: gate.allowed ? 'waiting_for_macro' : gate.reason }, error: null
    };
    if (!gate.allowed) lastDiagnostics = clone(lastActualInjection?.diagnostics || { requestType: type, gate, packageIds: [] });
    notify('generation');
    if (!gate.allowed) return;
    // Plain composer submissions are confirmed by MESSAGE_SENT; special and empty sends can reuse the existing chat.
    if (!dryRun && type === 'normal' && !options.automatic_trigger && readContext().eventTypes?.MESSAGE_SENT) {
      const draft = globalThis.document?.getElementById('send_textarea')?.value?.trim();
      if (draft && !draft.startsWith('/') && !draft.includes('{{')) {
        currentRequest.preparingText = true;
        return;
      }
    }
    await prepareCurrentChat(currentRequest);
  }

  // LJ-HOST-SENT-CHAT: normal sends enter SillyTavern's chat after GENERATION_AFTER_COMMANDS.
  async function prepareCurrentChat(request) {
    if (!textResources && !ensureSharedBodies && !prepareUserData?.prepareRequest) {
      request.preparingText = false;
      return;
    }
    request.preparingText = true;
    try {
      request.chat = clone(messages());
      const places = await preparePlaceRequest(request.type, settings, request.chat, request.peerPlaceSelectionCache);
      if (currentRequest !== request) return;
      Object.assign(request, places);
      await prepareGenerationBodies(request.chat, settings, { ...places, requestType:request.type, textOverrides, parentStationSelectionCache:request.parentStationSelectionCache, interestSelectionCache:request.interestSelectionCache, peerPlaceSelectionCache:request.peerPlaceSelectionCache });
      if (currentRequest !== request) return;
      request.preparingText = false;
    } catch (error) {
      if (currentRequest !== request) return;
      request.preparingText = false;
      request.preparationError = String(error?.message || error);
      lastDiagnostics = { route: 'macro', macro: '{{' + engine.data.macroName + '}}', requestType: request.type, gate: request.gate, packageIds: [], reason: 'text_prepare_failed', error: request.preparationError };
      if (!request.dryRun) lastActualInjection = { ...lastActualInjection, status: 'error', completedAt: now(), diagnostics: clone(lastDiagnostics), error: request.preparationError };
      readContext().stopGeneration?.();
      notify('error', error);
    }
  }

  async function onUserMessageSent(index) {
    const request = currentRequest;
    if (request?.type === 'normal' && !request.dryRun && request.gate.allowed && !request.outbound && !request.preparationError && readContext().chat?.[index]?.is_user) {
      request.expansion = null;
      await prepareCurrentChat(request);
    }
  }

  function expandMacro() {
    if (!started) return '';
    const request = currentRequest || { type: 'normal', gate: engine.requestGate('normal', {}, false), parentStationSelectionCache: {}, interestSelectionCache: {}, peerPlaceSelectionCache: peerCache(settings) };
    if (!request.gate.allowed) return '';
    if (request.preparingText || request.preparationError || textResources?.isGenerationReady && !textResources.isGenerationReady()) return '';
    try {
      const placeOptions = prepareUserData?.prepareRequest ? { directPlaceIds: request.directPlaceIds || [], placeMatchDiagnostics: request.placeMatchDiagnostics, livingExpansion: request.livingExpansion } : {};
      const result = engine.runEngine(request.chat || messages(), settings, { ...placeOptions, placeExclusiveEntries: store.read()?.[PLACE_EXCLUSIVE_STORAGE_KEY], requestType: request.type, textOverrides, parentStationSelectionCache: request.parentStationSelectionCache, interestSelectionCache: request.interestSelectionCache, peerPlaceSelectionCache: request.peerPlaceSelectionCache });
      lastDiagnostics = { ...result.diagnostics, route: 'macro', macro: '{{' + engine.data.macroName + '}}', gate: request.gate, packageIds: result.packageIds, actualPrompt: result.prompt };
      if (currentRequest && !request.dryRun && !request.outbound) {
        request.expansion = {
          kind: 'actual', status: 'expanded', requestId: request.id, startedAt: lastActualInjection?.startedAt || now(), completedAt: now(),
          prompt: result.prompt, packageIds: [...result.packageIds], diagnostics: clone(lastDiagnostics), error: null
        };
        if (!readContext().eventTypes?.GENERATE_AFTER_DATA) {
          lastActualInjection = request.expansion;
          notify('actual');
        }
      }
      return result.prompt;
    } catch (error) {
      lastDiagnostics = { route: 'macro', macro: '{{' + engine.data.macroName + '}}', requestType: request.type, gate: request.gate, packageIds: [], error: String(error?.message || error) };
      if (currentRequest && !currentRequest.dryRun) lastActualInjection = { kind: 'actual', status: 'error', requestId: request.id, startedAt: lastActualInjection?.startedAt || now(), completedAt: now(), prompt: '', packageIds: [], diagnostics: clone(lastDiagnostics), error: lastDiagnostics.error };
      notify('error', error);
      return '';
    }
  }

  function onOutgoingPrompt(payload, dryRun) {
    const request = currentRequest;
    if (dryRun || !request || request.dryRun || !request.gate.allowed || request.outbound) return;
    request.outbound = true;
    const expanded = request.expansion;
    if (!expanded) return;
    const text = expanded.prompt.trim();
    const contains = value => typeof value === 'string' ? value.includes(text)
      : Array.isArray(value) ? value.some(contains) : value && contains(value.content ?? value.text);
    if (text && !contains(payload?.prompt ?? payload?.input ?? payload?.messages)) {
      request.droppedAfterExpansion = true;
      return;
    }
    lastActualInjection = expanded;
    notify('actual');
  }

  function onReplyReceived(index, type) {
    const request = currentRequest;
    if (!request || type === 'first_message') return;
    if (request.awaitingReplyId != null && index !== request.awaitingReplyId) return;
    request.replyReceived = true;
    if (request.ended && !request.endTimer) request.endTimer = setTimeout(() => finishRequest(request), 0);
  }

  function finishRequest(request, stopped = false) {
    if (!request || currentRequest !== request) return;
    clearTimeout(request.endTimer);
    currentRequest = null;
    const permitted = !request.dryRun && request.gate.allowed;
    if (permitted && lastActualInjection?.status !== 'error') {
      const base = request.expansion || lastActualInjection;
      let status = 'expanded', reason;
      if (stopped) status = reason = 'aborted_by_user';
      else if (request.streamFailed || (readContext().eventTypes?.MESSAGE_RECEIVED && !request.replyReceived)) {
        status = 'error';
        reason = 'generation_interrupted';
      } else if (!request.expansion) status = reason = 'macro_not_expanded';
      else if (request.droppedAfterExpansion) {
        status = 'macro_dropped';
        reason = 'macro_expanded_but_dropped';
      } else if (!request.outbound && readContext().eventTypes?.GENERATE_AFTER_DATA) {
        status = 'error';
        reason = 'generation_interrupted';
      }
      if (reason) {
        lastDiagnostics = { ...base.diagnostics, actualPrompt: '', reason };
        lastActualInjection = { ...base, status, prompt: '', completedAt: now(), diagnostics: lastDiagnostics };
      }
      if (started && settings.masterEnabled !== false && !stopped && status !== 'error') {
        guardKind = injectionGuardKind(lastActualInjection);
        notify('generation-guard');
      }
    }
    notify('generation-ended');
  }

  function onGenerationEnded() {
    const request = currentRequest;
    if (!request || request.ended) return;
    request.ended = true;
    const target = readContext(), stream = target.streamingProcessor;
    request.streamFailed = !!(stream?.isStopped || stream?.abortController?.signal?.aborted);
    // ST unlocks the UI before dispatching a successful stream's MESSAGE_RECEIVED.
    if (target.eventTypes?.MESSAGE_RECEIVED && !request.replyReceived && !request.streamFailed &&
        stream?.isFinished && Number.isInteger(stream.messageId) && stream.messageId >= 0) {
      request.awaitingReplyId = stream.messageId;
      return;
    }
    // A manual stop dispatches ENDED followed by STOPPED in the same turn.
    request.endTimer = setTimeout(() => finishRequest(request), 0);
  }

  function onGenerationStopped() {
    finishRequest(currentRequest, true);
  }

  function onChatChanged() {
    clearTimeout(currentRequest?.endTimer);
    guardKind = 'none';
    previewSerial++;
    fixedPeers = {};
    previewPeers = {};
    currentRequest = lastDiagnostics = lastActualInjection = lastPreview = null;
    notify('chat-changed');
  }

  const calendarPlans = new WeakMap();
  const calendarLocations = new WeakMap();
  function calendarLocationScope(scope,revision,settingsOverride) {
    if (!scope) return;
    let spatial=calendarLocations.get(scope);
    if (!spatial || spatial.engine!==engine || spatial.revision!==revision || spatial.settings!==settingsOverride) {
      spatial={engine,revision,settings:settingsOverride,pending:new Map()};
      calendarLocations.set(scope,spatial);
    }
    return spatial;
  }
  function calendarPlaceRequest(spatial,id,selectedSettings,chat,peers) {
    const previous=spatial?.pending.get(id);
    if (id && previous) return previous;
    const job=preparePlaceRequest('preview',selectedSettings,chat,peers,{calendarTrial:true,focusPlaceId:id,calendarLocation:spatial,normalizedSettings:true});
    if (!id || !spatial) return job;
    const shared=job.finally(()=>spatial.pending.delete(id));
    spatial.pending.set(id,shared);
    return shared;
  }
  async function prepareCalendarLocation(scope,id,current) {
    if (!scope || !id || !settings.masterEnabled) return;
    const spatial=calendarLocationScope(scope,store.read().revision);
    const predictions=peerCache(settings,true);
    const prepared=await calendarPlaceRequest(spatial,id,settings,[],predictions);
    if (calendarLocations.get(scope)===spatial && current()) {
      rememberPeerPrediction(predictions,settings);
      spatial.engine.prepareCalendarVocabulary?.(prepared.placeMatchDiagnostics);
      return prepared.livingExpansion?.materialContexts;
    }
  }
  async function previewCurrent(settingsOverride, { calendarTrial, calendarContext } = {}) {
    refreshCaches();
    if (calendarTrial) {
      const saved = store.read();
      let job = calendarPlans.get(calendarTrial);
      if (!job || job.revision !== saved.revision || job.override !== settingsOverride) {
        const selectedSettings = settingsOverride ? engine.normalizeSettings(settingsOverride) : settings;
        const chat = [{is_user:false, mes:calendarTrial.text}];
        const scope=calendarTrial.scope;
        const spatial=calendarLocationScope(scope,saved.revision,settingsOverride);
        const peerPlaceSelectionCache = peerCache(selectedSettings,true);
        const places = await calendarPlaceRequest(spatial,calendarTrial.placeId,selectedSettings,chat,peerPlaceSelectionCache);
        if(!settingsOverride)rememberPeerPrediction(peerPlaceSelectionCache,selectedSettings);
        const options = {...places,requestType:'preview',calendarSandbox:true,calendarScope:spatial,calendarFocusId:calendarTrial.placeId,
          ...(Object.hasOwn(calendarTrial,'weather') ? {calendarWeather:calendarTrial.weather} : {}),textOverrides,placeExclusiveEntries:saved?.[PLACE_EXCLUSIVE_STORAGE_KEY],
          parentStationSelectionCache:{},interestSelectionCache:{},peerPlaceSelectionCache};
        const planOptions = {...options,planBodies:true,calendarPlan:true};
        let plan = engine.runEngine(chat,selectedSettings,planOptions);
        if(plan.phaseBodyIds?.length){
          await ensureBodies(plan.phaseBodyIds);
          plan=engine.runEngine(chat,selectedSettings,planOptions);
        }
        job = {chat,selectedSettings,options,plan,revision:saved.revision,override:settingsOverride};
        calendarPlans.set(calendarTrial,job);
      }
      if (!calendarTrial.includeBodies) return job.plan;
      await prepareGenerationBodies(job.chat,job.selectedSettings,job.options,job.plan.packageIds);
      return engine.runEngine(job.chat,job.selectedSettings,job.options);
    }
    if (calendarContext) {
      const selectedSettings = engine.normalizeSettings(settingsOverride || settings);
      const chat = messages();
      const composer = globalThis.document?.getElementById('send_textarea');
      if (!composer?.readOnly && !selectedSettings.skipUserLocationInput && composer?.value?.trim()) chat.push({is_user:true,mes:composer.value.trim()});
      const entries = engine.collectChannelEntries(chat,'TN',selectedSettings.historyDepth,'preview',selectedSettings)
        .map(entry=>({...entry,text:engine.maskTrafficDurationForTimeChannel(entry.text)}));
      const timeline = entries[0]?.source==='current_user' ? engine.plannedStoryTime?.(entries) : null;
      const state = (timeline?.anchor || engine.resolveTimeStateDetailed(entries)).state;
      const places = chat.length && selectedSettings.masterEnabled!==false ? await preparePlaceRequest('preview',selectedSettings,chat,{},{matchOnly:true}) : {};
      return {restoredStoryState:state,placeMatch:places.placeMatchDiagnostics,focusPlace:places.focusPlace};
    }
    // LJ-PREVIEW-SNAPSHOT-20261103: one chat input, and an obsolete trial cannot publish a record.
    const serial = ++previewSerial;
    const startedAt = now();
    const selectedSettings = engine.normalizeSettings(settingsOverride || settings);
    const selectedTextOverrides = textOverrides;
    const peerPlaceSelectionCache = peerCache(selectedSettings, true);
    const chat = clone(messages());
    const composer = globalThis.document?.getElementById('send_textarea');
    const draft = !composer?.readOnly && !selectedSettings.skipUserLocationInput ? composer?.value?.trim() : '';
    if (draft) chat.push({ is_user: true, mes: draft });
    const requestType = 'preview';
    const selection = {parentStationSelectionCache:{}, interestSelectionCache:{}, peerPlaceSelectionCache};
    let placeOptions;
    try {
      placeOptions = await preparePlaceRequest(requestType, selectedSettings, chat, peerPlaceSelectionCache);
      if (serial !== previewSerial) return null;
      await prepareGenerationBodies(chat, selectedSettings, {...placeOptions, ...selection, requestType, textOverrides:selectedTextOverrides});
    } catch (error) {
      if (serial !== previewSerial) return null;
      throw error;
    }
    if (serial !== previewSerial) return null;
    const result = engine.runEngine(chat, selectedSettings, { ...placeOptions, ...selection, placeExclusiveEntries: store.read()?.[PLACE_EXCLUSIVE_STORAGE_KEY], requestType, textOverrides: selectedTextOverrides });
    result.diagnostics.previewInput = draft ? 'draft' : 'chat';
    if (!settingsOverride)rememberPeerPrediction(peerPlaceSelectionCache,selectedSettings);
    lastPreview = { kind: 'preview', status: 'preview', startedAt, completedAt: now(), prompt: result.prompt, packageIds: [...result.packageIds], diagnostics: { ...result.diagnostics, route: 'panel_preview', macro: '{{' + engine.data.macroName + '}}', packageIds: [...result.packageIds], previewPrompt: result.prompt }, error: null };
    notify('preview');
    return result;
  }

  async function start() {
    if (started) return { started: true, duplicate: false };
    refreshCaches(Boolean(await prepareUserData?.(store.read())));
    await capturePersonalPlaces();
    const target = readContext();
    for (const [name, callback] of [['GENERATION_AFTER_COMMANDS', handleGeneration], ['MESSAGE_SENT', onUserMessageSent], ['GENERATE_AFTER_DATA', onOutgoingPrompt], ['MESSAGE_RECEIVED', onReplyReceived], ['GENERATION_ENDED', onGenerationEnded], ['GENERATION_STOPPED', onGenerationStopped], ['CHAT_CHANGED', onChatChanged]]) {
      const event = target.eventTypes?.[name] || name;
      if (target.eventSource?.on) {
        if (['MESSAGE_RECEIVED', 'GENERATION_ENDED', 'GENERATION_STOPPED'].includes(name) && target.eventSource.makeFirst) target.eventSource.makeFirst(event, callback);
        else target.eventSource.on(event, callback);
        listeners.push([target.eventSource, event, callback]);
      }
    }
    started = true;
    try {
      if (initialEngine.data.regionPackageMode) clearImportSlots = store.setImportSlots?.(
        container => (initialEngine.withUserData ? initialEngine.withUserData(container) : engine).data.editableTextSlots.slots);
      if (typeof target.macros?.register === 'function' && target.powerUserSettings?.experimental_macro_engine !== false) {
        target.macros.register(engine.data.macroName, { handler: expandMacro, description: 'Living Japan 背景资料锚点' });
        macroContext = () => target.macros.registry?.unregisterMacro?.(engine.data.macroName);
      } else if (typeof target.registerMacro === 'function') {
        target.registerMacro(engine.data.macroName, expandMacro, 'Living Japan 背景资料锚点');
        macroContext = () => target.unregisterMacro?.(engine.data.macroName);
      }
    } catch (error) { stop(); throw error; }
    notify('ready');
    return { started: true, duplicate: false };
  }

  async function placeEditModel(entityOrId, { isNew = false, parentId } = {}) {
    const state = store.read(), edits = normalizePlaceEdits(state.placeEdits);
    let id = typeof entityOrId === 'string' ? entityOrId : entityOrId?.id;
    if (!id && isNew) {
      id = await reservePlaceNumber(store, {officialHighWater:prepareUserData?.officialPlaceHighWater,
        hasBuiltin:prepareUserData?.hasBuiltinPlaceNumber});
      newPlaceDrafts.add(id);
    }
    if (!id) throw new Error('请选择要编辑的地点');
    const existingCreated = edits.created[id], draftNew = isNew && !existingCreated;
    if (!draftNew) { await prepareUserData?.(state); refreshCaches(); }
    let builtinEntity = await prepareUserData?.resolveBuiltin?.(id);
    const canDeletePersonalPlace = Boolean(existingCreated && !builtinEntity);
    if (!builtinEntity && !existingCreated && !draftNew) builtinEntity = canonicalPlaceContext(id, initialEngine.data) || (initialEngine.data.places || []).find(row => row.placeId === id);
    builtinEntity = builtinEntity ? { ...builtinEntity, id: builtinEntity.id || builtinEntity.placeId, name: builtinEntity.name || builtinEntity.label } : null;
    const resolved = !draftNew ? await prepareUserData?.resolve?.(id) : null;
    if (!builtinEntity && resolved?.personalPlace) builtinEntity = resolved;
    if (resolved?.id && !existingCreated) id = resolved.id;
    if (!builtinEntity && !existingCreated && !draftNew && typeof entityOrId !== 'object') throw new Error('找不到当前地点');
    let source = builtinEntity || (existingCreated ? { id, ...existingCreated, userCreated: true } : entityOrId && typeof entityOrId === 'object' ? entityOrId : { id, name: '', type: '具名地点', parentId, fullNames: [] });
    if (draftNew && engine.data.isolatedBoardRuntime && !source.regionCode) source = { ...source, regionCode: engine.data.boardId };
    if (draftNew && parentId) {
      const parent = await prepareUserData?.browseNode?.(parentId);
      source = { ...source, parentId, adminNodeId: parent?.type === '行政区' ? parent.id : parent?.adminNodeId || parent?.adminPath?.at(-1) || null,
        adminPath: parent?.type === '行政区' ? [...(parent.adminPath || []).filter(value => value !== parent.id), parent.id] : parent?.adminPath || [],
        adminNodes: parent?.adminNodes || [], regionCode: parent?.regionCode || engine.data.boardId || '00' };
    }
    if (draftNew && (engine.data.isolatedBoardRuntime || prepareUserData?.nameSurfaceVersion === 1)) source = { ...source, nameSurfaceVersion: 1, originalName: '', searchAliases: [] };
    else if (engine.data.isolatedBoardRuntime && source && !source.nameSurfaceVersion) source = normalizeSurfacePlaceEntity(source);
    const entity = applyPlaceEdit(source, { placeEdits: edits }), builtin = placeEditValues(source), values = placeEditValues(entity);
    const ids = new Set(placeIdentityIds(resolved || entity, engine.data)); ids.add(id);
    let packages = (engine.data.packages || []).filter(item => !item.materialFragmentId && !item.materialAnchor && (ids.has(item.placeId) || resolved?.packageIds?.includes(item.id)));
    if (packages.length) { await ensureBodies(packages.map(item => item.id)); packages = packages.map(item => engine.data.packages.find(next => next.id === item.id)); }
    if (!draftNew) { await ensureSummaries([source]); values.summary = placeIntroduction(entity, engine.data); builtin.summary = placeIntroduction(source, { ...engine.data, placeEdits: normalizePlaceEdits(), materialLibrary: initialEngine.data.materialLibrary }); }
    const bodyVariants = packages.flatMap(item => engine.editableVariantsForPackage(item).map(variant => {
      const record = engine.normalizeTextOverrides(store.read().livingJapanTextOverrides).records?.[variant.slotKey];
      const slot = item.userSlotId && state.customSlots?.[item.userSlotId];
      return { slotKey: variant.slotKey, packageId: item.id, calendarSegmentId: variant.calendarSegmentId || null, title: item.displayName || values.name,
        body: record ? record.body : variant.body || '', builtinBody: variant.body || '', custom: Boolean(record), userSlot: Boolean(item.userSlotId && item.userSlotId !== placeEditSlotId(id) && !slot?.placeEditPrimary), virtual: false };
    }));
    if (!bodyVariants.length) bodyVariants.push({ slotKey: 'P/' + placeEditPackageId(id), packageId: placeEditPackageId(id), calendarSegmentId: null, title: values.name || '地点正文', body: '', builtinBody: '', custom: false, userSlot: false, virtual: true });
    const record = placeEditRecord({ ...resolved, id }, { placeEdits: edits });
    const bindings = placeBindingGroups(resolved || entity, engine.data);
    builtin.bindings = placeBindingGroups(source, initialEngine.data);
    const overriddenFields = Object.keys(record?.fields || {});
    if (placeIdentityIds(resolved || entity, engine.data).some(key => Object.hasOwn(state.materialLibrary?.places?.[key] || {}, 'summary')) && !overriddenFields.includes('summary')) overriddenFields.push('summary');
    if (bindings.length && !overriddenFields.includes('bindings')) overriddenFields.push('bindings');
    return { id, canDeletePersonalPlace, hasBuiltin:Boolean(builtinEntity && !builtinEntity.personalPlace && !draftNew && !existingCreated), personalPlace:Boolean(source.personalPlace), administrativeReferenceOnly: !engine.data.isolatedBoardRuntime && Boolean(source.isAdministrative || source.type === '行政区'), editOwnerId: record?.id || id, identityIds: [...ids], isNew: draftNew, values, builtin, permissions: placeEditPermissions(builtinEntity || source, Boolean(existingCreated || draftNew)), bodyVariants, overriddenFields, bindings };
  }

  async function savePlaceEdit(id, options = {}) {
    if (options.isNew && (!newPlaceDrafts.has(id) || Object.hasOwn(store.read().placeEdits?.created || {}, id))) throw new Error('此新地点草稿的编号已失效，请重新打开新增地点');
    const model = await placeEditModel(id, { isNew: options.isNew }), before = store.read(), created = model.isNew || Object.hasOwn(before.placeEdits?.created || {}, model.id);
    const candidate = clone(before); candidate.placeEdits = normalizePlaceEdits(candidate.placeEdits);
    const table = created ? candidate.placeEdits.created : candidate.placeEdits.overrides;
    const owner = created ? model.id : model.editOwnerId;
    const previous = table[owner] || {};
    let patch = options.restoreAll && !created ? {} : clone(previous);
    const restoreFields = new Set(options.restoreFields || []);
    const parentFields = ['parentIsNavigation','parentMembershipKind','adminNodeId', 'adminPath', 'adminNodes', 'regionCode'];
    if (restoreFields.has('parentId')) for (const key of parentFields) restoreFields.add(key);
    if (restoreFields.has('type') || restoreFields.has('typeId')) for (const key of ['type', 'typeId', 'subtype']) restoreFields.add(key);
    if (options.restoreAll && !created) for (const key of [...model.overriddenFields, 'summary', 'bindings']) restoreFields.add(key);
    for (const key of restoreFields) delete patch[key];
    const input = options.fields || {};
    for (const [key, value] of Object.entries(input)) {
      if (!permitsPlaceField(model.permissions, key)) continue;
      if (created || JSON.stringify(value) !== JSON.stringify(model.builtin[key])) patch[key] = clone(value);
      else { delete patch[key]; restoreFields.add(key); }
    }
    if (created && model.isNew) patch = { ...model.values, ...patch };
    if (restoreFields.has('parentId')) for (const key of parentFields) delete patch[key];
    if (model.builtin.nameSurfaceVersion === 1) {
      if (!(patch.name ?? model.builtin.name)?.trim()) throw new Error('请填写地点表面名');
      if (Object.keys(patch).some(field => field !== 'nameSurfaceVersion')) patch.nameSurfaceVersion = 1;
      else delete patch.nameSurfaceVersion;
    }
    if (model.permissions.structure && Object.hasOwn(options, 'bindings')) patch.bindings = clone(options.bindings);
    if (Object.hasOwn(input, 'mapStationId') && input.mapStationId && !restoreFields.has('mapStationId')) {
      if (!model.permissions.builtinStation && !isEditableRailStationType(input.typeId || model.values.typeId)) throw new Error('请选择铁路车站再设置对应地图车站');
      if (input.mapStationId === model.id) throw new Error('地点已是自己的地图车站');
      const target = await prepareUserData?.resolve?.(input.mapStationId);
      if (!target || (target.kind !== 'station' && !isEditableRailStationType(target.typeId)) || target.mapStationId || target.officialRail?.mapStationId && target.officialRail.mapStationId !== target.id) throw new Error('请选择一个有效的地图车站');
    }
    if (Object.hasOwn(input, 'parentId') && permitsPlaceField(model.permissions,'parentId') && !restoreFields.has('parentId')) {
      const parentId = input.parentId, seen = new Set(), pending = [parentId];
      while (pending.length) {
        const current = pending.pop();
        if (!current) continue;
        if (current === model.id) throw new Error('地点不能归属到自己或自己的下辖地点');
        if (seen.has(current)) continue;
        seen.add(current);
        const parent = await prepareUserData?.browseNode?.(current);
        if (parent) pending.push(...(parent.parents || []).map(ref => typeof ref === 'string' ? ref : ref.id));
      }
      const parent = parentId ? await prepareUserData?.browseNode?.(parentId) : null;
      if (parentId && !parent) throw new Error('找不到所选上级');
      patch.parentMembershipKind = parent?.kind === 'station' || parent?.kind === 'facility' ? 'facility_member' : null;
      patch.parentIsNavigation = Boolean(parent?.isNavigation || parent?.kind === 'navigation-region');
      patch.adminNodeId = parent?.type === '行政区' ? parent.id : parent?.adminNodeId || parent?.adminPath?.at(-1) || null;
      patch.adminPath = parent?.type === '行政区' ? [...(parent.adminPath || []).filter(value => value !== parent.id), parent.id] : parent?.adminPath || [];
      patch.adminNodes = parent?.adminNodes || []; patch.regionCode = parent?.regionCode || engine.data.boardId || '00';
    }
    if (created && !patch.coordinates) throw new Error('请先在地图上选择地点落点');
    if (!created && restoreFields.size) for (const other of model.identityIds) {
      if (other === owner || !Object.hasOwn(table, other)) continue;
      for (const key of restoreFields) delete table[other][key];
      if (!Object.keys(table[other]).length) delete table[other];
    }
    if (Object.keys(patch).length) table[owner] = patch; else delete table[owner];
    candidate.placeEdits = normalizePlaceEdits(candidate.placeEdits);
    const ids = new Set(placeIdentityIds({ id: model.id }, engine.data)); ids.add(model.id);
    if (restoreFields.has('summary')) for (const key of ids) if (candidate.materialLibrary?.places?.[key]) delete candidate.materialLibrary.places[key].summary;
    if (restoreFields.has('bindings')) for (const [key, binding] of Object.entries(candidate.materialLibrary?.bindings || {})) if (ids.has(binding.entityId)) delete candidate.materialLibrary.bindings[key];
    const texts = candidate[engine.data.textOverrideKey] ||= { schemaVersion: 1, records: {}, orphans: {} };
    const currentBuiltin=await prepareUserData?.resolveBuiltin?.(model.id);
    capturePersonalPlace(engine.data,candidate,currentBuiltin || {...model.builtin,...model.values,id:model.id,...patch});
    candidate.placeBodyOverrides ||= {};
    texts.records ||= {}; texts.orphans ||= {};
    const restoreBodies = new Set(options.restoreBodies || []);
    if (options.restoreAll && !created) for (const variant of model.bodyVariants) if (!variant.userSlot) restoreBodies.add(variant.slotKey);
    for (const key of restoreBodies) {
      const variant=model.bodyVariants.find(row=>row.slotKey===key), target=variant&&placeBodyTarget(engine.data,variant.packageId,variant.calendarSegmentId);
      if (target) { delete candidate.placeBodyOverrides[target.id]?.[target.branch]; if (!Object.keys(candidate.placeBodyOverrides[target.id] || {}).length) delete candidate.placeBodyOverrides[target.id]; }
      delete texts.records[key]; delete texts.orphans[key];
    }
    for (const [slotKey, body] of Object.entries(options.bodies || {})) {
      if (typeof body !== 'string') throw new Error('正文应为文字');
      const variant = model.bodyVariants.find(row => row.slotKey === slotKey);
      if (!variant) throw new Error('找不到当前地点的正文分支');
      const target=placeBodyTarget(engine.data,variant.packageId,variant.calendarSegmentId) || (variant.virtual ? {id:model.id,branch:'main'} : null);
      if (target) {
        (candidate.placeBodyOverrides[target.id] ||= {})[target.branch]={...placeBodyRecord(engine.data,variant,body),placeId:target.id,baseBuiltinSha256:engine.data.editableTextSlots?.slots?.[slotKey]?.bodySha256 || '',savedAt:now(),sourceRelease:engine.data.releaseId || ''};
        delete texts.records[slotKey]; delete texts.orphans[slotKey];
        continue;
      }
      texts.records[slotKey] = { slotKey, packageId: variant.packageId, calendarSegmentId: variant.calendarSegmentId, body, placeId:model.id, baseBuiltinSha256: engine.data.editableTextSlots?.slots?.[slotKey]?.bodySha256 || '', savedAt: now(), sourceRelease: engine.data.releaseId || '' };
      delete texts.orphans[slotKey];
    }
    if (initialEngine.withUserData) initialEngine.withUserData(candidate);
    prunePersonalPlaces(candidate);
    await store.update(() => candidate, { expectedRevision: before.revision });
    newPlaceDrafts.delete(model.id);
    refreshCaches(Boolean(await prepareUserData?.(store.read())) || true);
    notify('place-edited');
    if((options.restoreAll || model.personalPlace) && !(await prepareUserData?.resolve?.(model.id)))return {id:model.id,removed:true};
    return placeEditModel(model.id);
  }

  async function deletePlaceEdit(id) {
    const targetId = String(id || '').trim();
    if (!targetId || !isPlaceNumber(targetId)) throw new Error('无效点位编号');
    const before = store.read();
    const createdRecord = before.placeEdits?.created?.[targetId];
    if (!createdRecord || await prepareUserData?.resolveBuiltin?.(targetId)) throw new Error('只能删除个人自建点位');
    let result;
    const saved = await store.update(draft => {
      result = removeCreatedPlaceData(engine.data, draft, targetId, userPackageId);
    }, { expectedRevision: before.revision });
    newPlaceDrafts.delete(targetId);
    await prepareUserData?.(saved);
    refreshCaches(true);
    notify('place-edited');
    return result;
  }

  function stop() {
    previewSerial++;
    clearImportSlots?.();
    clearImportSlots = null;
    clearTimeout(currentRequest?.endTimer);
    guardKind = 'none';
    macroContext?.();
    macroContext = null;
    for (const [source, event, callback] of listeners.splice(0)) {
      if (source.removeListener) source.removeListener(event, callback);
      else source.off?.(event, callback);
    }
    started = false;
    currentRequest = lastDiagnostics = lastActualInjection = lastPreview = null;
    notify('stopped');
  }

  const runtime = {
    capturePersonalPlaces,
    async restoreSetting(path) {
      const parts=Array.isArray(path)?path:String(path).split('.');
      await store.update(draft=>{let owner=draft[engine.data.settingsKey];for(const part of parts.slice(0,-1))owner=owner?.[part];if(owner)delete owner[parts.at(-1)];if(parts[0]==='packages'){const target=placeBodyTarget(engine.data,parts[1],null);if(target)delete draft[engine.data.settingsKey].placeSwitches?.[target.id];}});refreshCaches();return clone(settings);
    },
    start, stop, handleGeneration, expandMacro, previewCurrent,
    readPlaceEdit: placeEditModel,
    savePlaceEdit,
    async savePlaceExclusiveEntries(placeId, entries) {
      const pid = String(placeId || '').trim();
      if (!isPlaceNumber(pid)) throw new Error('无效点位编号');
      const authorList = engine.authorPlaceExclusiveEntriesFor ? engine.authorPlaceExclusiveEntriesFor(pid) : (engine.data?.authorPlaceExclusiveEntries?.[pid] || []);
      const overlayDelta = computeUserExclusiveOverlayForPlace(pid, authorList, entries);
      await store.update(draft => {
        const nextMap = normalizePlaceExclusiveOverlayMap(draft[PLACE_EXCLUSIVE_STORAGE_KEY] || {});
        if (overlayDelta.length) nextMap[pid] = overlayDelta;
        else delete nextMap[pid];
        if (Object.keys(nextMap).length) draft[PLACE_EXCLUSIVE_STORAGE_KEY] = nextMap;
        else delete draft[PLACE_EXCLUSIVE_STORAGE_KEY];
      });
      refreshCaches(true);
      notify('refreshed');
      return clone(engine.placeExclusiveEntriesFor ? engine.placeExclusiveEntriesFor(pid, store.read()) : overlayDelta.filter(x => !x.withdrawn));
    },
    async restoreWithdrawnExclusive(pid, entryId) {
      const author = engine.authorPlaceExclusiveEntriesFor?.(pid)?.find(item => item.id === entryId);
      if (!author) throw new Error('当前作者版本已移除此条');
      const current = engine.placeExclusiveEntriesFor(pid, store.read());
      await runtime.savePlaceExclusiveEntries(pid, [...current.filter(item => item.id !== entryId), author]);
      return true;
    },
    async openPlaceExclusiveEditor(entity, entryId = null, ownerDocument, {ask, onAfterSave, duplicateFromId} = {}) {
      const target = typeof entity === 'string' ? { id: entity, name: entity } : entity;
      const pid = String(target?.id || '').trim();
      if (!isPlaceNumber(pid)) return false;
      const currentList = engine.placeExclusiveEntriesFor ? engine.placeExclusiveEntriesFor(pid, store.read()) : [];
      const authorList = engine.authorPlaceExclusiveEntriesFor ? engine.authorPlaceExclusiveEntriesFor(pid) : [];
      return openPlaceExclusiveModal({
        doc: ownerDocument || globalThis.document?.querySelector('#living-japan-shell iframe:not([hidden])')?.contentDocument,
        entity: target,
        entryId,
        duplicateFromId,
        ask,
        onAfterSave,
        existingEntries: currentList,
        authorEntries: authorList,
        publicEvents: Object.values(engine.data.materialLibrary?.fragments || {}).filter(f=>f.officialEventSourceId || !f.ownBody && engine.data.materialLibrary?.categories[f.categoryId]?.layer==='EV'),
        onSave: list => runtime.savePlaceExclusiveEntries(pid, list),
      });
    },
    restorePlaceEdit: (id, fields) => savePlaceEdit(id, fields ? { restoreFields: fields } : { restoreAll: true }),
    deletePlaceEdit,
    isBooted: () => started,
    isMacroRegistered: () => Boolean(macroContext),
    getLastDiagnostics: () => clone(lastDiagnostics),
    getLastActualInjection: () => clone(lastActualInjection),
    getGuardKind: () => guardKind,
    getLastPreview: () => clone(lastPreview),
    readDiagnosticRecord(kind, previousSnapshot) {
      const source = kind === 'preview' ? lastPreview : lastActualInjection;
      if (!source) return null;
      if (diagnosticSnapshotSources.get(previousSnapshot) === source) return previousSnapshot;
      const snapshot = clone(source);
      diagnosticSnapshotSources.set(snapshot, source);
      return snapshot;
    },
    readSettings: async () => { refreshCaches(); return clone(settings); },
    readTextOverrides: async () => { refreshCaches(); return clone(textOverrides); },
    readUIPreferences: async () => { refreshCaches(); return clone(uiPreferences); },
    saveSettings: value => saveField(engine.data.settingsKey, value, engine.normalizeSettings),
    saveTextOverrides: value => saveField(engine.data.textOverrideKey, value, engine.normalizeTextOverrides),
    saveUIPreferences: value => saveField(engine.data.uiPreferencesKey, value, engine.normalizeUIPreferences),
    async saveMaterialLibrary(value) {
      const normalized = normalizeMaterialLibrary(value);
      const candidate = { ...store.read(), materialLibrary: normalized };
      // LJ-MATERIAL-CONFIRMED-20261119: validate privately; publish catalog ownership only after confirmed readback.
      initialEngine.withUserData(candidate);
      await store.update(draft => { draft.materialLibrary = normalized; });
      refreshCaches(Boolean(await prepareUserData?.(store.read())) || true);
      return clone(normalized);
    },
    // LJ-R28-MATERIAL-DELETE: commit the library and only its owned draft slots in one verified write.
    async deletePersonalMaterials({categoryIds = [], fragmentIds = []}) {
      await store.update(draft => {
        const library = draft.materialLibrary, categories = new Set(categoryIds), fragments = new Set(fragmentIds);
        for (const entry of Object.values(library.fragments)) {
          if (categories.has(entry.categoryId)) fragments.add(entry.id);
        }
        for (const id of categories) delete library.categories[id];
        for (const id of fragments) delete library.fragments[id];
        for (const [id, binding] of Object.entries(library.bindings)) {
          if (categories.has(binding.categoryId)) delete library.bindings[id];
        }

        const packages = new Set([...fragments].map(materialPackageId));
        const ownPrefixes = [...categories].map(id => materialPackageId(materialOwnFragmentId(id)));
        const overrides = draft[engine.data.textOverrideKey];
        for (const slots of [overrides.records, overrides.orphans]) {
          for (const [key, record] of Object.entries(slots)) {
            const packageId = record.packageId || key.slice(key.lastIndexOf('/') + 1);
            if (packages.has(packageId) || ownPrefixes.some(prefix => packageId.startsWith(prefix))) delete slots[key];
          }
        }
        initialEngine.withUserData(draft);
      });
      await prepareUserData?.(store.read());
      refreshCaches(true);
    },
    async saveTextOverride(packageId, calendarSegmentId, body) {
      const variant = engine.editableVariantsForPackage(packageId).find(item => (item.calendarSegmentId || null) === (calendarSegmentId || null));
      if (!variant) throw new Error('找不到当前资料包正文分支');
      const clearFragment = engine.data.packages.some(item => item.id === packageId && item.materialFragmentId) && typeof body === 'string' && !body.trim();
      const target=placeBodyTarget(engine.data,packageId,calendarSegmentId), candidate=store.read();
      const item=engine.data.packages.find(row=>row.id===packageId);
      if (item?.placeId && !item.materialFragmentId && !item.materialAnchor) await textPlaceSnapshot(candidate,item.placeId);
      await store.update(draft => {
        if(item?.placeId&&candidate.personalPlaces?.[item.placeId]){draft.personalPlaces||={};draft.personalPlaces[item.placeId]=candidate.personalPlaces[item.placeId];}
        if (target) {
          draft.placeBodyOverrides ||= {};
          (draft.placeBodyOverrides[target.id] ||= {})[target.branch]={...placeBodyRecord(engine.data,variant,body,engine.createOverrideRecord(variant,body)),placeId:target.id};
          delete draft.livingJapanTextOverrides.records[variant.slotKey];delete draft.livingJapanTextOverrides.orphans[variant.slotKey];return;
        }
        const next = engine.normalizeTextOverrides(draft[engine.data.textOverrideKey]);
        if (clearFragment) delete next.records[variant.slotKey];
        else next.records[variant.slotKey] = {...engine.createOverrideRecord(variant, body),...(!item?.materialFragmentId&&!item?.materialAnchor&&isPlaceNumber(item?.placeId)?{placeId:item.placeId}:{})};
        delete next.orphans[variant.slotKey];
        draft[engine.data.textOverrideKey] = stripProjectedPlaceRecords(engine.data,draft,next);
      });
      refreshCaches(Boolean(await prepareUserData?.(store.read())) || true); return clone(textOverrides);
    },
    async removeTextOverride(packageId, calendarSegmentId) {
      const variant = engine.editableVariantsForPackage(packageId).find(item => (item.calendarSegmentId || null) === (calendarSegmentId || null));
      if (!variant) throw new Error('找不到当前资料包正文分支');
      const target=placeBodyTarget(engine.data,packageId,calendarSegmentId);
      await store.update(draft => { const next = clone(draft[engine.data.textOverrideKey]); delete next.records[variant.slotKey]; delete next.orphans[variant.slotKey]; draft[engine.data.textOverrideKey] = stripProjectedPlaceRecords(engine.data,draft,next);if(target){delete draft.placeBodyOverrides?.[target.id]?.[target.branch];if(!Object.keys(draft.placeBodyOverrides?.[target.id]||{}).length)delete draft.placeBodyOverrides?.[target.id];}prunePersonalPlaces(draft); });
      refreshCaches(Boolean(await prepareUserData?.(store.read())) || true); return clone(textOverrides);
    },
    exportTextOverrides: () => engine.serializeTextOverrides(textOverrides),
    async importTextOverrides(value) {
      const parsed = engine.parseTextOverrideImport(migrateLegacyTextFile(value, {japan:!engine.data.isolatedBoardRuntime}), textOverrides);
      parsed.store = await saveField(engine.data.textOverrideKey, parsed.store, engine.normalizeTextOverrides);
      return clone(parsed);
    }
  };
  refreshCaches();
  return { get runtime() { return runtime; }, get engine() { return engine; }, start, stop, ensureBodies, ensureSummaries, prepareCalendarLocation, async refresh(force = false) { const changed = await prepareUserData?.(store.read()); refreshCaches(force || Boolean(changed)); notify('refreshed'); return engine; }, preview: previewCurrent };
}
