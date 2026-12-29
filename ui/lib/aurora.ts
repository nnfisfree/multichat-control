/*
 * The northern lights behind MCC Black and MCC Light. Streamers run this next to a game and OBS, so it has to
 * cost next to nothing: it's drawn small and stretched (the lights are soft anyway), at a low frame rate, and
 * steps down by itself on a PC that can't keep up, in the end to a still picture.
 */

/** Pixels drawn per frame and frames per second. The last one is the still picture. */
const LEVELS = [{ pixels: 170_000, fps: 30 }, { pixels: 75_000, fps: 20 }, { pixels: 75_000, fps: 0 }]
const STILL = LEVELS.length - 1
/** Slower than this for one frame and the PC gets the next level. */
const SLOW_MS = 4
/** Frames arriving this much late on average: something else (a game) needs the GPU. */
const LATE_MS = 28
const CHECK_FRAMES = 60
/** After stepping down, try the better level again, but not forever. */
const RETRY_MS = 180_000
const RETRIES = 2
const FLARE_S = 5
/** The moment shown when nothing moves. */
const STILL_AT = 42

const VERTEX = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'
const FRAGMENT = `precision highp float;
uniform vec2 size;    // window size in CSS pixels
uniform float scale;  // canvas pixels per CSS pixel
uniform float time, flare, light;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
void main(){
  vec2 u=gl_FragCoord.xy/scale/size;
  float wide=max(size.x/size.y*.62,.7);
  vec3 c=mix(vec3(.012,.014,.035)+vec3(.02,.012,.06)*(1.-u.y),mix(vec3(.905,.88,.995),vec3(.99,.985,1.),u.y),light);
  for(int k=0;k<3;k++){
    float f=float(k),x=u.x*(1.5+.25*f)*wide+f*3.7;
    // the lower edge of this curtain, and how far above it we are
    float edge=.50+.13*f+.085*sin(x*2.1+time*.13+f*2.)+.05*sin(x*4.7-time*.19+f)+.05*(noise(vec2(x*2.2,time*.10+f*9.))-.5);
    float d=u.y-edge;
    if(d<-.09)continue;
    float w=x+.10*sin(d*7.+time*.2);
    float rays=(.42+.58*noise(vec2(w*24.,time*.32+f*5.)))*(.55+.75*noise(vec2(w*6.,time*.17+f*11.)));
    float body=d>0.?exp(-d*(6.2-f)):exp(d*60.);
    float patches=.30+.70*smoothstep(.22,.75,noise(vec2(x*.9-time*.05,f*4.+time*.03)));
    vec3 low=mix(vec3(.25,.93,1.),vec3(.42,.55,1.),f*.5),high=mix(vec3(.42,.20,.95),vec3(.75,.25,.95),f*.5);
    vec3 tint=mix(low,high,smoothstep(0.,.26,d));
    float a=body*rays*patches*(.62-.13*f)*(1.+.6*flare);
    // light on a dark sky adds up, on a pale one it colours the paper
    c=mix(c+tint*a,c*(1.-(1.-tint)*min(a*.8,.5)),light);
  }
  // never so bright that white chat text gets hard to read on it
  float peak=max(c.r,max(c.g,c.b));
  c*=mix(.72*(1.-exp(-peak*1.25/.72))/peak,1.,light);
  gl_FragColor=vec4(c+(hash(gl_FragCoord.xy)-.5)/255.,1.);
}`

export interface Aurora { move(on: boolean): void; flare(): void; stop(): void }

