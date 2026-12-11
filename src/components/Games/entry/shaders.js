const common = /* glsl */`
uniform vec3 sun;
uniform vec3 eye;
uniform float time;
uniform float planet;
uniform float cloudLayers;
uniform sampler2D noiseMap;

float hash(vec3 p) {
    p = fract(p * 0.1031 + 0.17);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
}
float noise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f*f*(3.0-2.0*f);
    vec2 layer = i.z*vec2(37.0,17.0);
    vec2 sampleAt = (i.xy+f.xy+layer+0.5)/128.0;
    return mix(texture2D(noiseMap,sampleAt).r,
        texture2D(noiseMap,sampleAt+vec2(37.0,17.0)/128.0).r,f.z);
}
vec2 shell(vec3 ro, vec3 rd, float r) {
    float b = dot(ro, rd);
    float d = b*b - (dot(ro, ro) - r*r);
    if (d < 0.0) return vec2(1e9, -1e9);
    return -b + vec2(-1.0,1.0) * sqrt(d);
}
const vec3 rayleigh = vec3(0.0058, 0.0135, 0.0331);
const vec3 mie = vec3(0.0042);
vec2 density(float h) {
    return exp(-max(0.0,h) / vec2(8.5, 1.45));
}
vec2 sunColumn(float h, float mu) {
    vec2 scale = vec2(8.5, 1.45);
    vec2 k = scale / planet;
    return density(h) * scale / max(vec2(0.013), 0.5 * (mu + sqrt(mu * mu + 4.0 * k)));
}
vec3 atmosphere(vec3 rd, float maxDistance, out vec3 extinction) {
    vec2 atm = shell(eye, rd, planet + 110.0);
    float first = max(0.0, atm.x), last = min(atm.y, maxDistance);
    if (last <= first) { extinction = vec3(1.0); return vec3(0.0); }
    float interval = (last-first) / float(ATM_STEPS);
    float mu = dot(rd,sun);
    float rayPhase = 0.0596831 * (1.0 + mu*mu);
    float g = 0.77;
    float miePhase = 0.119366 * (1.0-g*g)*(1.0+mu*mu) /
        ((2.0+g*g)*pow(max(0.03,1.0+g*g-2.0*g*mu),1.5));
    vec2 column = vec2(0.0);
    vec3 scatter = vec3(0.0);
    for (int i = 0; i < ATM_STEPS; i++) {
        vec3 p = eye + rd * (first + (float(i)+0.5)*interval);
        float h = length(p)-planet;
        vec2 stepColumn = density(h)*interval;
        column += stepColumn * 0.5;
        float zenith = dot(normalize(p),sun);
        float lit = smoothstep(-0.018,0.018,zenith+sqrt(max(0.0,2.0*h/planet)));
        vec2 total = column + sunColumn(h,zenith);
        vec3 trans = exp(-rayleigh * total.x - mie * total.y * 1.22);
        scatter += lit * trans * (rayleigh*stepColumn.x*rayPhase + mie*stepColumn.y*miePhase);
        column += stepColumn * 0.5;
    }
    extinction = exp(-rayleigh*column.x - mie*column.y*1.22);
    return scatter * vec3(16.0, 15.2, 13.8);
}
float cloudField(vec3 p) {
    vec3 q = p * 0.029 + vec3(3.0,8.0,time * 0.00012);
    float coverage = noise(q * 0.17);
    float detail = noise(q)*0.55 + noise(q*2.09)*0.27 + noise(q*4.17)*0.125 + noise(q*8.4)*0.055;
    return smoothstep(0.54,0.70,detail * 0.72 + coverage * 0.31);
}
vec3 clouds(vec3 base, vec3 rd, float stop) {
    for (int i = 1; i >= 0; i--) {
        if (float(i) >= cloudLayers) continue;
        float height = i == 0 ? 2.7 : 7.9;
        vec2 hit = shell(eye, rd, planet + height);
        float t = hit.x > 0.0 ? hit.x : hit.y;
        if (t <= 0.0 || t >= stop) continue;
        vec3 p = eye + rd*t;
        vec3 n = normalize(p);
        float amount = cloudField(p + float(i)*vec3(81.1,94.7,8.3));
        float side = cloudField(p + sun*11.0);
        float daylight = smoothstep(-0.08,0.24,dot(n,sun));
        vec3 c = mix(vec3(0.016,0.027,0.060),vec3(0.76,0.83,0.91) + max(0.0,amount-side)*0.38,daylight);
        float haze = (1.0-exp(-t*0.012)) * exp(-max(0.0,length(eye)-planet)/21.0);
        c = mix(c,vec3(0.18,0.35,0.58)*daylight,haze * 0.7);
        base = mix(base,c,amount*(i == 0 ? 0.88 : 0.44));
    }
    return base;
}
vec3 displayColor(vec3 linear) {
    return pow(max(linear,0.0),vec3(0.45454545));
}
`

