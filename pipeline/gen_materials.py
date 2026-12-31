"""Single source of truth for every surface in the game. Writes pipeline/materials.json, which is
read by the Blender kit (for path-traced lighting) and by the runtime (for the uber shader).

tex    : texture layer name (see TEX)            tint  : linear RGB multiplied with the texture
rough  : [scale,bias] applied to texture rough   metal : 0..1      nrm : normal-map strength
tile   : metres covered by one texture repeat (UVs are authored in METRES); 0 => UVs are 0..1 atlas coords
emit   : [r,g,b,strength,group]  linear radiance; group: own|flick|accent|special
glass  : 1 => dark glossy dielectric with fake light transmission (bottles)
"""
import json, os
TEX_L = ['terrazzo','terrazzo_dark','carpet_gate','carpet_lounge','acoustic','wood','stone','decals','hero']           # 1024px
TEX_S = ['white','steel','paint','plaster','leather','plastic','rubber','ceramic','fabric','perforated','concrete',
         'velvet','asphalt','paper']                                                                                   # 512px
TILE = dict(terrazzo=2.0,terrazzo_dark=2.0,carpet_gate=2.0,carpet_lounge=2.0,acoustic=1.2,wood=1.6,stone=2.0,decals=0,hero=0,
            white=1.0,steel=.8,paint=.5,plaster=2.0,leather=.5,plastic=.3,rubber=.5,ceramic=.6,fabric=.3,perforated=.2,
            concrete=2.0,velvet=.4,asphalt=3.0,paper=.5)
M = {}
def m(name, tex, tint=(1,1,1), rough=(1,0), metal=0, nrm=1.0, tile=None, emit=None, glass=0, floor=0):
    M[name] = dict(id=len(M), tex=tex, tint=list(tint), rough=list(rough), metal=metal, nrm=nrm,
                   tile=TILE[tex] if tile is None else tile, emit=list(emit) if emit else None, glass=glass, floor=floor)
