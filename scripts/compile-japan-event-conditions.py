"""Regenerate the published Japanese festival condition data from its reviewed inputs."""

import argparse
from collections import defaultdict
import hashlib
import json
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
MATERIALS = ROOT / 'data' / 'materials'
RELEASE = MATERIALS / 'japan-ev-SDQ20261126.4.json'
PUBLISHED = MATERIALS / 'japan-ev-conditions-SDQ20261126.4.json'
REVIEW = Path(__file__).with_name('japan-event-review.json')


def read_json(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def clean_words(values):
    return list(dict.fromkeys(value.strip() for value in values if value.strip()))


def compile_conditions(release, articles):
    categories = {row['id']: row for row in release['categories']}
    regions = {row['id'] for row in release['regions']} | {'jp', '@any'}
    groups = defaultdict(list)
    for fragment in release['fragments']:
        groups[categories[fragment['categoryId']]['name']].append(fragment)

    names = [row['name'] for row in articles]
    if len(articles) != 1005 or len(release['fragments']) != 1006 or set(names) != groups.keys() or len(names) != len(set(names)):
        raise ValueError('The review must match all 1,005 articles and 1,006 official fragments.')

    output = dict(schemaVersion=1, authorId=release['authorId'], workId=release['workId'],
                  version=release['version'], categories={}, fragments={})
    for item in articles:
        name = item['name']
        fragments = groups[name]
        terms, places = (clean_words(item[key]) for key in ('terms', 'places'))
        lead_days = item['lead']
        plan = item.get('planning') if not lead_days else None
        output['categories'][fragments[0]['categoryId']] = {'activationKeywords': terms}
        for fragment in fragments:
            body_digest = hashlib.sha256(fragment['body'].encode('utf-8')).hexdigest()
            if body_digest != item['bodySha256']:
                raise ValueError(f'{name}: the body has changed since the review.')
            change = {}
            region = item.get('regionFix')
            if region and region != fragment['regionId']:
                if region not in regions:
                    raise ValueError(f'{name}: unknown region {region}.')
                change['regionId'] = region
            dates = item.get('calendarFix', {})
            calendar = {**(fragment.get('calendar') or {}), **dates}
            if lead_days and not calendar.get('start'):
                raise ValueError(f'{name}: advance notice needs a calendar start.')
            if calendar.get('start'):
                change['calendar'] = {**dates, 'leadDays': lead_days, 'tailDays': 0}
                if fragment['id'] in ('FE3066SG2','FBGEI9UBB','F2M2OLQAM','F8V9XQ0GW'):
                    change['calendar']['additionalDates'] = []
                if fragment['id'] == 'FOSHD90XE':
                    change['calendar'].update(start=calendar['start'], end=calendar['end'])
                if lead_days:
                    change['eventPreview'] = {'placeNames': places}
                if item.get('timingNote'):
                    change.setdefault('eventPreview', {'placeNames': []})['timingNote'] = item['timingNote']
                if name.startswith('天皇诞生日') and name.endswith(('（平成版）', '（令和版）')):
                    change.setdefault('eventPreview', {'placeNames': []})['requiresYear'] = True
            if fragment['id'] in item.get('onsite', {}):
                change['conditions'] = item['onsite'][fragment['id']]
            if plan:
                change['eventPreview'] = {
                    'placeNames': plan['places'],
                    'planning': {key: value for key, value in plan.items() if key not in ('venueScopes', 'places')},
                }
                if plan.get('venueScopes'):
                    change['eventPreview']['venueScopes'] = plan['venueScopes']
            if item.get('venueScopes') and lead_days:
                scopes = item['venueScopes']
                if {anchor for scope in scopes for anchor in scope['anchors']} != set(places):
                    raise ValueError(f'{name}: the venue scope does not match the reviewed list of venues.')
                change['eventPreview']['venueScopes'] = scopes
            output['fragments'][fragment['id']] = change
    return output


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, help='Write to a new file. The published file is never overwritten.')
    args = parser.parse_args()
    output = compile_conditions(read_json(RELEASE), read_json(REVIEW))
    if args.output:
        with args.output.open('x', encoding='utf-8', newline='\n') as path:
            path.write(json.dumps(output, ensure_ascii=False, separators=(',', ':')))
    elif output != read_json(PUBLISHED):
        parser.exit(1, 'Published event conditions differ from the reviewed inputs.\n')
    print(f"{len(output['categories'])} reviewed articles, {len(output['fragments'])} fragments")


if __name__ == '__main__':
    main()
