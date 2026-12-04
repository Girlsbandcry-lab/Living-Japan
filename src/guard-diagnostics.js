const ambiguousReasons = new Set([
  'administrative_context_missing', 'administrative_context_ambiguous',
  'administrative_context_mismatch', 'ambiguous_named_place',
]);

// LJ-R41-GUARD: classify the completed request's existing evidence, without a second scan.
export function injectionGuardKind(record) {
  if (record.status === 'macro_not_expanded') return 'missing-macro';
  if (record.status === 'macro_dropped') return 'dropped-macro';
  const d = record.diagnostics;
  const hasDate = !!(d.restoredStoryState || d.channels?.TN?.state)?.date;
  const place = d.placeMatch;
  const direct = place?.directPlaceIds ?? d.livingAreaExpansion?.directPlaceIds;
  const hasPlace = !!(direct?.length || d.materialPipeline?.selected?.some(hit => hit.genericFallback));
  const ambiguous = !direct?.length && (ambiguousReasons.has(place?.stopReason) ||
    place?.administrativeRejections?.some(rejection => ambiguousReasons.has(rejection.reason)));
  if (!hasDate && !hasPlace && !ambiguous) return 'missing-both';
  if (!hasDate && hasPlace) return 'missing-time';
  if (ambiguous) return 'ambiguous-place';
  if (!hasPlace) return 'missing-place';
  return 'none';
}
