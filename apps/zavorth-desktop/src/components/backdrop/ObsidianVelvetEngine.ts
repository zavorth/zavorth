export interface ObsidianVelvetOptions {
  accentHex?: string
  harmony?: number
  intensity?: number
  spread?: number
  grain?: number
}

interface NormalizedRgb {
  r: number
  g: number
  b: number
  r255: number
  g255: number
  b255: number
}

interface HslColor {
  h: number
  s: number
  l: number
}

interface HarmonizedResult {
  rawRgb: NormalizedRgb
  bloomArr: [number, number, number]
  darkTL: [number, number, number]
  darkMR: [number, number, number]
  darkBL: [number, number, number]
  fallbackHex: string
}

export class ObsidianVelvetEngine {
  private canvas: HTMLCanvasElement | null = null
  private gl: WebGL2RenderingContext | WebGLRenderingContext | null = null
  private program: WebGLProgram | null = null
  private animationFrameId: number | null = null
  private isDestroyed = false

  private readonly OBSIDIAN_VELVET = {
    topLeft: [0.043, 0.051, 0.078] as [number, number, number], // #0B0D14
    midRight: [0.071, 0.086, 0.129] as [number, number, number], // #121621
    botLeft: [0.055, 0.067, 0.102] as [number, number, number] // #0E111A
  }

  private state = {
    accentHex: '#0078D4',
    harmony: 55,
    intensity: 1.0,
    spread: 1.0,
    grain: 0.2,
    bloomColor: [0.05, 0.22, 0.45] as [number, number, number],
    targetBloomColor: [0.05, 0.22, 0.45] as [number, number, number],
    darkTL: [0.043, 0.051, 0.078] as [number, number, number],
    darkMR: [0.071, 0.086, 0.129] as [number, number, number],
    darkBL: [0.055, 0.067, 0.102] as [number, number, number],
    targetDarkTL: [0.043, 0.051, 0.078] as [number, number, number],
    targetDarkMR: [0.071, 0.086, 0.129] as [number, number, number],
    targetDarkBL: [0.055, 0.067, 0.102] as [number, number, number],
    needsRender: true
  }

  private uniforms: Record<string, WebGLUniformLocation | null> = {}

  constructor(options?: ObsidianVelvetOptions) {
    if (options?.accentHex) this.state.accentHex = options.accentHex
    if (typeof options?.harmony === 'number') this.state.harmony = options.harmony
    if (typeof options?.intensity === 'number') this.state.intensity = options.intensity
    if (typeof options?.spread === 'number') this.state.spread = options.spread
    if (typeof options?.grain === 'number') this.state.grain = options.grain
  }

  public attach(canvas: HTMLCanvasElement): void {
    this.canvas = canvas
    const ctxOptions: WebGLContextAttributes = {
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power'
    }

    this.gl = (canvas.getContext('webgl2', ctxOptions) ||
      canvas.getContext('webgl', ctxOptions)) as WebGL2RenderingContext | WebGLRenderingContext | null

    if (!this.gl) {
      return
    }

    this.initShaders()
    this.resize()
    window.addEventListener('resize', this.onResize)

    this.applyTheme(true)
    this.renderLoop()
  }

  public setAccentColor(hexColor: string, instant = false): void {
    if (!hexColor) return
    const formatted = String(hexColor).trim().startsWith('#') ? String(hexColor).trim() : `#${String(hexColor).trim()}`

    if (/^#([0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/.test(formatted)) {
      this.state.accentHex = formatted.toUpperCase()
      this.applyTheme(instant)
    }
  }

  public async syncWithOS(): Promise<string> {
    if (typeof window !== 'undefined' && window.zavorthDesktop?.getAccentColor) {
      try {
        const osHex = await window.zavorthDesktop.getAccentColor()
        if (osHex) {
          this.setAccentColor(osHex)
          return this.state.accentHex
        }
      } catch {
        // Fallback to probe
      }
    }

    if (typeof document !== 'undefined') {
      const probe = document.createElement('div')
      probe.style.color = 'AccentColor'
      probe.style.display = 'none'
      document.body.appendChild(probe)
      const computed = window.getComputedStyle(probe).color
      document.body.removeChild(probe)

      const match = computed.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i)
      if (match) {
        const r = parseInt(match[1], 10)
        const g = parseInt(match[2], 10)
        const b = parseInt(match[3], 10)
        if (!(r === g && g === b)) {
          this.setAccentColor(this.rgbToHex(r / 255, g / 255, b / 255))
          return this.state.accentHex
        }
      }
    }

