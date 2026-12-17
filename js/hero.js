/* ==========================================================================
   李俊颖 · 个人主页 —— 首屏
   目录
     00 WebGL 极光背景（手写片元着色器，不依赖 three.js）
     01 终端卡：Agent 执行步骤逐条点亮
   两部分互相独立：WebGL 不可用时只关闭画布，终端照常工作。
   ========================================================================== */
(function () {
    'use strict';

    var root = document.documentElement;
    var reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    /* ---------- 00 WebGL 极光背景 ---------- */
    (function initAurora() {
        var canvas = document.querySelector('[data-aurora]');
        if (!canvas) return;

        var gl = null;
        try {
            gl = canvas.getContext('webgl', {
                antialias: false,
                alpha: false,
                depth: false,
                stencil: false,
                powerPreference: 'low-power'
            });
        } catch (error) {
            gl = null;
        }
        // 拿不到 WebGL：隐藏画布，首屏退回 CSS 渐变
        if (!gl) { root.classList.add('no-webgl'); return; }

        var VERT = 'attribute vec2 aPos;void main(){gl_Position=vec4(aPos,0.0,1.0);}';

        // 四色带极光：两层 fbm 做域扭曲（domain warping），再用品牌色按噪声混合
        var FRAG = [
            'precision mediump float;',
            'uniform vec2 uRes;',
            'uniform float uT;',
            'uniform vec2 uM;',
            'float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}',
            'float noise(vec2 p){',
            '  vec2 i=floor(p),f=fract(p);',
            '  vec2 u=f*f*(3.0-2.0*f);',
            '  return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),u.x),mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),u.x),u.y);',
            '}',
            'float fbm(vec2 p){',
            '  float v=0.0,a=0.5;',
            '  for(int i=0;i<4;i++){v+=a*noise(p);p*=2.02;a*=0.5;}',
            '  return v;',
            '}',
            'void main(){',
            '  vec2 uv=gl_FragCoord.xy/uRes.xy;',
            '  float ar=uRes.x/uRes.y;',
            '  vec2 p=uv;p.x*=ar;',
            '  float t=uT*0.05;',
            '  p+=uM*0.10;',
            '  vec2 q=vec2(fbm(p*1.3+t),fbm(p*1.3-t+3.1));',
            '  float n=fbm(p*1.1+q*1.5+t*0.5);',
            '  vec3 sky=vec3(0.043,0.663,0.953);',
            '  vec3 vio=vec3(0.435,0.173,0.961);',
            '  vec3 pink=vec3(0.961,0.173,0.420);',
            '  vec3 sun=vec3(1.000,0.439,0.271);',
            '  vec3 col=mix(vio,sky,smoothstep(0.25,0.75,n));',
            '  col=mix(col,pink,smoothstep(0.42,0.88,fbm(p*1.7+q*2.0-t*0.35))*0.85);',
            '  col=mix(col,sun,smoothstep(0.58,1.0,fbm(p*2.2-q*1.3+t*0.25))*0.55);',
            '  float d=length((uv-0.5)*vec2(ar,1.0));',
            '  col*=0.62;',
            '  col=mix(col,vec3(0.06,0.03,0.20),smoothstep(0.35,0.95,d)*0.55);',
            '  gl_FragColor=vec4(col,1.0);',
            '}'
        ].join('\n');

        function compile(type, source) {
            var shader = gl.createShader(type);
            gl.shaderSource(shader, source);
            gl.compileShader(shader);
            if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
                gl.deleteShader(shader);
                return null;
            }
            return shader;
        }

        var vs = compile(gl.VERTEX_SHADER, VERT);
        var fs = compile(gl.FRAGMENT_SHADER, FRAG);
        if (!vs || !fs) { root.classList.add('no-webgl'); return; }

        var program = gl.createProgram();
        gl.attachShader(program, vs);
        gl.attachShader(program, fs);
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { root.classList.add('no-webgl'); return; }
        gl.useProgram(program);

        var buffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

        var aPos = gl.getAttribLocation(program, 'aPos');
        gl.enableVertexAttribArray(aPos);
        gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

        var uRes = gl.getUniformLocation(program, 'uRes');
        var uT = gl.getUniformLocation(program, 'uT');
        var uM = gl.getUniformLocation(program, 'uM');

        // 着色器是逐像素噪声，渲染分辨率压到一半（上限 1280 宽）即可，肉眼看不出差别
        var MAX_WIDTH = 1280;
        function resize() {
            var rect = canvas.getBoundingClientRect();
            if (!rect.width || !rect.height) return;
            var scale = Math.min(window.devicePixelRatio || 1, 2) * 0.5;
            var width = Math.max(2, Math.min(Math.round(rect.width * scale), MAX_WIDTH));
            var height = Math.max(2, Math.round(width * rect.height / rect.width));
            if (canvas.width === width && canvas.height === height) return;
            canvas.width = width;
            canvas.height = height;
            gl.viewport(0, 0, width, height);
        }

        var pointer = { x: 0, y: 0, tx: 0, ty: 0 };
        function onPointerMove(event) {
            pointer.tx = (event.clientX / window.innerWidth - 0.5) * 2;
            pointer.ty = (event.clientY / window.innerHeight - 0.5) * 2;
        }

        var rafId = 0;
        var startTime = performance.now();
        var heroVisible = true;
        var pageVisible = !document.hidden;

        function draw(now) {
            rafId = 0;
            // 指针缓动，避免高饱和色块跟着鼠标硬拽
            pointer.x += (pointer.tx - pointer.x) * 0.04;
            pointer.y += (pointer.ty - pointer.y) * 0.04;
            gl.uniform2f(uRes, canvas.width, canvas.height);
            gl.uniform1f(uT, (now - startTime) / 1000);
            gl.uniform2f(uM, pointer.x, -pointer.y);
            gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        }

        // 只在「首屏在视口内」且「标签页可见」时跑循环
        function requestDraw() {
            if (rafId || !heroVisible || !pageVisible) return;
            rafId = window.requestAnimationFrame(draw);
        }

        resize();
        draw(performance.now());

        // 减少动态效果：只画一帧静态极光，不跑循环
        if (reducedMotion) return;

        window.addEventListener('resize', function () {
            resize();
            requestDraw();
        }, { passive: true });
        window.addEventListener('pointermove', onPointerMove, { passive: true });

        document.addEventListener('visibilitychange', function () {
            pageVisible = !document.hidden;
            requestDraw();
        });

        if ('IntersectionObserver' in window) {
            var hero = canvas.closest('.hero') || canvas;
            var observer = new IntersectionObserver(function (entries) {
                heroVisible = entries[0].isIntersecting;
                requestDraw();
            }, { threshold: 0 });
            observer.observe(hero);
        }

        (function loop() {
            requestDraw();
            window.requestAnimationFrame(loop);
        })();
    })();

    /* ---------- 01 终端卡：Agent 执行步骤逐条点亮 ---------- */
    (function initTermSteps() {
        var steps = [].slice.call(document.querySelectorAll('[data-term-step]'));
        var done = document.querySelector('[data-term-done]');
        if (!steps.length) return;

        function lightAll() {
            steps.forEach(function (step) { step.classList.add('is-on'); });
            if (done) done.classList.add('is-on');
        }

        // 减少动态效果 / 无 JS 时：直接全部显示
        if (reducedMotion || !root.classList.contains('js')) { lightAll(); return; }

        var STEP_DELAY = 420;
        var FIRST_DELAY = 700;
        var timers = [];
        function clearTimers() {
            timers.forEach(function (id) { window.clearTimeout(id); });
            timers = [];
        }
        function play() {
            clearTimers();
            steps.forEach(function (step, index) {
                timers.push(window.setTimeout(function () {
                    step.classList.add('is-on');
                }, FIRST_DELAY + index * STEP_DELAY));
            });
            // 完成行排在最后一步之后
            if (done) {
                timers.push(window.setTimeout(function () {
                    done.classList.add('is-on');
                }, FIRST_DELAY + steps.length * STEP_DELAY));
            }
        }

        // 首屏进入视口时播放一次；滚走再回来不重播
        if ('IntersectionObserver' in window) {
            var term = document.querySelector('.term');
            if (term) {
                var observer = new IntersectionObserver(function (entries) {
                    entries.forEach(function (entry) {
                        if (!entry.isIntersecting) return;
                        play();
                        observer.disconnect();
                    });
                }, { threshold: 0.25 });
                observer.observe(term);
                return;
            }
        }
        play();
    })();
})();
