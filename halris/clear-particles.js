const PARTICLE_LIFETIME = 0.68;
const MAX_DELTA = 0.05;

const VERTEX_SHADER = `
attribute vec2 a_position;
attribute float a_size;
attribute vec4 a_color;
uniform vec2 u_resolution;
uniform float u_pixel_ratio;
varying vec4 v_color;

void main() {
    vec2 clip = (a_position / u_resolution) * 2.0 - 1.0;
    gl_Position = vec4(clip * vec2(1.0, -1.0), 0.0, 1.0);
    gl_PointSize = a_size * u_pixel_ratio;
    v_color = a_color;
}
`;

const FRAGMENT_SHADER = `
precision mediump float;
varying vec4 v_color;

void main() {
    vec2 centered = gl_PointCoord - vec2(0.5);
    float distanceFromCenter = length(centered) * 2.0;
    float glow = exp(-distanceFromCenter * distanceFromCenter * 5.5);
    float core = 1.0 - smoothstep(0.12, 0.42, distanceFromCenter);
    float alpha = (glow * 0.9 + core * 0.55) * v_color.a;
    vec3 color = v_color.rgb * (glow * 1.65 + core * 1.4);
    gl_FragColor = vec4(color, alpha);
}
`;

export class ClearParticleEffect {
    constructor(canvas) {
        this.canvas = canvas;
        this.gl = canvas.getContext('webgl', {
            alpha: true,
            antialias: true,
            premultipliedAlpha: false
        });
        this.context = null;
        this.particles = [];
        this.lastTime = 0;
        this.width = 240;
        this.height = 480;

        if (!this.gl) {
            this.context = canvas.getContext('2d');
            if (!this.context) {
                throw new Error('Neither WebGL nor Canvas 2D is available for line-clear effects.');
            }
            console.warn('WebGL is unavailable; using Canvas 2D for line-clear particle effects.');
            return;
        }

        try {
            this.program = this.createProgram();
            this.positionLocation = this.gl.getAttribLocation(this.program, 'a_position');
            this.sizeLocation = this.gl.getAttribLocation(this.program, 'a_size');
            this.colorLocation = this.gl.getAttribLocation(this.program, 'a_color');
            this.resolutionLocation = this.gl.getUniformLocation(this.program, 'u_resolution');
            this.pixelRatioLocation = this.gl.getUniformLocation(this.program, 'u_pixel_ratio');
            this.buffer = this.gl.createBuffer();

            this.gl.useProgram(this.program);
            this.gl.enable(this.gl.BLEND);
            this.gl.blendFunc(this.gl.SRC_ALPHA, this.gl.ONE);
            this.gl.clearColor(0, 0, 0, 0);
        } catch (error) {
            console.error('WebGL line-clear particles failed to initialize; using Canvas 2D.', error);
            const fallbackCanvas = canvas.cloneNode();
            canvas.replaceWith(fallbackCanvas);
            this.canvas = fallbackCanvas;
            this.gl = null;
            this.context = fallbackCanvas.getContext('2d');
            if (!this.context) throw error;
        }
    }

