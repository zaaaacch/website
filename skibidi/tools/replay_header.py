"""Reads the header of a Rocket League .replay file (no upload, no network).
The header holds the match summary: date, mode, final score, and each player's
name, team, goals, assists, saves, shots and score."""
import struct, sys, os, glob, json


class R:
    def __init__(self, b, o=0): self.b, self.o = b, o
    def i32(self): v = struct.unpack_from('<i', self.b, self.o)[0]; self.o += 4; return v
    def u32(self): v = struct.unpack_from('<I', self.b, self.o)[0]; self.o += 4; return v
    def i64(self): v = struct.unpack_from('<q', self.b, self.o)[0]; self.o += 8; return v
    def f32(self): v = struct.unpack_from('<f', self.b, self.o)[0]; self.o += 4; return v
    def u8(self): v = self.b[self.o]; self.o += 1; return v
    def s(self):
        n = self.i32()
        if n == 0: return ''
        if n < 0:  # UTF-16
            n = -n * 2; v = self.b[self.o:self.o + n].decode('utf-16-le', 'replace'); self.o += n
        else:
            v = self.b[self.o:self.o + n].decode('latin-1'); self.o += n
        return v.rstrip('\x00')


def props(r):
    out = {}
    while True:
        name = r.s()
        if name == 'None': return out
        typ = r.s(); size = r.u32(); r.u32(); start = r.o  # size, then array index
        if typ == 'BoolProperty': v = bool(r.u8())
        elif typ == 'ArrayProperty': v = [props(r) for _ in range(r.i32())]
        elif typ == 'StructProperty': r.s(); v = props(r)
        else:
            if typ == 'IntProperty': v = r.i32()
            elif typ in ('StrProperty', 'NameProperty'): v = r.s()
            elif typ == 'FloatProperty': v = r.f32()
            elif typ == 'QWordProperty': v = r.i64()
            elif typ == 'ByteProperty':
                k = r.s(); start = r.o  # enum name, then `size` bytes of value
                v = r.u8() if size == 1 else r.s()
            else: v = None
            r.o = start + size
        out[name] = v


def read(path):
    b = open(path, 'rb').read()
    r = R(b)
    r.i32(); r.u32()
    major = r.u32(); minor = r.u32()
    if major >= 868 and minor >= 18: r.u32()
    r.s()  # TAGame.Replay_Soccar_TA
    p = props(r)
    players = [{
        'name': x.get('Name'), 'team': x.get('Team'), 'goals': x.get('Goals', 0), 'assists': x.get('Assists', 0),
        'saves': x.get('Saves', 0), 'shots': x.get('Shots', 0), 'score': x.get('Score', 0),
        'platform': x.get('Platform'), 'bot': x.get('bBot', False)} for x in p.get('PlayerStats', [])]
    return {'file': os.path.basename(path), 'date': p.get('Date'), 'type': p.get('MatchType'), 'size': p.get('TeamSize'),
            'map': p.get('MapName'), 'score': [p.get('Team0Score', 0), p.get('Team1Score', 0)], 'recorder': p.get('PlayerName'),
            'name': p.get('ReplayName'), 'players': players}


if __name__ == '__main__':
    folder = sys.argv[1]
    out = []
    for f in sorted(glob.glob(os.path.join(folder, '*.replay'))):
        try: out.append(read(f))
        except Exception as e: out.append({'file': os.path.basename(f), 'error': str(e)})
    print(json.dumps(out, indent=1))
