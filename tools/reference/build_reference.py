"""Build script-reference.html from api.json (output of extract_api.py)."""
import json, sys, re, html, pathlib

api = json.loads(pathlib.Path(sys.argv[1]).read_text(encoding='utf-8'))
out = pathlib.Path(sys.argv[2])
esc = html.escape

HIDDEN = {'ScriptHost'}

# Descriptions for types the source leaves undocumented.
EXTRA_DOC = {
    'Space': 'Coordinate space for Transform operations: World or Self (local).',
    'PrimitiveType': 'Built-in shapes for GameObject.CreatePrimitive.',
    'Player': 'Gorilla-style VR locomotion: move by pushing your hands against surfaces. Put it on the rig root (Create > XR > Gorilla Rig sets this up). Port of the MIT-licensed GorillaLocomotion by Another Axiom.',
    'NetTarget': 'Who receives a networked event sent with Network.RaiseEvent.',
    'Network': 'Multiplayer: connect to a Veltrix Server or Photon Cloud, join rooms, spawn networked objects and send events.',
    'ForceMode': 'How Rigidbody.AddForce and AddTorque apply a force.',
    'BoxCollider': 'A box-shaped collider.',
    'SphereCollider': 'A sphere-shaped collider.',
    'CapsuleCollider': 'A capsule-shaped collider.',
    'RaycastHit': 'Information about what a raycast or sphere cast hit.',
    'ContactPoint': 'A single point of contact in a Collision.',
    'Physics': 'Global physics settings and scene queries: raycasts, sphere casts and overlap tests.',
    'AudioGroup': 'Mixer group an AudioSource plays through.',
    'XRNode': 'A tracked XR device: head, left hand or right hand.',
    'UIEvent<T>': 'A UI event that passes a value to its listeners (e.g. a Slider value).',
    'Toggle': 'An on/off UI checkbox.',
    'Slider': 'A UI slider with a numeric value.',
    'NativeComponent': 'Base class for built-in components implemented by the engine (physics, audio, XR, UI).',
}

CATEGORIES = [
    ('Scripting Basics', ['EngineBehaviour', 'Component', 'GameObject', 'Transform', 'Debug', 'Time', 'Input', 'KeyCode',
                          'Application', 'SceneManager', 'Coroutine', 'WaitForSeconds', 'WaitUntil',
                          'SerializeField', 'HideInInspector', 'Space', 'PrimitiveType']),
    ('Math', ['Mathf', 'Vector2', 'Vector3', 'Quaternion', 'Color']),
    ('Rendering', ['MeshRenderer', 'Light', 'Camera']),
    ('Physics', ['Physics', 'Rigidbody', 'Collider', 'BoxCollider', 'SphereCollider', 'CapsuleCollider', 'MeshCollider',
                 'CharacterController', 'Collision', 'ContactPoint', 'RaycastHit', 'LayerMask', 'ForceMode',
                 'QueryTriggerInteraction', 'NativeComponent']),
    ('Audio & Animation', ['AudioSource', 'AudioListener', 'AudioGroup', 'Animator']),
    ('XR / VR', ['XR', 'XRNode', 'XRButton', 'XRPose', 'XROrigin', 'TrackedPoseDriver', 'XRController', 'XRRayInteractor']),
    ('VR Locomotion', ['Player', 'Surface', 'GorillaTurning']),
    ('UI', ['Button', 'Toggle', 'Slider', 'UIEvent', 'UIEvent<T>', 'PointerEventData']),
    ('Networking', ['Network', 'NetPlayer', 'NetTarget', 'NetworkView', 'VoiceChat', 'VRNetworkManager']),
]

# Merge partial classes (Network is split over two files).
types = {}
for t in api:
    if t['name'] in HIDDEN:
        continue
    if t['name'] in types:
        types[t['name']]['members'] += t['members']
        types[t['name']]['doc'] = types[t['name']]['doc'] or t['doc']
    else:
        types[t['name']] = dict(t)
for name, t in types.items():
    if not t['doc'] and name in EXTRA_DOC:
        t['doc'] = EXTRA_DOC[name]

listed = {n for _, names in CATEGORIES for n in names}
leftover = [n for n in types if n not in listed]
if leftover:
    CATEGORIES.append(('Other', leftover))

def slug(name):
    return re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-')

KW = r'\b(public|static|const|readonly|override|virtual|abstract|event|out|ref|params|new|operator|implicit|explicit|where|class|struct|default|null|true|false|void|bool|int|uint|long|ulong|float|double|string|object|byte)\b'

