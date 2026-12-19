"""Validation and arithmetic shared by the academic assessment endpoints."""

from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from fastapi import HTTPException


def decimal_mark(value, label: str) -> Decimal:
    if isinstance(value, bool) or value is None or value == '':
        raise HTTPException(422, f'{label} must be a number')
    try:
        number = Decimal(str(value))
    except (InvalidOperation, ValueError):
        raise HTTPException(422, f'{label} must be a number') from None
    if not number.is_finite():
        raise HTTPException(422, f'{label} must be finite')
    return number


def rounded_mark(value: Decimal) -> float:
    return float(value.quantize(Decimal('0.01'), rounding=ROUND_HALF_UP))


def validate_structure(data: dict) -> dict:
    name = str(data.get('name') or '').strip()
    if not name or len(name) > 160:
        raise HTTPException(422, 'Enter an assessment structure name')
    ca = decimal_mark(data.get('caPercent'), 'Continuous assessment percentage')
    exam = decimal_mark(data.get('examPercent'), 'Examination percentage')
    if not 0 < ca < 100 or not 0 < exam < 100 or ca + exam != 100:
        raise HTTPException(422, 'Continuous assessment and examination percentages must total 100')
    raw_max = decimal_mark(data.get('totalRawMarks', 100), 'Total raw assessment marks')
    if raw_max <= 0 or raw_max != Decimal(str(rounded_mark(raw_max))):
        raise HTTPException(422, 'Total raw marks must be positive with at most two decimal places')
    activities = data.get('activities')
    if not isinstance(activities, list) or not activities or len(activities) > 100:
        raise HTTPException(422, 'Add between 1 and 100 assessment activities')
    normalized, names, ids = [], set(), set()
    for activity in activities:
        if not isinstance(activity, dict):
            raise HTTPException(422, 'Assessment activity is invalid')
        activity_id = str(activity.get('id') or '').strip()
        activity_name = str(activity.get('name') or '').strip()
        maximum = decimal_mark(activity.get('maxMarks'), 'Activity maximum marks')
        if not activity_id or not activity_name or len(activity_name) > 100 or maximum <= 0 or maximum != Decimal(str(rounded_mark(maximum))):
            raise HTTPException(422, 'Every activity needs a name and positive maximum marks')
        if activity_id in ids or activity_name.casefold() in names:
            raise HTTPException(422, 'Assessment activities must have unique names and identities')
        ids.add(activity_id)
        names.add(activity_name.casefold())
        normalized.append({'id': activity_id, 'name': activity_name, 'maxMarks': rounded_mark(maximum)})
    if sum(Decimal(str(item['maxMarks'])) for item in normalized) != raw_max:
        raise HTTPException(422, 'Assessment activity maximum marks must match total raw assessment marks')
    return {'name': name, 'caPercent': rounded_mark(ca),
            'examPercent': rounded_mark(exam), 'totalRawMarks': rounded_mark(raw_max), 'activities': normalized}


def assessment_totals(structure: dict, scores: dict) -> dict:
    total = Decimal(0)
    complete = True
    for activity in structure['activities']:
        value = scores.get(activity['id'])
        if value is None or value == '':
            complete = False
            continue
        mark = decimal_mark(value, activity['name'])
        maximum = Decimal(str(activity['maxMarks']))
        if mark < 0 or mark > maximum:
            raise HTTPException(422, f"{activity['name']} score must be between 0 and {maximum:g}")
        total += mark
    raw_max = decimal_mark(structure.get('totalRawMarks', 100), 'Total raw assessment marks')
    if raw_max <= 0:
        raise HTTPException(422, 'Invalid total raw assessment marks')
    weighted = total * Decimal(str(structure['caPercent'])) / raw_max
    return {'rawTotal': rounded_mark(total),
            'weightedAssessment': rounded_mark(weighted) if complete else None,
            'complete': complete}