export const screenVertex = /* glsl */`
varying vec2 screen;
void main() {
    screen = position.xy;
    gl_Position = vec4(position.xy,0.999999,1.0);
}
`

export const skyFragment = /* glsl */`
varying vec2 screen;
uniform vec3 look;
uniform vec3 right;
uniform vec3 cameraUp;
uniform vec2 aperture;
${common}
void main() {
    vec3 rd = normalize(look + screen.x * aperture.x * right + screen.y * aperture.y * cameraUp);
    vec2 rock = shell(eye,rd,planet - 0.02);
    float stop = rock.x > 0.0 ? rock.x : 1e7;
    vec3 starGrid = rd * 620.0;
    float mark = hash(floor(starGrid));
    float point = pow(1.0-clamp(length(fract(starGrid)-0.5)*2.2,0.0,1.0), 1.7);
    float star = smoothstep(0.982,0.999,mark) * point;
    float milky = pow(max(0.0,1.0-abs(dot(rd,normalize(vec3(0.36,-0.64,0.67))))),15.0) *
        (0.0017 + 0.0053*noise(rd*18.0));
    vec3 color = stop < 1e6 ? vec3(0.001,0.007,0.018) : vec3(0.00037,0.00073,0.0023)
        + vec3(0.74,0.87,1.0)*star + vec3(0.40,0.56,0.90)*milky;
    float alignment = dot(rd,sun);
    if (stop > 1e6)
        color += vec3(1.0,0.86,0.58) * (3.1*smoothstep(0.999967,0.999979,alignment) + 0.105*pow(max(0.0,alignment),820.0));
    vec3 trans;
    vec3 scatter = atmosphere(rd,stop,trans);
    color = color*trans + scatter;
    color = clouds(color,rd,stop);
    gl_FragColor = vec4(displayColor(color),1.0);
}
`

