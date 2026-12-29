"""Build the HAMMony static lookup index. Requires only Python 3.10+."""
import collections
import json
import re
import xml.etree.ElementTree as ET
from pathlib import Path
from gzip import compress

AD = '{http://inspire.ec.europa.eu/schemas/ad/4.0}'
GN = '{http://inspire.ec.europa.eu/schemas/gn/4.0}'
GML = '{http://www.opengis.net/gml/3.2}'
HREF = '{http://www.w3.org/1999/xlink}href'
WFS = '{http://www.opengis.net/wfs/2.0}'
EXPECTED = {'59063','59065','59067','59069','59071','59073','59075','59077'}

def features(path, name):
    iterator = ET.iterparse(path, events=('start','end'))
    event, root = next(iterator)
    if root.tag != WFS+'FeatureCollection':
        raise ValueError(f'No valid feature collection in {path}')
    expected = int(root.attrib['numberReturned'])
    count = 0
    for event,elem in iterator:
        if event != 'end' or elem.tag != WFS+'member':
            continue
        feature = elem.find(AD+name)
        if feature is not None:
            yield feature
            count += 1
        elem.clear()
    if count != expected:
        raise ValueError(f'{path} incomplete, found {count} of {expected}')
    print(f'{name} {count} records at {root.attrib["timeStamp"]}')

streets = {}
for row in features('hamm-streets.xml','ThoroughfareName'):
    sid = row.attrib[GML+'id']
    assert sid.startswith('ThoroughfareName_05915000')
    streets[sid] = row.findtext('.//'+GN+'text').strip()

database = {}
problems = collections.Counter()
postcodes = collections.Counter()
suffixes = collections.Counter()
coords = []
dates = collections.Counter()
ambiguous = set()
for row in features('hamm-addresses.xml','Address'):
    refs = [elem.attrib[HREF].rsplit('/',1)[1] for elem in row.findall(AD+'component') if HREF in elem.attrib]
    sid = next(ref for ref in refs if ref.startswith('ThoroughfareName_05915000'))
    street = streets.get(sid)
    zip_code = next((ref.rsplit('_',1)[1] for ref in refs if ref.startswith('PostalDescriptor_')),None)
    postcodes[zip_code]+=1
    if not street or zip_code not in EXPECTED:
        problems[('invalid reference',sid,zip_code)]+=1
        continue
    designators = [elem.findtext(AD+'designator','').strip() for elem in row.findall('.//'+AD+'LocatorDesignator')]
    num = next((d for d in designators if d.isdecimal()),None)
    suffix = ''.join(d for d in designators if d and d != num).lower()
    suffixes[suffix]+=1
    if num is None:
        problems[('invalid number',*designators)]+=1
        continue
    number = num+suffix
    if not re.fullmatch(r'[1-9][0-9]*[a-z]?',number):
        raise ValueError('New house numbering format. Check address normalization.')
    dates[row.findtext(AD+'beginLifespanVersion')]+=1
    loc = row.find('.//'+GML+'Point')
    assert loc.attrib['srsName'].endswith('/4326')
    lat,lng = [round(float(x),6) for x in loc.findtext(GML+'pos').split()]
    coords.append((lat,lng))
    if not (51.55<=lat<=51.77 and 7.65<=lng<=8.04):
        problems['outside bounds']+=1
    houses = database.setdefault(zip_code,{}).setdefault(street,{})
    key = (zip_code,street,number)
    if number in houses and houses[number] != [lat,lng]:
        ambiguous.add(key)
        del houses[number]
    elif key not in ambiguous:
        houses[number]=[lat,lng]

print('Problems',problems.most_common(24))
print('Postcodes',postcodes)
print('Numeric suffixes',suffixes.most_common(52))
print('Source dates',dates.most_common(4))
print('Bounds',[(min(x),max(x)) for x in zip(*coords)])
print('Ambiguous',len(ambiguous))
print('Streets',len({k for zip_data in database.values() for k in zip_data}))
print('Addresses',sum(len(h) for z in database.values() for h in z.values()))
if ambiguous or set(database) != EXPECTED or len(coords)<40000 or any(
        p != ('invalid reference', 'ThoroughfareName_0591500012765','59199') for p in problems):
    raise ValueError('Unexpected coverage or ambiguity. Review source before deployment.')
if not database.get('59065',{}).get('Theodor-Heuss-Platz',{}).get('16'):
    raise ValueError('Hamm town hall could not be located.')
raw = json.dumps(database,separators=(',',':'),ensure_ascii=False,sort_keys=True).encode()
print('JSON bytes',len(raw),'gzip bytes',len(compress(raw)))
Path('addresses.json').write_bytes(raw)
