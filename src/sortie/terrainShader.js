import {centerLine,field,fieldCenter,sectorZ} from './frontMap.js';
// Camera projection is shared with the Canvas flight instruments.
const camera = `
uniform vec3 eye, forward, right, up;
uniform vec2 span;
uniform float time, frontLine, mapSpan, highRelief;
uniform sampler2D map;
const vec3 sun = vec3(-.52,.26,-.814);
const float water = 53.2;
float heightAt(vec2 p){ vec4 sampleMap=texture(map,p/mapSpan);return sampleMap.r*140.+sampleMap.a*highRelief; }
`;

const atmosphere = `
// Dither only the last fraction of a palette step. Keeping the pattern on
// the render grid avoids the crawl of fine world-space noise during a roll.
vec3 grade(vec3 c) {
  ivec2 p=ivec2(gl_FragCoord.xy)&ivec2(1);
  float threshold=float(2*(p.x^p.y)+p.y)*.25+.125;
  const vec3 levels=vec3(39.,43.,39.);
  return floor(clamp(c,0.,1.)*levels+threshold)/levels;
}
vec3 haze(vec3 ray) {
  float warm = pow(max(dot(normalize(ray.xz+vec2(.00001)),normalize(sun.xz)),0.),3.);
  return mix(vec3(.42,.47,.67),vec3(.99,.67,.42),warm);
}
vec3 skyColor(vec3 ray) {
  float rise = max(ray.y,0.);
  float light = max(dot(ray,sun),0.);
  vec3 c = mix(haze(ray),vec3(.18,.28,.50),smoothstep(0.,.76,rise));
  c += vec3(.43,.17,.08)*pow(light,14.);
  c+=vec3(.26,.12,.034)*pow(light,112.);
  return mix(c,vec3(1.,.95,.77),smoothstep(.9984,.9989,light));
}
float cloudDensity(vec2 p){
  vec2 q=p/16000.+vec2(time*.00029,-time*.00013);
  float body=texture(map,q).g;
  float folds=texture(map,q*2.7+vec2(.34,.16)).b;
  return body*.74+folds*.26;
}
`;

export const skyVertex = `#version 300 es
out vec2 screen;
void main(){
  screen=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.;
  gl_Position=vec4(screen,0,1);
}`;

export const skyFragment = `#version 300 es
precision highp float;
${camera}
${atmosphere}
in vec2 screen;
out vec4 color;
void main(){
  vec3 ray=normalize(forward+screen.x*span.x*right+screen.y*span.y*up);
  vec3 c=skyColor(ray);
  if(abs(ray.y)>.012){
    for(int layer=0;layer<3;layer++){
      float level=ray.y>0.?2.-float(layer):float(layer);
      float travel=(680.+level*42.-eye.y)/ray.y;
      if(travel<=0. || travel>24000.)continue;
      vec2 p=eye.xz+travel*ray.xz;
      float density=cloudDensity(p);
      float scallop=texture(map,p/2550.+vec2(time*.0011,level*.17)).g;
      density+=(scallop-.5)*.14;
      float mask=smoothstep(.49+level*.034,.56+level*.034,density);
      float edge=clamp((density-cloudDensity(p+sun.xz*145.))*3.+.55,0.,1.);
      float band=floor(clamp(edge*.73+level*.1+scallop*.12,0.,1.)*6.)/6.;
      vec3 lit=mix(vec3(.35,.35,.54),vec3(1.,.83,.66),band);
      float rim=(1.-mask)*smoothstep(.35,.85,edge);
      lit+=vec3(.44,.26,.12)*rim;
      c=mix(c,lit,mask*(1.-smoothstep(4700.,11500.,travel))*.9);
    }
  }
  color=vec4(grade(c),1.);
}`;

export const groundVertex = `#version 300 es
precision highp float;
${camera}
layout(location=0) in vec2 offset;
out vec3 world;
void main(){
  vec2 p=floor(eye.xz/48.)*48.+offset;
  world=vec3(p.x,max(water,heightAt(p)),p.y);
  vec3 d=world-eye;
  float z=dot(d,forward);
  gl_Position=vec4(dot(d,right)/span.x,dot(d,up)/span.y,z*.9999-1.4,z);
}`;

