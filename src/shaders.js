// All GLSL. One uber material shader draws every surface from procedural patterns.
const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DShadow;
`;
export const FULL_VS = `#version 300 es
out vec2 vUv; void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); vUv = p; gl_Position = vec4(p*2.-1., 1., 1.); }`;

const SKY = `
uniform vec3 uSun, uSunCol, uAmb, uZen, uHor, uGlow; uniform float uFog, uCity, uCloud, uTime, uLamp;
uniform sampler2D uNoise;
float h1(float n){ return fract(sin(n*127.1)*43758.5453); }
float h2(vec2 p){ return fract(sin(dot(mod(p,vec2(289.)),vec2(12.9898,78.233)))*43758.5453); }
vec3 skyGrad(vec3 d){
  float h = max(d.y,0.), s = max(dot(d,uSun),0.);
  vec3 c = mix(uHor,uZen,1.-exp(-h*3.6));
  return c + uGlow*(pow(s,4.)*.22 + pow(s,28.)*.45);
}
vec3 fogCol(vec3 d){ return skyGrad(normalize(vec3(d.x,max(d.y,.0)*.3+.015,d.z))); }
vec3 skyFull(vec3 d){
  vec3 c = skyGrad(d);
  float s = max(dot(d,uSun),0.);
  if (d.y > .004){
    vec2 p = d.xz/(d.y+.14)*.11 + uTime*.0007;
    float a = texture(uNoise,p).r*.62 + texture(uNoise,p*2.7+.3).g*.27 + texture(uNoise,p*7.1).b*.13;
    float b = texture(uNoise,p+uSun.xz*.035).r*.62 + texture(uNoise,(p+uSun.xz*.035)*2.7+.3).g*.27 + .065;
    float m = smoothstep(.50,.74,a)*smoothstep(.0,.16,d.y)*uCloud, lit = clamp(.55+(a-b)*4.,0.,1.);
    vec3 cc = mix(uAmb*.85+uHor*.3, uSunCol*.34+uHor*.45, lit) + uSunCol*pow(s,10.)*.35*(1.-m);
    c = mix(c, cc, m*.88);
  }
  c += uSunCol*(smoothstep(.9993,.99965,s)*16.*step(0.,d.y) + pow(s,700.)*1.6);
  // Rolling hills and a hazy skyline on the horizon.
  float az = atan(d.x,-d.z), hill = .018 + .05*texture(uNoise,vec2(az*.21,.37)).r + .012*texture(uNoise,vec2(az*1.3,.7)).g;
  c = mix(c, fogCol(d)*mix(vec3(.62,.74,.78),vec3(.72),uCity), smoothstep(.003,-.001,d.y-hill)*.8);
  for (int k=0;k<2;k++){
    float w = k==0 ? 46. : 30., i = floor(az*w+float(k)*7.3), f = fract(az*w+float(k)*7.3);
    float r = h1(i+float(k)*91.), t = (.02+.10*r*r*(.5+.9*texture(uNoise,vec2(az*.16,.1)).g))*(k==0?1.35:1.)*uCity;
    float in_ = step(d.y,t)*step(.06,f)*step(f,.94-.2*h1(i+3.));
    vec3 b = fogCol(d)*(k==0?.8:.62); in_ *= step(.05,uCity);
    vec2 g = vec2(f*7., d.y*260.); 
    b += vec3(1.,.72,.38)*step(.72,h2(floor(g)+i*13.))*step(.25,fract(g.x))*step(.35,fract(g.y))*uLamp*.55;
    c = mix(c,b,in_);
  }
  return c;
}`;
export const SKY_FS = HEAD + SKY + `
in vec2 vUv; out vec4 o; uniform vec3 uRight,uUp,uFwd; uniform vec2 uTan;
void main(){ vec2 q = vUv*2.-1.; vec3 d = normalize(uFwd+uRight*q.x*uTan.x+uUp*q.y*uTan.y); o = vec4(skyFull(d),1.); }`;

const VTX = `
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec4 aC; layout(location=3) in vec4 aE;
uniform mat4 uVP, uM; uniform vec3 uOff; uniform float uTime, uSway;
vec3 place(){ vec3 p = aP; if (int(aE.z+.5)==9){ float t = uTime*1.7+p.x*.35+p.z*.3; p += vec3(sin(t),0.,cos(t*1.13))*.05*uSway*clamp(aE.y*.4,0.,1.6); } return (uM*vec4(p,1.)).xyz+uOff; }
`;
export const DEPTH_VS = HEAD + VTX + `void main(){ gl_Position = uVP*vec4(place(),1.); }`;
export const DEPTH_FS = HEAD + `void main(){}`;
export const MODEL_VS = HEAD + VTX + `out vec3 vP,vN; out vec4 vC; out vec4 vE;
void main(){ vec3 p = place(); vP=p; vN=mat3(uM)*aN; vC=aC; vE=aE; gl_Position=uVP*vec4(p,1.); }`;
// Materials: 0 matte 1 asphalt 2 sidewalk 3 grass 4 siding 5 tower glass 6 brick 7 water 8 shingles 9 leaves
// 10 car paint 11 glow 12 dark glass 13 metal 14 plaza concrete 15 storefront 16 wood 17 awning 18 cloth 19 lot
export const MODEL_FS = HEAD + SKY + `
in vec3 vP,vN; in vec4 vC; in vec4 vE; out vec4 o;
uniform sampler2DShadow uShadow; uniform mat4 uShadowM; uniform float uTexel, uHead, uEnd; uniform vec3 uTint, uCam;
uniform vec4 uBlob; uniform vec4 uOcc[20], uOcd[20]; uniform int uOcn;
float shadow(vec3 p, float nl){
  vec4 q = uShadowM*vec4(p,1.); vec3 c = q.xyz*.5+.5; vec2 e = abs(q.xy);
  float m = max(e.x,e.y); if (m>.99||c.z>1.) return 1.;
  float z = c.z-.0009, s = 0.;
  for (int y=-1;y<=1;y++) for (int x=-1;x<=1;x++) s += texture(uShadow, vec3(c.xy+vec2(x,y)*uTexel*1.15, z));
  return mix(s/9.,1.,smoothstep(.82,.99,m));
}
float line(float x,float c,float w){ float a = fwidth(x)*.8+.0001; return smoothstep(w+a,w-a,abs(x-c)); }
void main(){
  int m = int(vE.z+.5); vec2 u = vE.xy; float W = floor(vE.w*97.+.5); float dist = length(vP); vec3 V = vP/dist, N = normalize(vN);
  if (m==9){ float lf = texture(uNoise,vE.xy*.55+vP.y*.0).b, rim = abs(dot(N,V)); if (rim < .62*smoothstep(.35,.75,lf)*(1.-smoothstep(90.,160.,dist))) discard; }
  if (dot(N,V)>0. && m!=9) N = -N;
  vec3 a = vC.rgb, glow = vec3(0.); float gloss = vC.a, spec = 0., refl = 0., wrap = 0., ao = 1.; float far = smoothstep(60.,220.,dist);
  vec4 n = texture(uNoise,u*.06), nf = texture(uNoise,u*.6);
  bool ground = m==1||m==2||m==14||m==19||m==3;
  if (m==1){
    float s = u.x, w = abs(vE.w), as = abs(s);
    float nr = 1.-smoothstep(10.,45.,dist); float ng = texture(uNoise,u*1.31).b*.5+texture(uNoise,vec2(u.x*.8-u.y*.6,u.x*.6+u.y*.8)*2.17).b*.5;
    a = vec3(.072,.076,.086)*(.84+.28*n.r)*(.86+.28*nf.g)*(1.+(ng-.5)*1.7*nr); a += vec3(.11,.11,.105)*smoothstep(.66,.8,ng)*nr*.6;
    a *= 1.+.22*(texture(uNoise,vec2(u.x*.9,u.y*.03)).g-.5);
    a *= 1.-.42*smoothstep(.012,.0,abs(n.g-.5))*(1.-far); a *= 1.-.3*smoothstep(5.6,6.7,as);
    a *= 1.-.16*(line(as,1.2,.35)+line(as,2.7,.35));
    a = mix(a,a*.6,step(.80,texture(uNoise,floor(u*vec2(.3,.14))*.37).b)*.55);
    float wear = smoothstep(.25,.6,nf.r+.18), on = smoothstep(12.6,12.9,w);
    a = mix(a,vec3(.72,.48,.06),(line(as,.17,.06))*on*wear);
    a = mix(a,vec3(.7),line(as,3.7,.065)*step(fract(u.y/8.),.42)*on*wear);
    a = mix(a,vec3(.72),line(w,10.,1.25)*step(.5,fract(s/1.25))*step(as,6.5)*wear);
    a = mix(a,vec3(.72),line(w,12.4,.16)*step(as,6.6)*wear);
    float mh = length(vec2(s-1.9,mod(u.y,60.)-31.)); a = mix(a,vec3(.05)*(1.+step(.5,fract(mh*7.))),smoothstep(.46,.43,mh));
    vec2 gq = vec2(s-5.,mod(u.y,48.)-21.); if (uCity>.7 && abs(gq.x)<.8 && abs(gq.y)<1.5) a = mix(vec3(.012),vec3(.14),max(step(.62,fract(gq.x*7.)),step(.86,fract(gq.y*2.))));
    a = mix(a,vec3(.3,.3,.29)*(.8+.3*nf.r),step(6.6,as));
    // Expansion joints tick past underfoot.
    a *= 1.-.35*line(fract(u.y/12.)*12.,6.,.03)*(1.-far); refl = .2*smoothstep(.3,.7,n.r)*(.25+uLamp*1.2); gloss = .35; spec = .25;
  } else if (m==2||m==14){
    float c = m==2?1.75:3.; vec2 g = abs(fract(u/c)-.5)*c; float j = smoothstep(.03,.0,c*.5-max(g.x,g.y));
    float gr = texture(uNoise,u*1.37).b; a *= (.82+.32*n.r)*(.85+.3*nf.g)*(1.-.55*j*(1.-far))*(.88+.22*h2(floor(u/c)))*(1.+(gr-.5)*.4*(1.-smoothstep(8.,40.,dist)));
    // Gum spots and grime against the kerb and walls.
    if (m==2){ vec2 gc = floor(u*1.6), gf = fract(u*1.6)-.5; a *= 1.-.35*step(.9,h2(gc))*smoothstep(.09,.05,length(gf))*(1.-far); a *= 1.-.22*smoothstep(9.6,10.6,abs(u.x)); }
    refl = .05*uLamp; spec=.1;
  } else if (m==19){ a = vec3(.085,.086,.09)*(.7+.5*n.r)*(.8+.4*nf.g); a = mix(a,vec3(.65),line(fract(u.y/2.9)*2.9,1.45,.06)*step(fract(u.x/15.),.34)*vE.w);
  } else if (m==3){
    float bl = texture(uNoise,u*1.9).b; a *= (.62+.7*n.r)*(.6+.8*bl); a = mix(a,a*vec3(1.35,1.15,.6),smoothstep(.5,.75,n.b)*.6);
    a *= 1.+.10*sign(sin(u.x*3.14))*(1.-far); wrap=.25;
  } else if (m==4){ float f = fract(u.y/.2); a *= .8+.2*f; a *= mix(1.-.4*smoothstep(.12,.0,f),1.,far); a *= .92+.14*n.r; ao = .55+.45*smoothstep(0.,1.6,u.y);
  } else if (m==5){
    vec2 cs = vec2(2.1,3.4), id = floor(u/cs), f = fract(u/cs); float r = h2(id+W*1.7), r2 = h2(id*1.7+W*.5);
    float fw = max(fwidth(u.x),fwidth(u.y))*.5; float bx = .05+.1*step(.5,fract(W*.37));
    float win = smoothstep(bx-fw,bx+fw,f.x)*smoothstep(bx-fw,bx+fw,1.-f.x)*smoothstep(.16-fw,.16+fw,f.y)*smoothstep(.05,.09,1.-f.y);
    vec3 R = reflect(V,normalize(N+.02*(vec3(r,r2,.5)-.5))); vec3 sk = skyGrad(normalize(vec3(R.x,abs(R.y)*.8+.05,R.z)));
    float fr = .28+.6*pow(1.-max(dot(-V,N),0.),3.);
    glow = win*(sk*fr*.75 + step(1.-.36*uLamp,r)*mix(vec3(1.25,.72,.3),vec3(.55,.8,1.05),step(.78,r2))*(.12+.6*r2*r2)*uLamp*(.65+.35*f.y));
    a = mix(a,a*.16,win); ao = .5+.5*smoothstep(0.,7.,u.y);
  } else if (m==6){
    vec2 b = u/vec2(.44,.16); b.x += .5*mod(floor(b.y),2.); vec2 f = fract(b); float mo = (1.-step(.05,f.x)*step(.1,f.y))*(1.-smoothstep(12.,45.,dist));
    a *= .72+.5*h2(floor(b))*(1.-far)+.25*far; a = mix(a,vec3(.36,.34,.31),mo*.7); a *= .8+.35*n.r;
    vec2 cs = vec2(2.8,3.3), f2 = fract(u/cs), id = floor(u/cs);
    if (vE.w>0. && u.y>4.4 && f2.x>.28 && f2.x<.72 && f2.y>.22 && f2.y<.78){ float r = h2(id+W*.9); bool fr2 = f2.x<.32||f2.x>.68||f2.y<.27||f2.y>.73||abs(f2.y-.5)<.015;
      a = fr2?vec3(.42):vec3(.03); if(!fr2) glow = skyGrad(normalize(reflect(V,N)+vec3(0.,.2,0.)))*.3+step(1.-.45*uLamp,r)*vec3(1.4,.85,.4)*uLamp*.8; }
    ao = .55+.45*smoothstep(0.,3.,u.y);
  } else if (m==7){
    vec2 w = u*.03; vec3 a1 = texture(uNoise,w+uTime*.006).rgb, a2 = texture(uNoise,w*3.1-uTime*.011).rgb; float k = 1./(1.+dist*.004);
    N = normalize(vec3((a1.r-.5)*.34*k+(a2.g-.5)*.3*k,1.,(a1.g-.5)*.34*k+(a2.b-.5)*.3*k));
    vec3 R = reflect(V,N); R.y = abs(R.y); float fr = .04+.96*pow(1.-max(dot(-V,N),0.),5.);
    vec3 c = mix(vec3(.012,.05,.075)+uAmb*.03, skyGrad(R), clamp(fr,0.,1.)); c += uSunCol*pow(max(dot(R,uSun),0.),260.)*5.;
    c = mix(c,fogCol(V),1.-exp(-pow(dist/(uFog*2.2),1.6))); o = vec4(c,1.); return;
  } else if (m==8){ vec2 b = u/vec2(.36,.26); b.x += .5*mod(floor(b.y),2.); a *= .68+.5*h2(floor(b))*(1.-far)+.25*far; a *= 1.-.35*smoothstep(.16,.0,fract(b.y))*(1.-far);
  } else if (m==9){ float l1 = texture(uNoise,u*.55).b, l2 = texture(uNoise,u*1.7).b; a *= .32+.8*smoothstep(.2,.85,l1)+.45*l2; a = mix(a,a*vec3(1.35,1.2,.5),smoothstep(.6,.9,l1)*.5); N = normalize(N+(vec3(l1,l2,texture(uNoise,u*1.1+.4).g)-.5)*.9*(1.-far)); wrap=.35; float t = max(dot(V,uSun),0.); glow = a*uSunCol*pow(t,3.)*.22; ao = .3+.7*clamp(N.y*.5+.5,0.,1.);
  } else if (m==10){ a *= uTint; vec3 R = reflect(V,N); float fr = .05+.75*pow(1.-max(dot(-V,N),0.),4.); glow = skyGrad(normalize(vec3(R.x,abs(R.y),R.z)))*fr*.75; spec=1.6; gloss=.93;
  } else if (m==11){ glow = a*gloss*(vE.w>0.?mix(.25,1.,uLamp):1.); a *= .3; gloss=0.;
    if (vE.w>1.5) glow *= .75+.25*sin(uTime*9.+vE.w*20.)*step(.8,sin(uTime*1.3+vE.w*31.));
  } else if (m==12){ vec3 R = reflect(V,N); float fr = .12+.8*pow(1.-max(dot(-V,N),0.),3.); a = vec3(.012,.016,.02); glow = skyGrad(normalize(vec3(R.x,abs(R.y)+.05,R.z)))*fr*.8; spec=2.; gloss=.97;
  } else if (m==13){ vec3 R = reflect(V,N); glow = skyGrad(normalize(vec3(R.x,abs(R.y),R.z)))*a*.55; a *= .5; spec=1.5; gloss=.85;
  } else if (m==15){
    vec2 f = vec2(fract(u.x/3.2),u.y); float fr2 = step(.04,f.x)*step(f.x,.96)*step(.45,u.y)*step(u.y,3.05);
    float r = h2(vec2(floor(u.x/3.2),W)); vec3 in_ = mix(vec3(1.,.78,.5),vec3(.75,.92,1.),step(.6,r))*(.25+.5*uLamp);
    float g = h2(floor(vec2(u.x*3.3,u.y*1.6))+floor(r*70.)); in_ *= mix(1.,.3+.3*g,step(.35,g)*step(u.y,2.05)*step(.12,fract(u.x*3.3))*(1.-.6*far)); in_ *= .55+.45*smoothstep(3.2,1.2,abs(u.y-3.1)*2.);
    vec3 R = reflect(V,N); glow = fr2*(in_*(.28+.2*u.y/3.)+skyGrad(normalize(vec3(R.x,abs(R.y)+.03,R.z)))*(.1+.6*pow(1.-max(dot(-V,N),0.),4.)));
    a = mix(a,vec3(.03),fr2);
  } else if (m==16){ a *= .7+.5*texture(uNoise,u*vec2(.08,1.3)).r; a *= 1.-.4*smoothstep(.04,.0,abs(fract(u.y/.3)-.5)*.3);
  } else if (m==17){ a = mix(a,vec3(.82,.8,.74),step(.5,fract(u.x/.9))); wrap=.4;
  } else if (m==18){ a *= .82+.32*texture(uNoise,u*3.).b; wrap=.12;
  }
  float nl = dot(N,uSun), dif = clamp((nl+wrap)/(1.+wrap),0.,1.), sh = nl>-wrap ? shadow(vP+N*.05,nl) : 1.;
  if (m==9) sh = .35+.65*sh;
  float up = N.y*.5+.5; vec3 bounce = uSunCol*.055*vec3(1.,.9,.75)*(1.-up);
  vec3 amb = (mix(uAmb*.38,uAmb*.92,up)+uHor*.14)*ao + bounce;
  if (ground){
    // Soft contact shade under cars, props and people.
    float k = 1.; for (int i=0;i<uOcn;i++){ vec2 e = vP.xz-uOcc[i].xy, f = uOcd[i].xy, q = abs(vec2(dot(e,vec2(-f.y,f.x)),dot(e,f)))-uOcc[i].zw; float l = length(max(q,0.))+min(max(q.x,q.y),0.); k *= 1.-uOcd[i].z*smoothstep(uOcd[i].w,-uOcd[i].w*.55,l); }
    amb *= k; sh *= mix(1.,k,.75);
  }
  vec3 c = a*(uSunCol*dif*sh*.74 + amb*mix(vec3(1.),vec3(.84,.94,1.12),.6*(1.-sh)));
  if (spec>0.){ vec3 H = normalize(uSun-V); c += uSunCol*spec*gloss*pow(max(dot(N,H),0.),mix(12.,500.,gloss*gloss))*sh*step(0.,nl)*.55; }
  if (refl>0.){ vec3 R = reflect(V,normalize(N+vec3(nf.r-.5,0.,nf.g-.5)*.08)); c += skyGrad(vec3(R.x,abs(R.y),R.z))*refl*pow(1.-max(dot(-V,N),0.),3.); }
  if (ground){
    // Street lamps stand every 30 m on both curbs; their pools are analytic.
    if (uLamp>.02 && (m==1||m==2)){ vec2 q = vec2(abs(u.x)-6.2,mod(u.y,30.)-15.); c += a*vec3(1.5,.86,.4)*uLamp*1.35*exp(-dot(q,q)*.06); }
    vec2 b = vP.xz-uBlob.xz; float bb = dot(b,b); c *= 1.-uBlob.w*(.42*exp(-bb*3.)+.38*exp(-bb*16.));
  }
  c += glow;
  float fg = 1.-exp(-pow(dist/uFog,1.7)); fg = max(fg,smoothstep(uEnd*.8,uEnd*.97,dist));
  o = vec4(mix(c,fogCol(V),fg),1.);
}`;

// Billboards: smoke, sparks, water, glows. aA = position+size, aB = colour, aC = kind, stretch.
export const FX_VS = HEAD + `layout(location=0) in vec4 aA; layout(location=1) in vec4 aB; layout(location=2) in vec4 aS;
uniform mat4 uVP; uniform vec3 uRight,uUp; out vec2 vQ; out vec4 vC; flat out float vK;
void main(){ vec2 q = vec2[6](vec2(-1,-1),vec2(1,-1),vec2(1,1),vec2(-1,-1),vec2(1,1),vec2(-1,1))[gl_VertexID]; vQ=q; vC=aB; vK=aS.w;
  vec3 p = aA.xyz; float l = length(aS.xyz);
  if (l>.001){ vec3 v = aS.xyz, s = normalize(cross(v,normalize(p))); p += v*.5*q.y + s*q.x*aA.w; } else p += (uRight*q.x+uUp*q.y)*aA.w;
  gl_Position = uVP*vec4(p,1.); }`;
export const FX_FS = HEAD + `in vec2 vQ; in vec4 vC; flat in float vK; out vec4 o;
void main(){ float r = dot(vQ,vQ); if (r>1.) discard; float a = vK<.5 ? pow(1.-r,1.5) : vK<1.5 ? exp(-r*6.)*(1.-r)+.25*exp(-r*60.) : (1.-r);
  o = vec4(vC.rgb*a, vK<.5||vK>1.5 ? vC.a*a : 0.); if (vK<.5||vK>1.5) o.rgb *= vC.a; }`;

export const BRIGHT_FS = HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uTex; void main(){ vec3 c = min(texture(uTex,vUv).rgb,vec3(24.)); float l = max(c.r,max(c.g,c.b)); o = vec4(c*smoothstep(.85,2.2,l),1.); }`;
export const DOWN_FS = HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec2 uT; void main(){ vec3 c = texture(uTex,vUv).rgb*4.; c += texture(uTex,vUv+uT).rgb+texture(uTex,vUv-uT).rgb+texture(uTex,vUv+vec2(uT.x,-uT.y)).rgb+texture(uTex,vUv+vec2(-uT.x,uT.y)).rgb; o = vec4(c/8.,1.); }`;
export const UP_FS = HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec2 uT; void main(){ vec3 c = vec3(0.); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) c += texture(uTex,vUv+vec2(x,y)*uT).rgb*float((2-abs(x))*(2-abs(y))); o = vec4(c/16.*.85,1.); }`;
export const POST_FS = HEAD + `in vec2 vUv; out vec4 o; uniform sampler2D uTex,uBloom,uSoft; uniform float uExp,uRush,uAspect,uTime,uHit,uSunVis; uniform vec2 uSunUv; uniform vec3 uSunCol;
vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
void main(){
  vec2 q = vUv-.5; float r2 = dot(q,q); vec3 c = texture(uTex,vUv).rgb;
  float k = uRush*smoothstep(.06,.42,r2)*.042;
  if (k>.0005){ float w = 1., j = fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453); for(int i=0;i<8;i++){ c += texture(uTex,vUv-q*k*(float(i)+j)*.62).rgb; w += 1.; } c /= w; }
  c += texture(uBloom,vUv).rgb*.16;
  if (uSunVis>.01){ vec2 st = (uSunUv-vUv)/14.; vec2 p = vUv; float s = 0.; for(int i=0;i<12;i++){ p += st; vec3 b = texture(uSoft,p).rgb; s += dot(b,vec3(.3))*(1.-float(i)/14.); } c += uSunCol*min(s,3.)*.007*uSunVis; }
  c = aces(c*uExp); c = pow(c,vec3(1./2.2));
  float lu = dot(c,vec3(.3,.59,.11)); c = mix(c,c*c*(3.-2.*c),.3); c = mix(vec3(lu),c,1.2-.7*uHit); c += mix(vec3(-.012,.0,.022),vec3(.016,.004,-.018),smoothstep(.15,.75,lu)); c *= 1.-r2*.55; 
  c += (fract(sin(dot(gl_FragCoord.xy+fract(uTime)*61.,vec2(12.9898,78.233)))*43758.5453)-.5)*.012;
  o = vec4(c,1.); }`;