export const terrainVertex = /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec2 climate;
varying vec2 biome;
varying vec3 surface;
varying vec3 groundNormal;
uniform vec3 origin;
uniform float time;
void main() {
    vec4 world = modelMatrix * vec4(position,1.0);
    biome = climate;
    surface = world.xyz + origin;
    groundNormal = normal;
    if (climate.x <= 0.0) {
        float wave = sin(dot(surface,vec3(124.0,81.0,24.0))+time*1.4)*0.00026;
        world.xyz += normalize(surface) * wave;
    }
    gl_Position = projectionMatrix * viewMatrix * world;
    #include <logdepthbuf_vertex>
}
`

export const terrainFragment = /* glsl */`
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec2 biome;
varying vec3 surface;
varying vec3 groundNormal;
uniform float detail;
${common}
float grain(vec2 uv) {
    vec2 i=floor(uv), f=fract(uv);
    f=f*f*(3.0-2.0*f);
    return texture2D(noiseMap,(i+f+0.5)/128.0).r;
}
float triplanar(vec3 p, vec3 n) {
    vec3 w = pow(abs(n),vec3(5.0));
    return dot(vec3(grain(p.yz),grain(p.xz),grain(p.xy)),w)/(w.x+w.y+w.z);
}
void main() {
    #include <logdepthbuf_fragment>
    vec3 normal = normalize(groundNormal);
    vec3 radial = normalize(surface);
    vec3 relative = surface - eye;
    float distanceToEye = length(relative);
    vec3 rd = relative/max(distanceToEye,0.00001);
    float h = biome.x, moisture = biome.y;
    float macro = noise(surface*0.14)+0.35*noise(surface*0.58);
    float local = 1.0-smoothstep(3.0,50.0,distanceToEye);
    float micro = 0.5;
    if (local > 0.0 && detail > 0.0) {
        micro = triplanar(surface*53.0,radial)*0.48 + triplanar(surface*263.0,radial)*0.33
            + triplanar(surface*1097.0,radial)*0.19;
        vec3 bump = cross(dFdx(surface),dFdy(surface));
        float derivative = min(length(bump),0.0003);
        if (derivative > 1e-9 && h > 0.0)
            normal = normalize(normal + (normal - radial) * 0.42 +
                local * clamp(vec3(dFdx(micro),dFdy(micro),dFdx(micro)-dFdy(micro)), -0.12,0.12)*0.55);
    }
    float slope = 1.0 - clamp(dot(normal,radial),0.0,1.0);
    float latitude = abs(radial.z);
    float snow = smoothstep(1650.0,3100.0,h + 3400.0*pow(latitude,5.0) + 740.0*(macro-0.5));
    vec3 rock = mix(vec3(0.13,0.104,0.078),vec3(0.27,0.23,0.19),macro*0.75);
    vec3 grass = mix(vec3(0.064,0.123,0.041),vec3(0.157,0.212,0.074),macro*0.82);
    vec3 forest = mix(vec3(0.018,0.065,0.027),vec3(0.048,0.104,0.040),macro*0.65);
    vec3 desert = mix(vec3(0.32,0.221,0.104),vec3(0.49,0.356,0.168),macro*0.78);
    vec3 land = mix(grass,forest,smoothstep(0.43,0.64,moisture+macro*0.07));
    land = mix(land,desert,(1.0-smoothstep(0.28,0.47,moisture))*(1.0-smoothstep(0.37,0.9,latitude)));
    land = mix(land,vec3(0.19,0.185,0.128),smoothstep(0.54,0.87,latitude));
    land = mix(land,rock,smoothstep(0.018,0.16,slope)*0.9 + 0.1*smoothstep(850.0,2300.0,h));
    land = mix(land,vec3(0.68,0.76,0.82),snow * (1.0 - 0.5*smoothstep(0.03,0.13,slope)));
    land = mix(vec3(0.42,0.34,0.176),land,smoothstep(3.0,48.0,h));
    land *= (0.74+0.34*macro)*(1.0+(micro-0.5)*0.66*local);
    float sunDot = dot(radial,sun);
    float day = smoothstep(-0.045,0.13,sunDot);
    float direct = max(0.0,dot(normal,sun));
    float shade = mix(1.0, 0.73+0.27*noise(surface*0.015+vec3(3,4,0)),day);
    land *= (0.023 + day*0.15 + direct*0.88)*shade;
    vec3 water = mix(vec3(0.0045,0.024,0.055),vec3(0.023,0.20,0.23),smoothstep(-360.0,-3.0,h)*0.87);
    vec3 waves = vec3(sin(dot(surface,vec3(180,78,38))+time*1.5),
        sin(dot(surface,vec3(89,-193,37))-time*1.8),
        sin(dot(surface,vec3(63,98,-183))+time*2.1));
    vec3 reflected = reflect(rd,normalize(radial+waves * mix(0.009,0.03,local)));
    float glint = pow(max(0.0,dot(reflected,sun)),94.0)*0.48 + pow(max(0.0,dot(reflected,sun)),470.0)*0.50;
    float foam = (1.0-smoothstep(0.0,mix(1.0,6.0,local),-h)) * (0.38+0.52*noise(surface*47.0+vec3(time*0.12)));
    water = water*(0.036+day*0.62+max(0.0,sunDot)*0.47)+day*(glint*vec3(1.0,0.80,0.56)+foam*0.56);
    vec3 color = mix(water,land,smoothstep(-4.0,7.0,h));
    vec3 trans;
    vec3 scatter = atmosphere(rd,distanceToEye,trans);
    color = color*trans + scatter;
    color = clouds(color,rd,distanceToEye);
    gl_FragColor = vec4(displayColor(color),1.0);
}
`

export const plasmaFragment = /* glsl */`
varying vec2 screen;
uniform float blind;
uniform float clock;
uniform sampler2D inFlight;
void main() {
    vec2 p = screen;
    float r = length(vec2(p.x*0.81,p.y*1.25));
    float angle = atan(p.y,p.x+0.0001);
    float warp = sin(16.0*r-2.6*clock+sin(angle*6.0+clock)*1.6);
    float threads = pow(0.5+0.5*sin(34.0*r-5.0*clock+warp*1.5+sin(angle*10.0)*1.4),6.0);
    float shear = pow(0.5+0.5*sin(p.x*24.0+p.y*17.0+clock*2.0+warp*2.4),8.0);
    float shock = exp(-pow((r-0.35-warp*0.045)*6.0,2.0));
    vec3 ember = vec3(0.24,0.025,0.032);
    vec3 core = vec3(1.0,0.62,0.25);
    float intensity = clamp(0.19+shock*0.62+threads*0.15+shear*0.16,0.0,1.0);
    vec3 fire = mix(ember,core,intensity) + vec3(0.44,0.30,0.20)*shock*threads;
    float opacity = mix(blind*(0.38+shock*0.60),1.0,smoothstep(0.77,0.90,blind));
    if (blind >= 0.90) {
        gl_FragColor = vec4(fire,1.0);
    } else {
        vec2 bend = vec2(warp, sin(45.0*r + 5.0*clock+warp)) * (0.0035*blind+0.009*blind*shock);
        vec3 refracted = texture2D(inFlight,clamp(p*0.5+0.5+bend,0.0,1.0)).rgb;
        gl_FragColor = vec4(mix(refracted,fire,opacity),1.0);
    }
}
`

export const shockVertex = /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 shellNormal;
varying vec3 viewRay;
varying vec3 shape;
void main() {
    vec4 v = modelViewMatrix * vec4(position,1.0);
    shape = position;
    viewRay = normalize(-v.xyz);
    shellNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * v;
    #include <logdepthbuf_vertex>
}
`
export const shockFragment = /* glsl */`
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 shellNormal;
varying vec3 viewRay;
varying vec3 shape;
uniform float heat;
uniform float clock;
void main() {
    #include <logdepthbuf_fragment>
    float edge = 1.0-abs(dot(normalize(shellNormal),normalize(viewRay)));
    float flicker = 0.56 + 0.35*sin(shape.z*26.0+clock*7.0+sin(shape.x*18.0)*1.8);
    float nose = 0.36 + 0.64*smoothstep(-0.64,0.64,shape.z);
    gl_FragColor = vec4(mix(vec3(0.92,0.17,0.05),vec3(1.0,0.79,0.32),flicker),heat*nose*pow(edge,2.0)*flicker);
}
`

export const shadowVertex = /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec2 footprint;
void main() {
    footprint = uv*2.0-1.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0);
    #include <logdepthbuf_vertex>
}
`

export const shadowFragment = /* glsl */`
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec2 footprint;
uniform float opacity;
void main() {
    #include <logdepthbuf_fragment>
    float fuselage = 1.0-smoothstep(0.4,1.0,length(footprint*vec2(4.8,1.36)));
    float wings = 1.0-smoothstep(0.39,1.0,length(vec2(footprint.x*1.35,(footprint.y+0.23)*3.0)));
    gl_FragColor = vec4(0.025,0.043,0.064,max(fuselage,wings)*opacity);
}
`