export const groundFragment = `#version 300 es
precision highp float;
${camera}
${atmosphere}
in vec3 world;
out vec4 color;
void main(){
  vec2 p=world.xz;
  float h=heightAt(p);
  float distanceToEye=length(world-eye);
  vec3 ray=normalize(world-eye);
  vec3 c;
  if(h<=water){
    float depth=water-h;
    float a=sin(dot(p,vec2(.029,.048))+time*2.4);
    float b=sin(dot(p,vec2(.064,-.029))-time*1.7);
    float rip=sin(dot(p,vec2(.127,.21))+time*3.1+b);
    float swell=sin(dot(p,vec2(.011,.018))-time*.91+b*.34);
    vec3 n=normalize(vec3(.055*a+.025*rip+.041*swell,1.,.064*b-.022*rip+.035*swell));
    vec3 r=reflect(ray,n);
    float fren=pow(1.-clamp(-ray.y,0.,1.),3.);
    vec3 base=mix(vec3(.34,.79,.74),vec3(.045,.49,.55),smoothstep(0.,10.,depth));
    base=mix(base,vec3(.035,.22,.36),smoothstep(10.,32.,depth));
    float currents=texture(map,p/980.+vec2(time*.0014,-time*.0006)).g;
    base+=vec3(.025,.092,.11)*currents;
    base+=vec3(.16,.25,.19)*smoothstep(.57,.98,rip*a)*exp(-depth*.33);
    c=mix(base,skyColor(r),fren*.53);
    // Sample the opposite bank along the reflected ray. Short ripples break
    // its silhouette into moving ribbons at grazing angles.
    vec2 bank=p+r.xz*155.;
    float relief=heightAt(bank)-water-r.y*155.;
    float mirror=smoothstep(-12.,26.,relief)*smoothstep(.08,.75,fren);
    c=mix(c,mix(vec3(.17,.26,.29),vec3(.52,.60,.68),smoothstep(85.,230.,relief)),mirror*.74);
    float caustic=abs(sin(p.x*.21+b)+cos(p.y*.16+a+time*.6));
    c+=vec3(.10,.18,.14)*(1.-smoothstep(.025,.19,caustic))*exp(-depth*.19-distanceToEye*.006);
    float glint=max(dot(r,sun),0.);
    c+=vec3(1.,.69,.35)*pow(glint,58.)*.58;
    c+=vec3(.55,.44,.28)*smoothstep(.987,.999,glint)*smoothstep(-.4,.65,rip);
    float shore=1.-smoothstep(3.,10.,depth);
    float lip=1.-smoothstep(.35,2.15,abs(depth-1.5-.75*a));
    float breakers=pow(max(0.,sin(depth*2.3+time*1.8+b*.71)),8.);
    float foam=max(lip,shore*breakers*.72)*smoothstep(-.72,.77,b+.55*rip);
    foam=max(foam,1.-smoothstep(.45,1.1,depth));
    // Incoming shoal crests fragment along the bank, then leave a darker wash.
    float wave=fract(depth*.105-time*.24+currents*.48+.065*b);
    float shoal=shore*smoothstep(.25,.64,currents+.15*a);
    c=mix(c,vec3(.06,.46,.51),shoal*smoothstep(.08,.28,wave)*(1.-smoothstep(.3,.55,wave))*.42);
    foam=max(foam,shoal*(1.-smoothstep(.035,.115,wave)));
    c=mix(c,vec3(.82,.98,.89),foam*.88);
    // Wavy, broken silver caps rather than a repeating grid of squares.
    float streak=sin(p.y*.49+p.x*.094+time*2.1+1.32*a);
    float whitecap=smoothstep(.91,.992,streak)*smoothstep(.57,.93,rip*.6+b*.4);
    c+=vec3(.40,.47,.41)*whitecap*(1.-smoothstep(130.,540.,distanceToEye));
    float crest=smoothstep(.86,.98,.55*rip+.45*b)*smoothstep(.42,.65,currents);
    c+=vec3(.20,.29,.26)*crest*exp(-distanceToEye*.002);
    // World-aligned, grouped glints read against each depth band without
    // spraying screen-space noise over the water as the camera turns.
    float fleck=sin(dot(p,vec2(.27,-.095))+a*.68-time*2.9);
    float glimmer=step(.89,fleck)*step(.67,currents+.28*b);
    c+=vec3(.23,.32,.31)*glimmer*(1.-smoothstep(280.,760.,distanceToEye));
  } else {
    vec3 n=normalize(vec3(heightAt(p-vec2(8.,0.))-heightAt(p+vec2(8.,0.)),16.,
      heightAt(p-vec2(0.,8.))-heightAt(p+vec2(0.,8.))));
    float vegetation=texture(map,p/3200.+vec2(.13,.29)).g;
    float detail=texture(map,p/154.).b;
    vec3 field=mix(vec3(.29,.47,.32),vec3(.69,.65,.36),detail);
    vec3 grove=mix(vec3(.10,.31,.26),vec3(.69,.40,.20),smoothstep(.46,.76,vegetation+detail*.18));
    c=mix(field,grove,smoothstep(.38,.60,vegetation+detail*.16));
    // Group the crowns into a single mass at distance. At low altitude the
    // up-sun shoulders and violet understory resolve on the island itself.
    float crowns=texture(map,floor(p/2.)/56.).g;
    float groveCover=smoothstep(.54,.67,vegetation+detail*.16)*(1.-smoothstep(350.,980.,distanceToEye));
    float canopyLight=texture(map,(floor(p/2.)+sun.xz*1.8)/56.).g;
    c*=1.-.23*groveCover*(1.-smoothstep(.34,.52,crowns));
    c+=vec3(.18,.12,.045)*groveCover*smoothstep(.05,.19,crowns-canopyLight);
    c=mix(vec3(.93,.78,.53),c,smoothstep(57.,65.,h+3.*detail));
    float rock=max(smoothstep(100.,136.,h),1.-smoothstep(.53,.82,n.y));
    c=mix(c,vec3(.43,.39,.45)+detail*.105,rock*.84);
    c=mix(c,vec3(.44,.44,.31),smoothstep(127.,139.,h)*max(.2,n.y));
    float light=max(dot(n,sun),0.);
    c*=vec3(.60,.65,.81)+light*vec3(.88,.63,.39);
    c*=.93+.12*texture(map,p/81.).b;
    float outcrop=texture(map,floor(p/3.)/420.).b;
    c=mix(c,vec3(.51,.48,.43),smoothstep(.76,.91,outcrop)*rock*.55);
    float mountain=smoothstep(138.,175.,h);
    float seam=texture(map,vec2(p.x*.008+h*.002,p.y*.0015)).b;
    float sunward=clamp(dot(n,sun)*1.6+.22,0.,1.);
    vec3 cliff=mix(vec3(.23,.29,.42),vec3(.60,.54,.51),sunward)*(.78+.3*floor(seam*4.)/3.);
    float grass=smoothstep(.58,.86,n.y+(outcrop-.5)*.34);
    vec3 mantle=mix(vec3(.22,.31,.28),vec3(.57,.55,.32),sunward);
    c=mix(c,mix(cliff,mantle,grass),mountain);
    float fracture=abs(sin(h*.47+seam*9.+p.y*.036));
    c*=1.-.15*(1.-smoothstep(.04,.3,fracture))*mountain*(1.-grass)*exp(-distanceToEye*.0015);
  }
  if(frontLine>0. && h>water && p.x>${field.left.toFixed(1)} && p.x<${field.right.toFixed(1)} && p.y>${field.north.toFixed(1)} && p.y<${field.south.toFixed(1)}){
    const float middle=${centerLine.toFixed(1)};
    const float axis=${fieldCenter.toFixed(1)};
    float road=abs(p.x-axis-sin((p.y-middle)*.0011)*230.-sin((p.y-middle)*.0025)*82.);
    float sideRoad=abs(road-1120.);
    float shoulder=max(1.-smoothstep(14.,26.,road),.83*(1.-smoothstep(9.,19.,sideRoad)));
    float gravelLip=(1.-smoothstep(18.,34.,min(road,sideRoad)));
    float altitude=heightAt(p);
    float reach=sin(p.y*.0047+sin(p.x*.002)*1.17)*.50+cos(p.x*.0061-p.y*.0013)*.29;
    float lichen=texture(map,p/1810.+vec2(.29,.41)).b;
    float gravel=texture(map,p/302.+vec2(.21,.70)).g;
    float groundTone=floor(clamp(.53+reach*.34+(lichen-.5)*.43,0.,1.)*7.)/6.;
    vec3 meadow=mix(vec3(.31,.37,.29),vec3(.63,.54,.36),groundTone);
    float shrub=smoothstep(.59,.76,lichen+groundTone*.12)*smoothstep(.43,.67,gravel);
    meadow=mix(meadow,vec3(.27,.34,.25),shrub*.58);
    float screePatch=smoothstep(.51,.72,lichen*.77+gravel*.23);
    meadow=mix(meadow,vec3(.68,.59,.43),screePatch*.38);
    meadow+=vec3(.035,.032,.026)*floor(gravel*5.)/4.;
    c=mix(c,meadow,.86*(1.-smoothstep(112.,165.,altitude)));
    c=mix(c,vec3(.62,.52,.37),gravelLip*.35);
    vec3 packedRoad=mix(vec3(.35,.30,.25),vec3(.52,.46,.36),step(.47,gravel));
    c=mix(c,packedRoad,shoulder*.88);
    float edge=min(min(p.x-${field.left.toFixed(1)},${field.right.toFixed(1)}-p.x),min(p.y-${field.north.toFixed(1)},${field.south.toFixed(1)}-p.y));
    float boundary=(1.-smoothstep(1.,8.,abs(edge-16.)))*step(.55,fract((p.x+p.y)/130.));
    c=mix(c,vec3(.77,.72,.50),boundary*.5);
    float runway=abs(p.x-axis);
    float endZone=abs(p.y-middle);
    float paved=(1.-smoothstep(31.,41.,runway))*smoothstep(6860.,6885.,endZone)*(1.-smoothstep(7430.,7470.,endZone));
    c=mix(c,vec3(.27,.32,.37),paved*.9);
    float runwayMark=paved*(1.-smoothstep(1.,3.5,runway))*step(.42,fract(p.y/39.));
    c=mix(c,vec3(.89,.87,.71),runwayMark);
    float track=abs(p.y-${sectorZ(5).toFixed(1)}+sin((p.x-2000.)*.004)*16.);
    float rails=(1.-smoothstep(1.5,3.25,abs(track-5.)))*smoothstep(axis-1650.,axis-1500.,p.x)*(1.-smoothstep(axis+1500.,axis+1650.,p.x));
    float ties=(1.-smoothstep(7.,10.,track))*step(.48,fract(p.x/12.));
    c=mix(c,vec3(.27,.23,.22),ties*.66);
    c=mix(c,vec3(.66,.64,.53),rails*.83);
    float canalZ=${sectorZ(3).toFixed(1)}-62.+sin((p.x-axis)*.006)*27.;
    float trench=abs(p.y-canalZ);
    float bank=(1.-smoothstep(22.,31.,trench))*smoothstep(35.,60.,road);
    c=mix(c,vec3(.51,.43,.29),bank*.76);
    float waterway=(1.-smoothstep(14.,21.,trench))*smoothstep(35.,56.,road);
    float ripple=.025*floor((sin(p.x*.17+time*2.6+p.y*.06)*.5+.5)*4.);
    c=mix(c,vec3(.095,.33,.37)+ripple,waterway*.94);
    float center=(1.-smoothstep(5.,13.,abs(p.y-middle)))*step(.30,fract(p.x/82.));
    c=mix(c,vec3(.95,.92,.72),center*.78);
    vec3 normal=normalize(vec3(heightAt(p-vec2(12.,0.))-heightAt(p+vec2(12.,0.)),24.,
      heightAt(p-vec2(0.,12.))-heightAt(p+vec2(0.,12.))));
    float facing=clamp(dot(normal,sun)*1.28+.28,0.,1.);
    float shale=texture(map,vec2(p.x*.0018+h*.006,p.y*.00083)).b;
    vec3 scree=mix(vec3(.21,.26,.35),vec3(.63,.54,.43),floor(facing*6.)/6.);
    scree*=.75+.26*floor(shale*7.)/6.;
    float fold=1.-smoothstep(.06,.24,abs(sin(p.y*.033+h*.118+shale*4.)));
    scree*=1.-fold*.24;
    float alpine=smoothstep(132.,210.,h);
    float frost=smoothstep(319.,414.,h+37.*shale)*smoothstep(.40,.85,normal.y);
    vec3 ice=mix(vec3(.49,.66,.78),vec3(.91,.92,.83),facing);
    c=mix(c,mix(scree,ice,frost),alpine);
    float terrace=(1.-smoothstep(.04,.25,abs(fract(h*.091+shale*.21)-.5)))*smoothstep(.15,.42,1.-normal.y);
    c*=1.-terrace*.19*(1.-alpine);
    float front=(1.-smoothstep(12.,25.,abs(p.y-frontLine)))*step(.18,fract(p.x/54.));
    c=mix(c,mix(vec3(.97,.49,.27),vec3(.36,.96,.8),step(frontLine,p.y)),front*.88);
  }
  c*=1.-.15*smoothstep(.51,.7,cloudDensity(p+sun.xz*(680.-world.y)/sun.y));
  c=mix(c,haze(ray),1.-exp(-distanceToEye*(frontLine>0.?.00018:.00035)));
  color=vec4(grade(c),1.);
}`;