    createProgram() {
        const gl = this.gl;
        const vertexShader = this.compileShader(gl.VERTEX_SHADER, VERTEX_SHADER);
        const fragmentShader = this.compileShader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
        const program = gl.createProgram();

        gl.attachShader(program, vertexShader);
        gl.attachShader(program, fragmentShader);
        gl.linkProgram(program);
        gl.deleteShader(vertexShader);
        gl.deleteShader(fragmentShader);

        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            const message = gl.getProgramInfoLog(program) || 'Unknown WebGL program error';
            gl.deleteProgram(program);
            throw new Error(`Failed to link line-clear particle shaders: ${message}`);
        }
        return program;
    }

    compileShader(type, source) {
        const gl = this.gl;
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);

        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
            const message = gl.getShaderInfoLog(shader) || 'Unknown WebGL shader error';
            gl.deleteShader(shader);
            throw new Error(`Failed to compile line-clear particle shader: ${message}`);
        }
        return shader;
    }

    burst(rows, board) {
        this.particles = [];
        for (const row of rows) {
            for (let column = 0; column < board[row].length; column++) {
                const color = this.parseColor(board[row][column]);
                if (!color) continue;

                for (let partY = 0; partY < 2; partY++) {
                    for (let partX = 0; partX < 2; partX++) {
                        const x = column * 24 + (partX + 0.5) * 12;
                        const y = row * 24 + (partY + 0.5) * 12;
                        const horizontal = partX === 0 ? -1 : 1;
                        const direction = (x - this.width / 2) / (this.width / 2);

                        this.particles.push({
                            x,
                            y,
                            vx: direction * 110 + horizontal * (25 + Math.random() * 90),
                            vy: -90 - Math.random() * 180,
                            gravity: 180 + Math.random() * 100,
                            size: 13 + Math.random() * 9,
                            color,
                            life: PARTICLE_LIFETIME
                        });

                        if (Math.random() < 0.8) {
                            this.particles.push({
                                x,
                                y,
                                vx: direction * 150 + horizontal * (70 + Math.random() * 150),
                                vy: -120 - Math.random() * 260,
                                gravity: 260 + Math.random() * 160,
                                size: 4 + Math.random() * 6,
                                color: [1, 0.96, 0.72],
                                life: PARTICLE_LIFETIME * (0.55 + Math.random() * 0.4)
                            });
                        }
                    }
                }
            }
        }
        this.lastTime = 0;
    }

    parseColor(color) {
        if (!color) return null;
        const match = color.match(/^#([0-9a-f]{6})$/i);
        if (!match) return null;
        const value = Number.parseInt(match[1], 16);
        return [
            ((value >> 16) & 255) / 255,
            ((value >> 8) & 255) / 255,
            (value & 255) / 255
        ];
    }

    render(time = performance.now()) {
        const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
        const displayWidth = Math.max(1, Math.round(this.canvas.clientWidth * pixelRatio));
        const displayHeight = Math.max(1, Math.round(this.canvas.clientHeight * pixelRatio));

        if (this.canvas.width !== displayWidth || this.canvas.height !== displayHeight) {
            this.canvas.width = displayWidth;
            this.canvas.height = displayHeight;
            if (this.gl) this.gl.viewport(0, 0, displayWidth, displayHeight);
        }

        if (this.gl) {
            this.gl.clear(this.gl.COLOR_BUFFER_BIT);
        } else {
            this.context.setTransform(1, 0, 0, 1, 0, 0);
            this.context.clearRect(0, 0, displayWidth, displayHeight);
            this.context.setTransform(displayWidth / this.width, 0, 0, displayHeight / this.height, 0, 0);
        }
        if (this.particles.length === 0) {
            this.lastTime = time;
            return;
        }

        const delta = this.lastTime === 0
            ? 0
            : Math.min((time - this.lastTime) / 1000, MAX_DELTA);
        this.lastTime = time;
        this.particles = this.particles.filter(particle => particle.life > 0);
        const vertices = [];

        for (const particle of this.particles) {
            particle.x += particle.vx * delta;
            particle.y += particle.vy * delta;
            particle.vy += particle.gravity * delta;
            particle.vx *= Math.max(0, 1 - delta * 0.75);
            particle.life -= delta;

            const fade = Math.max(0, particle.life / PARTICLE_LIFETIME);
            vertices.push(
                particle.x,
                particle.y,
                particle.size * (0.55 + fade * 0.65),
                particle.color[0],
                particle.color[1],
                particle.color[2],
                fade
            );
        }

        if (vertices.length === 0) return;
        if (!this.gl) {
            this.drawFallback();
            return;
        }
        const gl = this.gl;
        gl.useProgram(this.program);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.DYNAMIC_DRAW);
        const stride = 7 * Float32Array.BYTES_PER_ELEMENT;

        gl.enableVertexAttribArray(this.positionLocation);
        gl.vertexAttribPointer(this.positionLocation, 2, gl.FLOAT, false, stride, 0);
        gl.enableVertexAttribArray(this.sizeLocation);
        gl.vertexAttribPointer(this.sizeLocation, 1, gl.FLOAT, false, stride, 2 * Float32Array.BYTES_PER_ELEMENT);
        gl.enableVertexAttribArray(this.colorLocation);
        gl.vertexAttribPointer(this.colorLocation, 4, gl.FLOAT, false, stride, 3 * Float32Array.BYTES_PER_ELEMENT);
        gl.uniform2f(this.resolutionLocation, this.width, this.height);
        gl.uniform1f(this.pixelRatioLocation, pixelRatio);
        gl.drawArrays(gl.POINTS, 0, vertices.length / 7);
    }

    drawFallback() {
        const context = this.context;
        for (const particle of this.particles) {
            const fade = Math.max(0, particle.life / PARTICLE_LIFETIME);
            const radius = particle.size * (0.55 + fade * 0.65);
            const gradient = context.createRadialGradient(
                particle.x, particle.y, 0,
                particle.x, particle.y, radius
            );
            const [red, green, blue] = particle.color.map(channel => Math.round(channel * 255));
            gradient.addColorStop(0, `rgba(${red}, ${green}, ${blue}, ${fade})`);
            gradient.addColorStop(0.28, `rgba(${red}, ${green}, ${blue}, ${fade * 0.8})`);
            gradient.addColorStop(1, `rgba(${red}, ${green}, ${blue}, 0)`);
            context.fillStyle = gradient;
            context.fillRect(particle.x - radius, particle.y - radius, radius * 2, radius * 2);
        }
    }

    clear() {
        this.particles = [];
        if (this.gl) {
            this.gl.clear(this.gl.COLOR_BUFFER_BIT);
        } else {
            this.context.clearRect(0, 0, this.canvas.width, this.canvas.height);
        }
    }
}