# --- architecture
m('terrazzo','terrazzo',floor=1); m('terrazzo_dark','terrazzo_dark',floor=1)
m('carpet_gate','carpet_gate'); m('carpet_lounge','carpet_lounge')
m('acoustic','acoustic'); m('void_black','white',(.012,.012,.013),(0,.95),nrm=0)
m('plaster_white','plaster',(.86,.86,.83)); m('plaster_warm','plaster',(.80,.74,.64)); m('plaster_grey','plaster',(.42,.43,.43)); m('plaster_dark','plaster',(.10,.105,.11))
m('paint_white','paint',(.80,.81,.79)); m('paint_grey','paint',(.36,.37,.38)); m('paint_dark','paint',(.055,.058,.063)); m('paint_yellow','paint',(.86,.55,.03)); m('paint_red','paint',(.50,.03,.02)); m('paint_blue','paint',(.03,.08,.22)); m('paint_green','paint',(.03,.18,.09)); m('paint_cream','paint',(.78,.70,.55))
m('laminate_white','white',(.82,.82,.80),(0,.32)); m('laminate_grey','white',(.30,.31,.32),(0,.35)); m('laminate_dark','white',(.045,.047,.05),(0,.3))
m('steel','steel',(.62,.62,.61),metal=1); m('steel_dark','steel',(.20,.20,.21),metal=1); m('alu','steel',(.78,.79,.80),(.8,.05),metal=1,nrm=.5); m('alu_dark','steel',(.10,.095,.09),(.7,.12),metal=1,nrm=.4)
m('chrome','white',(.86,.87,.88),(0,.07),metal=1,nrm=0); m('brass','steel',(.78,.56,.25),(.8,.02),metal=1,nrm=.6)
m('perforated','perforated',(.5,.5,.5),metal=.6); m('concrete','concrete'); m('rubber_black','rubber',(.05,.05,.05)); m('rubber_grey','rubber',(.22,.22,.22))
m('ceramic_white','ceramic',(.9,.9,.88)); m('ceramic_dark','ceramic',(.08,.09,.10))
m('wood_walnut','wood',(.55,.38,.26)); m('wood_oak','wood',(1.0,.84,.62)); m('stone_dark','stone',(.35,.36,.38),(.6,0)); m('stone_white','stone',(1.5,1.48,1.42),(.6,0))
m('asphalt','asphalt'); 
# --- soft goods and plastics
m('leather_black','leather',(.055,.053,.052)); m('leather_brown','leather',(.22,.105,.05)); m('leather_tan','leather',(.46,.27,.13)); m('leather_red','leather',(.26,.025,.02))
m('plastic_black','plastic',(.028,.028,.03)); m('plastic_grey','plastic',(.27,.28,.29)); m('plastic_white','plastic',(.80,.80,.78)); m('plastic_yellow','plastic',(.85,.50,.02)); m('plastic_red','plastic',(.55,.03,.02)); m('plastic_blue','plastic',(.025,.09,.30)); m('plastic_green','plastic',(.03,.22,.12)); m('plastic_orange','plastic',(.80,.20,.02)); m('plastic_teal','plastic',(.02,.22,.24)); m('plastic_silver','plastic',(.55,.56,.57),(.7,0),metal=.6)
m('fabric_navy','fabric',(.025,.035,.075)); m('fabric_grey','fabric',(.17,.17,.18)); m('fabric_red','fabric',(.28,.03,.03)); m('fabric_green','fabric',(.06,.11,.06)); m('fabric_tan','fabric',(.42,.33,.22)); m('fabric_black','fabric',(.02,.02,.022)); m('fabric_teal','fabric',(.03,.15,.16))
m('velvet_red','velvet',(.33,.012,.022)); m('velvet_blue','velvet',(.02,.03,.16)); m('paper','paper',(.85,.84,.80)); m('cardboard','paper',(.46,.32,.19)); m('leaf','plastic',(.05,.13,.035),(.9,.0)); m('soil','concrete',(.09,.06,.04))
# --- glassy
m('glass_clear','white',(.30,.32,.32),(0,.04),nrm=0,glass=1); m('glass_amber','white',(.55,.20,.03),(0,.04),nrm=0,glass=1); m('glass_green','white',(.05,.22,.07),(0,.04),nrm=0,glass=1); m('glass_blue','white',(.04,.12,.42),(0,.04),nrm=0,glass=1); m('glass_rose','white',(.55,.10,.14),(0,.04),nrm=0,glass=1); m('screen_black','white',(.008,.009,.011),(0,.08),nrm=0)
# --- atlases
m('decal','decals',(1,1,1),(1,0),nrm=.6); m('hero','hero',(1,1,1),(1,0),nrm=.6)
m('hero_emit','hero',(1,1,1),(1,0),nrm=0,emit=(1,1,1,2.2,'special')); m('decal_emit','decals',(1,1,1),(1,0),nrm=0,emit=(1,1,1,1.6,'accent'))
# --- emitters (radiance as seen by the camera; actual illumination comes from kit lights unless noted in SPEC)
m('em_tube','white',(.8,.8,.8),(0,.4),nrm=0,emit=(.90,1.0,.93,13.0,'own')); m('em_troffer','white',(.8,.8,.8),(0,.4),nrm=0,emit=(.90,1.0,.93,6.0,'own')); m('em_flick','white',(.8,.8,.8),(0,.4),nrm=0,emit=(.86,1.0,.92,13.0,'flick'))
m('em_white','white',(.8,.8,.8),(0,.4),nrm=0,emit=(1,.97,.92,4.0,'accent')); m('em_shelf','white',(.8,.8,.8),(0,.4),nrm=0,emit=(1,.93,.84,3.0,'accent')); m('em_warm','white',(.8,.8,.8),(0,.4),nrm=0,emit=(1,.56,.22,7.0,'accent'))
m('em_yellow','white',(.8,.8,.8),(0,.4),nrm=0,emit=(1,.62,.05,2.4,'accent')); m('em_exit','white',(.8,.8,.8),(0,.4),nrm=0,emit=(.06,1,.32,2.6,'accent')); m('em_red','white',(.8,.8,.8),(0,.4),nrm=0,emit=(1,.05,.02,5.0,'accent')); m('em_blue','white',(.8,.8,.8),(0,.4),nrm=0,emit=(.08,.25,1,5.0,'accent')); m('em_green','white',(.8,.8,.8),(0,.4),nrm=0,emit=(.08,1,.2,4.0,'accent')); m('em_amber','white',(.8,.8,.8),(0,.4),nrm=0,emit=(1,.42,.08,9.0,'accent')); m('em_screen','white',(.8,.8,.8),(0,.4),nrm=0,emit=(.35,.6,1,.7,'accent')); m('em_special','white',(.8,.8,.8),(0,.4),nrm=0,emit=(1,1,1,5.0,'special'))
here=os.path.dirname(os.path.abspath(__file__))
for p in (os.path.join(here,'materials.json'),os.path.join(os.path.dirname(here),'assets','materials.json')):          # the second copy ships with the game
    json.dump(dict(texL=TEX_L,texS=TEX_S,materials=M), open(p,'w'), indent=0)
print(len(M),'materials')
