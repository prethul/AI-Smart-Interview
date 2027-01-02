"use client";
import { useEffect, useRef } from "react";

const vertex = `attribute vec2 position; varying vec2 uv;
void main(){ uv=vec2(position.x*.5+.5,.5-position.y*.5); gl_Position=vec4(position,0.,1.); }`;
const fragment = `precision mediump float;
varying vec2 uv; uniform sampler2D portrait; uniform float blink, mouth, breath;
float local(vec2 p,vec2 scale){vec2 d=p/scale;return exp(-dot(d,d)*2.);}
void main(){
  vec2 p=uv;
  p.y+=breath*.0015*local(p-vec2(.51,.45),vec2(.28,.56));
  vec2 left=p-vec2(.456,.296), right=p-vec2(.548,.275);
  p.y+=blink*(left.y*local(left,vec2(.036,.025))+right.y*local(right,vec2(.037,.025)))*1.9;
  vec2 lips=p-vec2(.517,.439);
  p.y-=mouth*.012*local(lips-vec2(0.,.014),vec2(.052,.032));
  gl_FragColor=texture2D(portrait,p);
}`;
export function Piku({
  state = "Idle",
  audio,
  compact = false,
}: {
  state?: string;
  audio?: MediaStream | null;
  compact?: boolean;
}) {
  const waveform = useRef<HTMLCanvasElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null),
    volume = useRef(0);
  useEffect(() => {
    volume.current = 0;
    if (!audio || !audio.getAudioTracks().length) return;
    const ctx = new AudioContext(),
      analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    const source = ctx.createMediaStreamSource(audio);
    source.connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    const display = waveform.current?.getContext("2d");
    const ink =
      getComputedStyle(document.documentElement)
        .getPropertyValue("--rail-ink")
        .trim() || "#fff";
    const timer = setInterval(() => {
      analyser.getByteTimeDomainData(samples);
      const rms = Math.sqrt(
        samples.reduce((sum, x) => sum + ((x - 128) / 128) ** 2, 0) /
          samples.length,
      );
      if (display && !document.hidden) {
        const { width, height } = display.canvas;
        display.clearRect(0, 0, width, height);
        display.strokeStyle = ink;
        display.lineWidth = 2;
        display.beginPath();
        samples.forEach((v, i) => {
          const x = (i * width) / (samples.length - 1),
            y = height / 2 + ((v - 128) * height) / 78;
          i ? display.lineTo(x, y) : display.moveTo(x, y);
        });
        display.stroke();
      }
      volume.current = Math.min(1, Math.max(0, rms - 0.008) * 9);
    }, 40);
    return () => {
      clearInterval(timer);
      source.disconnect();
      void ctx.close();
      volume.current = 0;
    };
  }, [audio]);
  useEffect(() => {
    const surface = canvas.current!;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const gl = surface.getContext("webgl", { alpha: true, antialias: false });
    if (!gl) return;
    const program = gl.createProgram()!;
    const shaders = [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER].map((type, i) => {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, [vertex, fragment][i]);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      return shader;
    });
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);
    const buffer = gl.createBuffer(),
      tex = gl.createTexture();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    );
    const pos = gl.getAttribLocation(program, "position");
    gl.enableVertexAttribArray(pos);
    gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);
    const uniforms = ["blink", "mouth", "breath"].map((k) =>
      gl.getUniformLocation(program, k),
    );
    const image = new Image();
    let visible = false,
      loaded = false,
      timer: ReturnType<typeof setInterval> | undefined;
    function render() {
      const t = performance.now() / 1000;
      gl!.uniform1f(
        uniforms[0],
        Math.max(0, 1 - Math.abs((t % 4.7) - 0.16) / 0.13),
      );
      gl!.uniform1f(uniforms[1], volume.current);
      gl!.uniform1f(uniforms[2], Math.sin(t * 1.4));
      gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
    }
    function schedule() {
      clearInterval(timer);
      if (visible && loaded && !document.hidden) {
        render();
        timer = setInterval(render, 66);
      }
    }
    const observer = new IntersectionObserver(([item]) => {
      visible = item.isIntersecting;
      schedule();
    });
    observer.observe(surface);
    document.addEventListener("visibilitychange", schedule);
    image.onload = () => {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      for (const wrap of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
        gl.texParameteri(gl.TEXTURE_2D, wrap, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        image,
      );
      loaded = true;
      schedule();
    };
    image.src = "/studio/piku.webp";
    return () => {
      clearInterval(timer);
      image.onload = null;
      observer.disconnect();
      document.removeEventListener("visibilitychange", schedule);
      gl.deleteTexture(tex);
      gl.deleteBuffer(buffer);
      shaders.forEach((s) => gl.deleteShader(s));
      gl.deleteProgram(program);
    };
  }, []);
  return (
    <figure className={compact ? "piku-frame compact" : "piku-frame"}>
      <img
        src="/studio/piku.webp"
        alt="Piku wearing a sage blazer in her office"
      />
      <canvas ref={canvas} width={800} height={450} aria-hidden="true" />
      {!compact && (
        <figcaption>
          Piku · AI interviewer · {state}
          {audio && (
            <canvas
              className="voice-trace"
              ref={waveform}
              width={96}
              height={24}
              aria-hidden="true"
            />
          )}
        </figcaption>
      )}
    </figure>
  );
}