    return this.state.accentHex
  }

  public configure(options: ObsidianVelvetOptions): void {
    if (typeof options.harmony === 'number') this.state.harmony = options.harmony
    if (typeof options.intensity === 'number') this.state.intensity = options.intensity
    if (typeof options.spread === 'number') this.state.spread = options.spread
    if (typeof options.grain === 'number') this.state.grain = options.grain
    if (options.accentHex) {
      this.setAccentColor(options.accentHex)
    } else {
      this.applyTheme(false)
    }
  }

  public destroy(): void {
    this.isDestroyed = true
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId)
      this.animationFrameId = null
    }
    window.removeEventListener('resize', this.onResize)

    if (this.gl && this.program) {
      this.gl.deleteProgram(this.program)
      this.program = null
    }
    this.gl = null
    this.canvas = null
  }

  private onResize = (): void => {
    this.resize()
  }

  private resize(): void {
    if (!this.canvas || !this.gl) return
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
    this.canvas.width = Math.floor(window.innerWidth * dpr)
    this.canvas.height = Math.floor(window.innerHeight * dpr)
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height)
    this.state.needsRender = true
  }

  private hexToRgbNormalized(hex: string): NormalizedRgb {
    let clean = String(hex || '#107C65').replace('#', '').trim()
    if (clean.length === 3) {
      clean = clean
        .split('')
        .map(c => c + c)
        .join('')
    }
    const num = parseInt(clean, 16)
    if (isNaN(num)) {
      return { r: 0.063, g: 0.486, b: 0.396, r255: 16, g255: 124, b255: 101 }
    }
    return {
      r: ((num >> 16) & 255) / 255,
      g: ((num >> 8) & 255) / 255,
      b: (num & 255) / 255,
      r255: (num >> 16) & 255,
      g255: (num >> 8) & 255,
      b255: num & 255
    }
  }

  private rgbToHsl(r: number, g: number, b: number): HslColor {
    const max = Math.max(r, g, b)
    const min = Math.min(r, g, b)
    let h = 0
    let s = 0
    const l = (max + min) / 2
    if (max !== min) {
      const d = max - min
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
      switch (max) {
        case r:
          h = (g - b) / d + (g < b ? 6 : 0)
          break
        case g:
          h = (b - r) / d + 2
          break
        case b:
          h = (r - g) / d + 4
          break
      }
      h /= 6
    }
    return { h, s, l }
  }

  private hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
    if (s === 0) return { r: l, g: l, b: l }
    const hue2rgb = (p: number, q: number, t: number): number => {
      let tNorm = t
      if (tNorm < 0) tNorm += 1
      if (tNorm > 1) tNorm -= 1
      if (tNorm < 1 / 6) return p + (q - p) * 6 * tNorm
      if (tNorm < 1 / 2) return q
      if (tNorm < 2 / 3) return p + (q - p) * (2 / 3 - tNorm) * 6
      return p
    }
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s
    const p = 2 * l - q
    return {
      r: hue2rgb(p, q, h + 1 / 3),
      g: hue2rgb(p, q, h),
      b: hue2rgb(p, q, h - 1 / 3)
    }
  }

  private rgbToHex(r: number, g: number, b: number): string {
    const toHex = (c: number): string =>
      Math.round(Math.max(0, Math.min(1, c)) * 255)
        .toString(16)
        .padStart(2, '0')
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase()
  }

  private computeHarmonizedColors(hexColor: string, harmonyAmount: number): HarmonizedResult {
    const rgb = this.hexToRgbNormalized(hexColor)
    const hsl = this.rgbToHsl(rgb.r, rgb.g, rgb.b)

    const bloom = this.hslToRgb(hsl.h, Math.min(0.72, Math.max(0.28, hsl.s * 0.7)), 0.22)
    const ambient = this.hslToRgb(hsl.h, Math.min(0.45, hsl.s * 0.5), 0.085)
    const hFactor = (Math.max(0, Math.min(100, harmonyAmount)) / 100) * 0.18

    const mixPoint = (baseArr: [number, number, number]): [number, number, number] => [
      baseArr[0] * (1 - hFactor) + ambient.r * hFactor,
      baseArr[1] * (1 - hFactor) + ambient.g * hFactor,
      baseArr[2] * (1 - hFactor) + ambient.b * hFactor
    ]

    const darkTL = mixPoint(this.OBSIDIAN_VELVET.topLeft)
    const darkMR = mixPoint(this.OBSIDIAN_VELVET.midRight)
    const darkBL = mixPoint(this.OBSIDIAN_VELVET.botLeft)

    const fallbackHex = this.rgbToHex(
      darkMR[0] * 0.75 + bloom.r * 0.25,
      darkMR[1] * 0.75 + bloom.g * 0.25,
      darkMR[2] * 0.75 + bloom.b * 0.25
    )

    return {
      rawRgb: rgb,
      bloomArr: [bloom.r, bloom.g, bloom.b],
      darkTL,
      darkMR,
      darkBL,
      fallbackHex
    }
  }

  private initShaders(): void {
    if (!this.gl) return

    const vsSource = `
      attribute vec2 a_position;
      varying vec2 v_uv;
      void main() {
        v_uv = vec2(a_position.x * 0.5 + 0.5, 0.5 - a_position.y * 0.5);
        gl_Position = vec4(a_position, 0.0, 1.0);
      }
    `

    const fsSource = `
      precision highp float;
      varying vec2 v_uv;

      uniform vec2 u_resolution;
      uniform vec3 u_bloomColor;
      uniform vec3 u_darkTL;
      uniform vec3 u_darkMR;
      uniform vec3 u_darkBL;
      uniform float u_intensity;
      uniform float u_spread;
      uniform float u_grain;

      float ign(vec2 pixelCoord) {
        vec3 magic = vec3(0.06711056, 0.00583715, 52.9829189);
        return fract(magic.z * fract(dot(pixelCoord, magic.xy)));
      }

      float triangularNoise(vec2 coord) {
        float n1 = ign(coord);
        float n2 = ign(coord + vec2(17.3, 31.7));
        return (n1 + n2 - 1.0);
      }

      void main() {
        vec2 uv = v_uv;
        float aspect = u_resolution.x / max(u_resolution.y, 1.0);

        float diagGrad = smoothstep(0.0, 1.0, uv.x * 0.58 + uv.y * 0.42);
        vec3 baseDark = mix(u_darkTL, u_darkMR, diagGrad);
        baseDark = mix(baseDark, u_darkBL, (1.0 - uv.x) * uv.y * 0.38);

        vec2 topAmbientPos = (uv - vec2(0.82, 0.18)) * vec2(aspect * 0.5, 1.0);
        float topAmbient = exp(-dot(topAmbientPos, topAmbientPos) * 2.8) * 0.035;
        baseDark += u_bloomColor * topAmbient;

        vec2 primaryCenter = vec2(0.68, 0.78);
        vec2 d1 = (uv - primaryCenter) * vec2(aspect * 0.58, 1.0) / max(u_spread, 0.5);
        float primaryGlow = exp(-dot(d1, d1) * 2.30);

        vec2 bottomCenter = vec2(0.45, 0.95);
        vec2 d2 = (uv - bottomCenter) * vec2(aspect * 0.50, 1.0) / max(u_spread, 0.5);
        float bottomGlow = exp(-dot(d2, d2) * 3.50) * 0.38;

        float glowMask = clamp(primaryGlow + bottomGlow * (1.0 - primaryGlow * 0.5), 0.0, 1.0);
        glowMask = smoothstep(0.03, 0.97, glowMask);

        float subtleMix = glowMask * 0.19 * u_intensity;
        vec3 finalColor = mix(baseDark, u_bloomColor, clamp(subtleMix, 0.0, 0.38));

        float dither = triangularNoise(gl_FragCoord.xy);
        finalColor += vec3(dither * (1.5 / 255.0) * u_grain);

        gl_FragColor = vec4(max(finalColor, vec3(0.0)), 1.0);
      }
    `

    const compile = (type: number, src: string): WebGLShader | null => {
      if (!this.gl) return null
      const s = this.gl.createShader(type)
      if (!s) return null
      this.gl.shaderSource(s, src)
      this.gl.compileShader(s)
      if (!this.gl.getShaderParameter(s, this.gl.COMPILE_STATUS)) {
        this.gl.deleteShader(s)
        return null
      }
      return s
    }

    const vs = compile(this.gl.VERTEX_SHADER, vsSource)
    const fs = compile(this.gl.FRAGMENT_SHADER, fsSource)
    if (!vs || !fs) return

    this.program = this.gl.createProgram()
    if (!this.program) return

    this.gl.attachShader(this.program, vs)
    this.gl.attachShader(this.program, fs)
    this.gl.linkProgram(this.program)

    if (!this.gl.getProgramParameter(this.program, this.gl.LINK_STATUS)) {
      this.program = null
      return
    }

    this.gl.useProgram(this.program)

    const buf = this.gl.createBuffer()
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, buf)
    this.gl.bufferData(
      this.gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      this.gl.STATIC_DRAW
    )

    const posLoc = this.gl.getAttribLocation(this.program, 'a_position')
    this.gl.enableVertexAttribArray(posLoc)
    this.gl.vertexAttribPointer(posLoc, 2, this.gl.FLOAT, false, 0, 0)

    this.uniforms = {
      resolution: this.gl.getUniformLocation(this.program, 'u_resolution'),
      bloomColor: this.gl.getUniformLocation(this.program, 'u_bloomColor'),
      darkTL: this.gl.getUniformLocation(this.program, 'u_darkTL'),
      darkMR: this.gl.getUniformLocation(this.program, 'u_darkMR'),
      darkBL: this.gl.getUniformLocation(this.program, 'u_darkBL'),
      intensity: this.gl.getUniformLocation(this.program, 'u_intensity'),
      spread: this.gl.getUniformLocation(this.program, 'u_spread'),
      grain: this.gl.getUniformLocation(this.program, 'u_grain')
    }
  }

  private lerpVec3(curr: [number, number, number], target: [number, number, number], factor: number): number {
    let delta = 0
    for (let i = 0; i < 3; i++) {
      delta += Math.abs(target[i] - curr[i])
      curr[i] += (target[i] - curr[i]) * factor
    }
    return delta
  }

  private renderLoop = (): void => {
    if (this.isDestroyed) return

    const diff =
      this.lerpVec3(this.state.bloomColor, this.state.targetBloomColor, 0.18) +
      this.lerpVec3(this.state.darkTL, this.state.targetDarkTL, 0.18) +
      this.lerpVec3(this.state.darkMR, this.state.targetDarkMR, 0.18) +
      this.lerpVec3(this.state.darkBL, this.state.targetDarkBL, 0.18)

    if (diff > 0.0003) {
      this.state.needsRender = true
    }

    if (this.gl && this.program && this.canvas && this.state.needsRender) {
      this.gl.useProgram(this.program)
      if (this.uniforms.resolution) this.gl.uniform2f(this.uniforms.resolution, this.canvas.width, this.canvas.height)
      if (this.uniforms.bloomColor) this.gl.uniform3fv(this.uniforms.bloomColor, this.state.bloomColor)
      if (this.uniforms.darkTL) this.gl.uniform3fv(this.uniforms.darkTL, this.state.darkTL)
      if (this.uniforms.darkMR) this.gl.uniform3fv(this.uniforms.darkMR, this.state.darkMR)
      if (this.uniforms.darkBL) this.gl.uniform3fv(this.uniforms.darkBL, this.state.darkBL)
      if (this.uniforms.intensity) this.gl.uniform1f(this.uniforms.intensity, this.state.intensity)
      if (this.uniforms.spread) this.gl.uniform1f(this.uniforms.spread, this.state.spread)
      if (this.uniforms.grain) this.gl.uniform1f(this.uniforms.grain, this.state.grain)

      this.gl.drawArrays(this.gl.TRIANGLES, 0, 6)
      this.state.needsRender = false
    }

    this.animationFrameId = requestAnimationFrame(this.renderLoop)
  }

  private applyTheme(instant = false): void {
    const h = this.computeHarmonizedColors(this.state.accentHex, this.state.harmony)

    this.state.targetBloomColor = h.bloomArr
    this.state.targetDarkTL = h.darkTL
    this.state.targetDarkMR = h.darkMR
    this.state.targetDarkBL = h.darkBL

    if (instant) {
      this.state.bloomColor = [...h.bloomArr]
      this.state.darkTL = [...h.darkTL]
      this.state.darkMR = [...h.darkMR]
      this.state.darkBL = [...h.darkBL]
    }

    this.state.needsRender = true

    if (typeof document !== 'undefined') {
      const root = document.documentElement
      root.style.setProperty('--machine-accent', this.state.accentHex)
      root.style.setProperty('--machine-accent-rgb', `${h.rawRgb.r255}, ${h.rawRgb.g255}, ${h.rawRgb.b255}`)
      root.style.setProperty('--bloom-deep-hex', h.fallbackHex)
      root.style.setProperty('--obsidian-base-hex', '#0B0D14')
      root.style.setProperty('--primary', this.state.accentHex)
      root.style.setProperty('--midground', this.state.accentHex)
      root.style.setProperty('--ring', this.state.accentHex)
      root.style.setProperty('--ui-accent', this.state.accentHex)
    }
  }
}
