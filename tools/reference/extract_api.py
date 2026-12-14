"""Extract the public C# API (types, members, /// summaries) from a folder of .cs files."""
import json, re, sys, pathlib, html

root = pathlib.Path(sys.argv[1])
out = pathlib.Path(sys.argv[2])

type_re = re.compile(r'^\s*public\s+(?:[\w<>]+\s+)*?(class|struct|enum|interface)\s+(\w+(?:<[^>]+>)?)\s*(?::\s*([^{]+))?')
member_re = re.compile(r'^\s*public\s+(?!(?:[\w]+\s+)*(?:class|struct|enum|interface)\s)(.+)$')
tag_re = re.compile(r'<[^>]+>')

def clean_doc(lines):
    text = ' '.join(l.strip() for l in lines)
    text = re.sub(r'<see\s+cref="(?:\w:)?([^"]+)"\s*/>', r'\1', text)
    text = re.sub(r'<paramref\s+name="([^"]+)"\s*/>', r'\1', text)
    text = re.sub(r'<param name="[^"]*">.*?</param>', '', text)
    text = re.sub(r'<returns>.*?</returns>', '', text)
    text = tag_re.sub('', text)
    return html.unescape(re.sub(r'\s+', ' ', text)).strip()

types = []
for f in sorted(root.rglob('*.cs')):
    if '\\obj\\' in str(f) or '/obj/' in str(f):
        continue
    stack = []  # (type dict, depth at which its body opens)
    depth = 0
    doc = []
    pending = None  # multi-line signature being collected
    ns = ''
    for raw in f.read_text(encoding='utf-8', errors='replace').splitlines():
        line = raw.strip()
        mns = re.match(r'namespace\s+([\w.]+)', line)
        if mns: ns = mns.group(1)
        if pending is not None:
            pending['sig'] += ' ' + line
            if pending['sig'].count('(') <= pending['sig'].count(')'):
                s = pending['sig']
                s = s[:s.rindex(')') + 1] if ')' in s else s
                pending['sig'] = re.sub(r'\s+', ' ', s)
                pending = None
            depth += raw.count('{') - raw.count('}')
            continue
        if line.startswith('///'):
            doc.append(line[3:])
            continue
        if line.startswith('[') and line.endswith(']'):
            pass  # attribute line: keep doc buffer
        else:
            mt = type_re.match(raw)
            mm = member_re.match(raw) if not mt else None
            # only record members directly inside a public type
            inside = stack and depth == stack[-1][1]
            if mt:
                t = {'kind': mt.group(1), 'name': mt.group(2), 'base': (mt.group(3) or '').strip(),
                     'file': f.name, 'ns': ns, 'doc': clean_doc(doc), 'members': [], 'enum': []}
                # one-line enum
                if t['kind'] == 'enum' and '{' in line and '}' in line:
                    t['enum'] = [v.strip().split('=')[0].strip() for v in line[line.index('{')+1:line.rindex('}')].split(',') if v.strip()]
                types.append(t)
                stack.append((t, depth + 1))
                if '{' in line and '}' not in line:
                    stack[-1] = (t, depth + 1, True)
            elif mm and inside:
                sig = mm.group(1)
                if ' =>' in sig:
                    sig = sig[:sig.index(' =>')]
                if sig.count('(') > sig.count(')'):
                    entry = {'sig': 'public ' + sig.strip(), 'doc': clean_doc(doc)}
                    stack[-1][0]['members'].append(entry)
                    pending = entry
                    doc = []
                    depth += raw.count('{') - raw.count('}')
                    continue
                for stop in (' =>', '{', ';'):
                    if stop in sig:
                        sig = sig[:sig.index(stop)]
                sig = sig.strip().rstrip('=').strip()
                sig = re.sub(r'\bunsafe\s+', '', sig)
                if sig:
                    stack[-1][0]['members'].append({'sig': 'public ' + sig, 'doc': clean_doc(doc)})
            elif stack and depth == stack[-1][1] and stack[-1][0]['kind'] == 'enum' and not stack[-1][0]['enum'] is None:
                vals = [v.strip().split('=')[0].strip() for v in line.split(',') if re.match(r'^\w', v.strip())]
                if vals and not line.startswith('//'):
                    stack[-1][0].setdefault('_enumvals', []).extend(vals)
            doc = []
        depth += raw.count('{') - raw.count('}')
        if stack and depth >= stack[-1][1]:
            stack[-1] = (stack[-1][0], stack[-1][1], True) if len(stack[-1]) == 2 else stack[-1]
        while stack and len(stack[-1]) == 3 and depth < stack[-1][1]:
            stack.pop()
        # one-line types like `public sealed class X : Attribute { }` never stay open
        if stack and len(stack[-1]) == 2 and line.endswith('}') and '{' in line:
            stack.pop()

for t in types:
    if t['kind'] == 'enum' and not t['enum']:
        t['enum'] = t.pop('_enumvals', [])
    t.pop('_enumvals', None)

out.write_text(json.dumps(types, indent=1), encoding='utf-8')
for t in types:
    print(f"{t['kind']} {t['name']} ({t['file']}) : {t['base']} -- members={len(t['members'])} enum={len(t['enum'])}")
