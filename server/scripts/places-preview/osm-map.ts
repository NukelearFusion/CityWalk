import { execFileSync } from 'node:child_process';
// A single small centre snapshot, never a whole-city API crawl.
export const mapUrl = 'https://api.openstreetmap.org/api/0.6/map?bbox=16.928,52.405,16.938,52.411';
export function parseCentreMap(xml: string): unknown {
  if (Buffer.byteLength(xml) > 10_000_000) throw new Error('Input exceeds 10MB');
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('XML declarations are not allowed');
  const code = `import sys,json,xml.etree.ElementTree as ET
root=ET.fromstring(sys.stdin.read())
if root.tag != 'osm': raise ValueError('Expected OSM map XML')
items=[]
for n in root.findall('node'):
 t={x.attrib['k']:x.attrib['v'] for x in n.findall('tag')}
 if t.get('amenity') not in ('cafe','restaurant') or not t.get('name','').strip(): continue
 lat,lon=float(n.attrib['lat']),float(n.attrib['lon'])
 if not (52.405<=lat<=52.411 and 16.928<=lon<=16.938): continue
 if t.get('addr:city','Poznań') != 'Poznań': continue
 items.append(dict(type='node',id=int(n.attrib['id']),lat=lat,lon=lon,tags=t))
print(json.dumps(dict(elements=items)))`;
  return JSON.parse(
    execFileSync('python3', ['-c', code], {
      input: xml,
      encoding: 'utf8',
      maxBuffer: 10_000_000,
      timeout: 15000,
    }),
  ) as unknown;
}
