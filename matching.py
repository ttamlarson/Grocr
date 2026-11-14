import re

def normalise(text): return re.sub(r'[^a-z0-9]+',' ',(text or '').lower()).strip()
def match_confidence(a,b):
    if a.get('barcode') and b.get('barcode') and a['barcode']==b['barcode']: return 1.0
    if a.get('match_group') and a.get('match_group')==b.get('match_group'): return 0.98
    # Do not auto-match on name alone: pack size and brand must also agree.
    required=('name','brand','size','unit')
    if all(a.get(k) not in (None,'') and b.get(k) not in (None,'') for k in required) and normalise(a.get('name'))==normalise(b.get('name')) and normalise(a.get('brand'))==normalise(b.get('brand')) and a.get('size')==b.get('size') and a.get('unit').lower()==b.get('unit').lower(): return 0.9
    return 0.0