/** null when there's no WebGL: the CSS background under the canvas stays. */
export function startAurora(canvas: HTMLCanvasElement, light: boolean): Aurora | null {
  const options: WebGLContextAttributes = { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' }
  const card = canvas.getContext('webgl', { ...options, failIfMajorPerformanceCaveat: true })
  const gl = card ?? canvas.getContext('webgl', options)
  if (!gl) return null
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  // no graphics card (or a broken driver): the processor would draw it all, so it stays still
  const software = !card || /swiftshader|basic render|llvmpipe|software/i.test(String(info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL)))
  let uniform: Record<string, WebGLUniformLocation | null> = {}
  const setup = (): boolean => {
    const program = gl.createProgram()
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
      const shader = gl.createShader(type)
      if (!shader) return false
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      gl.attachShader(program, shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false
    gl.useProgram(program)
    // one triangle that covers everything
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const at = gl.getAttribLocation(program, 'a')
    gl.enableVertexAttribArray(at)
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0)
    uniform = Object.fromEntries(['size', 'scale', 'time', 'flare', 'light'].map((n) => [n, gl.getUniformLocation(program, n)]))
    return true
  }
  if (!setup()) return null

  let level = software ? STILL : 0
  let moving = false
  let clock = STILL_AT + Math.random() * 600
  let last = 0
  let flareAt = -1e9
  let late = 0
  let frames = 0
  let retries = RETRIES
  let timer: ReturnType<typeof setTimeout> | undefined
  let retry: ReturnType<typeof setTimeout> | undefined
  let raf = 0
  let lost = false

  const draw = (): void => {
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    if (lost || !width || !height) return
    const scale = Math.min(1, Math.sqrt(LEVELS[level].pixels / (width * height)))
    const w = Math.max(1, Math.round(width * scale))
    const h = Math.max(1, Math.round(height * scale))
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
      gl.viewport(0, 0, w, h)
    }
    const since = (performance.now() - flareAt) / 1000
    gl.uniform2f(uniform.size, width, height)
    gl.uniform1f(uniform.scale, w / width)
    gl.uniform1f(uniform.time, moving ? clock : STILL_AT)
    gl.uniform1f(uniform.flare, moving && since < FLARE_S ? Math.min(1, since / 0.5) * (1 - since / FLARE_S) : 0)
    gl.uniform1f(uniform.light, light ? 1 : 0)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  /** How long this PC really takes for a frame: reading a pixel back waits until it's drawn. */
  const cost = (): number => {
    const pixel = new Uint8Array(4)
    const wait = (): void => { draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel) }
    wait() // the first one also compiles
    // the quickest of three: the app is still starting up, which slows some down
    return Math.min(...[1, 2, 3].map(() => { const from = performance.now(); wait(); return performance.now() - from }))
  }

  const down = (): void => {
    level = Math.min(STILL, level + 1)
    late = frames = 0
    clearTimeout(retry)
    if (retries > 0) retry = setTimeout(() => { retries--; level = Math.max(0, level - 1); late = frames = 0; next() }, RETRY_MS)
  }

  const frame = (now: number): void => {
    const wanted = 1000 / LEVELS[level].fps
    const gap = now - last
    last = now
    // a long gap is the window coming back, not a slow PC
    if (gap < 1000) {
      clock += gap / 1000
      late += Math.max(0, gap - wanted)
      if (++frames >= CHECK_FRAMES) {
        if (late / frames > LATE_MS) down()
        late = frames = 0
      }
    }
    draw()
    next()
  }
  const next = (): void => {
    clearTimeout(timer)
    cancelAnimationFrame(raf)
    if (!moving || lost || level === STILL) return
    // the timer keeps the browser from redrawing the window 60 times a second for nothing
    timer = setTimeout(() => { raf = requestAnimationFrame(frame) }, 1000 / LEVELS[level].fps - 4)
  }

  const onLost = (e: Event): void => { e.preventDefault(); lost = true }
  const onBack = (): void => { lost = !setup(); draw(); next() }
  canvas.addEventListener('webglcontextlost', onLost)
  canvas.addEventListener('webglcontextrestored', onBack)
  const resize = new ResizeObserver(draw)
  resize.observe(canvas)
  while (level < STILL && cost() > SLOW_MS) level++
  draw()

  return {
    move(on) {
      if (on === moving) return
      moving = on
      last = performance.now()
      late = frames = 0
      next()
    },
    flare() { flareAt = performance.now() },
    stop() {
      moving = false
      clearTimeout(timer)
      clearTimeout(retry)
      cancelAnimationFrame(raf)
      resize.disconnect()
      canvas.removeEventListener('webglcontextlost', onLost)
      canvas.removeEventListener('webglcontextrestored', onBack)
    }
  }
}