def highlight(sig):
    s = esc(sig)
    s = re.sub(KW, r'<span class="kw">\1</span>', s)
    s = re.sub(r'\b([A-Z]\w*)\b', lambda m: f'<span class="ty">{m.group(1)}</span>', s)
    # undo type colouring inside keyword spans is unnecessary (keywords are lowercase)
    s = re.sub(r'(&quot;[^&]*?&quot;)', r'<span class="st">\1</span>', s)
    return s

def member_name(sig, tname):
    body = sig[len('public '):]
    head = body.split('(')[0].split('=')[0].strip()
    if 'operator' in head:
        return 'operator ' + head.split('operator')[1].strip()
    return head.split()[-1] if head.split() else head

def classify(sig, tname):
    body = sig[len('public '):]
    head = body.split('(')[0]
    short = tname.split('<')[0]
    if ' event ' in f' {head} ':
        return 'Events'
    if re.search(r'\bconst\b', head):
        return 'Constants'
    if 'operator' in head:
        return 'Operators'
    if '(' in body:
        if re.fullmatch(rf'\s*(static\s+)?{re.escape(short)}\s*', head):
            return 'Constructors'
        return 'Methods'
    return 'Properties & Fields'

GROUP_ORDER = ['Constructors', 'Properties & Fields', 'Constants', 'Methods', 'Events', 'Operators']

def render_type(name, t):
    sid = slug(name)
    base = t['base']
    if base.startswith('IEquatable') or base == 'Attribute':
        base_html = ''
    elif base:
        b = base.split(',')[0].strip()
        base_html = f' <span class="inherits">inherits <a href="#{slug(b)}">{esc(b)}</a></span>' if b in types else f' <span class="inherits">inherits {esc(b)}</span>'
    else:
        base_html = ''
    kind = 'attribute' if t['base'] == 'Attribute' else t['kind']
    parts = [f'<section class="type" id="{sid}" data-name="{esc(name.lower())}">',
             f'<div class="type-head"><h2>{esc(name)}</h2><span class="kind kind-{kind}">{kind}</span>{base_html}</div>',
             f'<div class="ns">namespace {esc(t["ns"])}</div>']
    if t['doc']:
        parts.append(f'<p class="type-doc">{esc(t["doc"])}</p>')
    if t['enum']:
        chips = ''.join(f'<code class="chip">{esc(v)}</code>' for v in t['enum'])
        parts.append(f'<h3>Values</h3><div class="chips">{chips}</div>')
    groups = {}
    for m in t['members']:
        if re.search(r'\boverride\s+(string\s+ToString|bool\s+Equals|int\s+GetHashCode)\b', m['sig']):
            continue
        if re.search(r'\bbool\s+Equals\(', m['sig']):
            continue
        groups.setdefault(classify(m['sig'], name), []).append(m)
    for g in GROUP_ORDER:
        if g not in groups:
            continue
        rows = []
        for m in groups[g]:
            sig = m['sig'][len('public '):]
            nm = member_name(m['sig'], name)
            static = re.match(r'(static|const)\b', sig) is not None
            badge = '<span class="static">static</span>' if static and g not in ('Constants', 'Operators') else ''
            doc = f'<div class="mdoc">{esc(m["doc"])}</div>' if m['doc'] else ''
            rows.append(f'<div class="member" data-name="{esc((name + "." + nm).lower())}"><code class="sig">{highlight(sig)}</code>{badge}{doc}</div>')
        parts.append(f'<h3>{g}</h3><div class="members">{"".join(rows)}</div>')
    if not t['members'] and not t['enum']:
        if t['base'] == 'Attribute':
            parts.append(f'<p class="empty">Attribute — use as <code>[{esc(name)}]</code> on a field.</p>')
        else:
            parts.append('<p class="empty">No members of its own; see the class it inherits from.</p>')
    parts.append('</section>')
    return '\n'.join(parts)

nav = []
body = []
for cat, names in CATEGORIES:
    names = [n for n in names if n in types]
    if not names:
        continue
    nav.append(f'<div class="nav-group"><div class="nav-cat">{esc(cat)}</div>' +
               ''.join(f'<a href="#{slug(n)}" data-name="{esc(n.lower())}">{esc(n)}</a>' for n in names) + '</div>')
    body.append(f'<div class="cat-title" id="cat-{slug(cat)}">{esc(cat)}</div>')
    body += [render_type(n, types[n]) for n in names]

member_count = sum(len(t['members']) for t in types.values())
template = pathlib.Path(sys.argv[3]).read_text(encoding='utf-8')
page = (template.replace('{{NAV}}', '\n'.join(nav))
                .replace('{{BODY}}', '\n'.join(body))
                .replace('{{TYPE_COUNT}}', str(len(types)))
                .replace('{{MEMBER_COUNT}}', str(member_count)))
out.write_text(page, encoding='utf-8')
print(f'wrote {out} — {len(types)} types, {member_count} members')
