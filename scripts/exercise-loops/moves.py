"""Exercises IronPath has and TalktoFit 3D Exercises does not.

Written in that project's own notation, for its own builder, and drawn by
render.mjs, which copies this file into a checkout as motions/sets/t_ironpath.py.
The name matters: sets load in alphabetical order, and this one borrows finished
machines from s_machines.py.

A pose is a few angles and places; motions/flow.py explains the letters. L is
the right hand and foot of the body.
"""
from lib import *
import numpy as np
from sets.h_press import SPLIT, REST
from sets.i_raise import SW, one_arm, R1
from sets.e_glutes import calf, SIDE, sidemat
from sets.j_arms import BI, c, curl
from sets.l_pulls import OV, pd
from sets.m_core import FEET, HEAD, LEGF, SIDEARM, captain, floor, matf
from sets.s_machines import UP, Piece, pads, seat_on

one = lambda y, z, x=-.24: (lambda g: (lambda p: g.cable(p, g.d_handle('L', p)))(g.tower(z, y, x=x, back=1)))

# The lat pulldown station, held near the middle of its bar with the palms away.
pd('IronPath Close Grip Pulldown', 'la bi.8 ub.7 fa.4', th=OV); ALL[-1]['set'] = 't_ironpath'
station = Piece('lat-pulldown', turn=180)
near = [dict(q, mid=V(-s * .13, 1.822, .472), axes=np.stack([X, Y, Z])) for s, q in zip((-1, 1), station.spots('^lat bar', 'grips'))]
seat_on('IronPath Close Grip Pulldown', station, [dict(sw=.14, lean=-4, sh=(0, .012, 0), el=(.6, -1, .3)), dict(sw=.84, lean=-17, sh=(0, -.022, -.008), el=(.6, -1, -.2))],
        dict(hip=(0, .62, -.52), fw=.13, fo=12, fz=-.10, kn=(.25, .4, 1), nod=-4),
        pads(station, (('pelvis', 'thigh'), station.spot('^seat pad', 'uphol'), UP, None)) + [('hips', lambda sw, p: V(0, 0, -.52), (0, 0, 1))],
        near, lambda k, sw: {'pull': sw}, (1, 0, 0), own=.10, camera=(1, .20, .8))
ex('IronPath High Pulley Kick Back', 'tr rd.3', [dict(ebL=104), dict(ebL=6)], 3.0, REP, {**SPLIT, 'lean': 40, 'drop': .05, 'uL': (.08, -1, -.06), 'elL': (0, 0, -1), 'twL': 90, 'uR': (.30, -1, .10), 'elR': (.5, 0, -1), 'ebR': 24, 'twR': 90}, af='c', root='high', rig='grip', gear=one(1.98, .95, -.2), camera=(-1, .22, .5))
curl('IronPath Low Pulley One Arm Curl', keys=[R1(k) for k in c(tw=(2, 2))], base=one_arm, prop=None, gear=one(.18, .70), camera=(-1, .24, .6))
# The two-dumbbell one with the left arm at rest across the pad.
both = next(e for e in ALL if e['name'] == 'Dumbbell Preacher Curl')
ALL.append({**both, 'id': 'ironpath-preacher-curl', 'name': 'IronPath Preacher Curl', 'held': 'L', 'camera': (-1, .26, .7), 'set': 't_ironpath',
            'spec': {**both['spec'], 'keys': [dict(ebL=14), dict(ebL=122)], 'base': {**both['spec']['base'], 'uR': (.42, -.74, .62), 'elR': (1, -.5, -.1), 'ebR': 88, 'twR': 150}}})
side_ = lambda hold, k: {n + k: v for n, v in hold.items()}
calf('IronPath Standing Calf Raise', base={**side_(HANG, 'L'), **side_(LOOSE, 'R')}, prop='dumbbell', held='L', camera=(-.8, .2, .8))
ex('IronPath Standing Wrist Curl', 'fa', [dict(wr=-42), dict(wr=44)], 2.6, REP, {**SW, 'u': (.04, -1, .04), 'el': (.05, 0, -1), 'eb': 88, 'tw': 2}, prop='dumbbell', held='LR', rig='grip', camera=(1, .26, .8))

ONMAT = dict(root='pin', at='back', axes=(0, 1, 1))
floor('IronPath Straight Leg Thrust', 'co hf.4', [dict(hf=178), dict(hf=182, lean=-130, bend=38)], 2.6, REP, {'kb': 4, 'ha': 1, 'ap': 6, **SIDEARM, 'pin': (0, .042, -.95)}, **ONMAT, **LEGF)
floor('IronPath Legs Up Vertical Crunch', 'co ob.3', [dict(bend=0), dict(bend=40, lean=-86, nod=12)], 2.8, REP, {'hf': 178, 'kb': 8, 'ha': 1, 'ap': 8, 'hip': (0, 0, -.60), **HEAD}, gear=matf(-1.5, 0), **LEGF)
floor('IronPath Cross Leg Crunch', 'ob co.9', [dict(bend=0), dict(bend=38, lean=-86, twist=-26, nod=12)], 2.8, REP, {**FEET, **HEAD, 'ftR': (-.17, .40, .23), 'knR': (1, .2, .1)}, legL='plant', legR='follow')
floor('IronPath Side Oblique Crunch', 'ob co.8', [dict(bend=0), dict(bend=36, nod=12)], 2.8, REP, {'pturn': 74, 'twist': -62, 'hf': 58, 'kb': 84, 'haL': -21, 'haR': 5, 'hrL': -14, 'ap': 20, 'hip': (0, 0, -.60), **HEAD}, legL='fk', legR='fk', lf='p')
ex('IronPath Side Oblique Knee Raise', 'ob co.9 hf.7', [dict(hf=-1, kb=8), dict(hf=104, kb=106, bend=8, lean=-3, pturn=48, twist=-46, side=12)], 3.0, REP, {'hip': (0, 1.12, 0), 'u': (.30, -1, .04), 'el': (.10, 0, -1), 'eb': 90, 'tw': 90, 'ha': 2, 'ap': 24, 'sh': (0, .035, 0)}, root='fix', leg='fk', rig='grip', gear=captain, camera=(.5, .16, 1))
ex('IronPath Side Oblique Leg Raise', 'ob ab.8 co.5', [dict(haL=-3, haR=-4), dict(haL=-22, haR=15, side=6)], 3.0, REP, {**SIDELIE, 'floor': .019, 'hf': 2, 'kb': 4, 'ap': 20}, **{**SIDE, 'gear': sidemat}, leg='fk')
