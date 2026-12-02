// Camera projection is shared with the Canvas flight instruments.
const camera = `
uniform vec3 eye, forward, right, up;
uniform vec2 span;
uniform float time;
uniform sampler2D map;
const vec3 sun = vec3(-.52,.26,-.814);
const float water = 53.2;
float heightAt(vec2 p){ return texture(map,p/4096.).r*140.; }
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
  if(ray.y>.012){
    vec2 q=(eye.xz+(310.-eye.y)*ray.xz/max(.018,ray.y))/2100.;
    q+=vec2(time*.0015,0.);
    float broad=texture(map,q).g, wisps=texture(map,q*2.44+vec2(.32,.11)).b;
    float mask=smoothstep(.49,.7,broad*.78+wisps*.22)*smoothstep(.015,.11,ray.y);
    vec3 cloud=mix(vec3(.34,.29,.53),vec3(1.,.77,.58),smoothstep(.39,.72,broad+wisps*.13));
    c=mix(c,cloud,mask*.81);
  }
  color=vec4(c,1.);
}`;

export const groundVertex = `#version 300 es
precision highp float;
${camera}
layout(location=0) in vec2 offset;
out vec3 world;
void main(){
  vec2 p=floor(eye.xz/16.)*16.+offset;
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
    vec3 n=normalize(vec3(.046*a+.021*rip,1.,.048*b-.016*rip));
    vec3 r=reflect(ray,n);
    float fren=pow(1.-clamp(-ray.y,0.,1.),3.);
    vec3 base=mix(vec3(.29,.70,.66),vec3(.035,.18,.31),smoothstep(0.,28.,depth));
    float currents=texture(map,p/980.+vec2(time*.0014,-time*.0006)).g;
    base+=vec3(.025,.092,.11)*currents;
    base+=vec3(.16,.25,.19)*smoothstep(.57,.98,rip*a)*exp(-depth*.33);
    c=mix(base,skyColor(r),fren*.53);
    c+=vec3(1.,.69,.35)*pow(max(dot(r,sun),0.),58.)*.74;
    float shore=1.-smoothstep(3.,10.,depth);
    float lip=1.-smoothstep(.35,2.15,abs(depth-1.5-.75*a));
    float breakers=pow(max(0.,sin(depth*2.3+time*1.8+b*.71)),8.);
    float foam=max(lip,shore*breakers*.62)*smoothstep(-.72,.77,b+.55*rip);
    c=mix(c,vec3(.79,.93,.85),foam*.73);
  } else {
    vec3 n=normalize(vec3(heightAt(p-vec2(8.,0.))-heightAt(p+vec2(8.,0.)),16.,
      heightAt(p-vec2(0.,8.))-heightAt(p+vec2(0.,8.))));
    float vegetation=texture(map,p/3200.+vec2(.13,.29)).g;
    float detail=texture(map,p/154.).b;
    vec3 field=mix(vec3(.29,.43,.28),vec3(.61,.61,.34),detail);
    vec3 grove=mix(vec3(.14,.30,.24),vec3(.67,.32,.13),smoothstep(.40,.72,vegetation+detail*.18));
    c=mix(field,grove,smoothstep(.38,.60,vegetation+detail*.16));
    c=mix(vec3(.79,.67,.46),c,smoothstep(54.,63.,h+2.*detail));
    float rock=max(smoothstep(100.,136.,h),1.-smoothstep(.53,.82,n.y));
    c=mix(c,vec3(.43,.39,.45)+detail*.105,rock*.84);
    c=mix(c,vec3(.69,.68,.62),smoothstep(127.,139.,h)*max(.2,n.y));
    float light=max(dot(n,sun),0.);
    c*=vec3(.60,.65,.81)+light*vec3(.88,.63,.39);
    c*=.93+.12*texture(map,p/81.).b;
  }
  c=mix(c,haze(ray),1.-exp(-distanceToEye*.00048));
  color=vec4(c,1.);
}`;
