import {ALPINE_RELIEF} from './world.js';
// Camera projection is shared with the Canvas flight instruments.
const camera = `
uniform vec3 eye, forward, right, up;
uniform vec2 span;
uniform float time;
uniform sampler2D map;
const vec3 sun = vec3(-.52,.26,-.814);
const float water = 53.2;
float heightAt(vec2 p){ vec4 sampleMap=texture(map,p/4096.);return sampleMap.r*140.+sampleMap.a*${ALPINE_RELIEF.toFixed(1)}; }
`;

const atmosphere = `
vec3 haze(vec3 ray) {
  float warm = pow(max(dot(normalize(ray.xz+vec2(.00001)),normalize(sun.xz)),0.),3.);
  return mix(vec3(.42,.47,.67),vec3(.99,.67,.42),warm);
}
vec3 skyColor(vec3 ray) {
  float rise = max(ray.y,0.);
  float light = max(dot(ray,sun),0.);
  vec3 c = mix(haze(ray),vec3(.24,.27,.49),smoothstep(0.,.68,rise));
  c += vec3(.43,.17,.08)*pow(light,14.);
  return mix(c,vec3(1.,.93,.74),smoothstep(.9984,.9989,light));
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
      float mask=smoothstep(.49+level*.034,.59+level*.034,density);
      float edge=clamp((density-cloudDensity(p+sun.xz*145.))*3.+.55,0.,1.);
      float band=floor(clamp(edge*.73+level*.1+scallop*.12,0.,1.)*6.)/6.;
      vec3 lit=mix(vec3(.43,.43,.60),vec3(1.,.84,.65),band);
      c=mix(c,lit,mask*(1.-smoothstep(8000.,24000.,travel))*.88);
    }
  }
  color=vec4(c,1.);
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
    vec3 base=mix(vec3(.34,.79,.74),vec3(.037,.32,.43),smoothstep(0.,30.,depth));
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
    c+=vec3(1.,.69,.35)*pow(max(dot(r,sun),0.),58.)*.74;
    float shore=1.-smoothstep(3.,10.,depth);
    float lip=1.-smoothstep(.35,2.15,abs(depth-1.5-.75*a));
    float breakers=pow(max(0.,sin(depth*2.3+time*1.8+b*.71)),8.);
    float foam=max(lip,shore*breakers*.62)*smoothstep(-.72,.77,b+.55*rip);
    c=mix(c,vec3(.79,.93,.85),foam*.73);
    // Small broken ice pans in cold channels. World-space cells keep them
    // anchored as the camera rolls and the distance fade prevents shimmer.
    vec2 floeUV=(p+vec2(time*.48,time*.16))/32.;
    vec2 cell=floor(floeUV),local=fract(floeUV)-.5;
    vec2 seed=texture(map,(cell+.5)/384.).gb;
    local-=.33*(seed-.5);
    float edge=max(max(abs(local.x)*1.1,abs(local.y)*1.4),abs(local.x+local.y)*.87);
    float ice=(1.-smoothstep(.10,.13,edge))*smoothstep(.58,.71,seed.x)*smoothstep(3.,13.,depth)*(1.-smoothstep(220.,650.,distanceToEye));
    c=mix(c,vec3(.60,.83,.79),ice*.25);
    float crest=smoothstep(.86,.98,.55*rip+.45*b)*smoothstep(.42,.65,currents);
    c+=vec3(.20,.29,.26)*crest*exp(-distanceToEye*.002);
  } else {
    vec3 n=normalize(vec3(heightAt(p-vec2(8.,0.))-heightAt(p+vec2(8.,0.)),16.,
      heightAt(p-vec2(0.,8.))-heightAt(p+vec2(0.,8.))));
    float vegetation=texture(map,p/3200.+vec2(.13,.29)).g;
    float detail=texture(map,p/154.).b;
    vec3 field=mix(vec3(.29,.43,.28),vec3(.61,.61,.34),detail);
    vec3 grove=mix(vec3(.13,.29,.24),vec3(.58,.41,.22),smoothstep(.46,.76,vegetation+detail*.18));
    c=mix(field,grove,smoothstep(.38,.60,vegetation+detail*.16));
    c=mix(vec3(.79,.67,.46),c,smoothstep(54.,63.,h+2.*detail));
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
  c*=1.-.115*smoothstep(.51,.7,cloudDensity(p+sun.xz*(680.-world.y)/sun.y));
  c=mix(c,haze(ray),1.-exp(-distanceToEye*.00035));
  color=vec4(c,1.);
}`;
