/* ==========================================================================
   李俊颖 · 个人作品展 —— 交互脚本
   目录
     00 环境探测与工具
     01 顶栏 / 滚动进度 / 回到顶部
     02 移动端菜单
     03 滚动高亮与导航指示器
     04 入场动效
     05 首屏：逐字流光 + 打字机
     06 粒子背景（Canvas）
     07 卡片聚光 + 3D 倾斜 + 光标光晕
     08 作品索引：搜索 + 场景筛选
     09 复制微信号
     10 作品图片加载失败兜底 / 图标字体兜底
   所有动效都遵循系统的「减少动态效果」设置。
   ========================================================================== */
(function () {
    'use strict';

    var doc = document;
    var root = doc.documentElement;

    /* ---------- 00 环境探测与工具 ---------- */
    var motionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    var fineQuery = window.matchMedia ? window.matchMedia('(hover: hover) and (pointer: fine)') : null;
    var reducedMotion = !!motionQuery && motionQuery.matches;
    var finePointer = !!fineQuery && fineQuery.matches;

    // 把高频事件（scroll / resize / pointermove）压到每帧一次
    function rafThrottle(fn) {
        var ticking = false;
        return function () {
            if (ticking) return;
            ticking = true;
            window.requestAnimationFrame(function () {
                ticking = false;
                fn();
            });
        };
    }
    function toArray(list) { return [].slice.call(list || []); }
    function isDesktop() { return window.innerWidth >= 1024; }

    /* ---------- 01 顶栏 / 滚动进度 / 回到顶部 ---------- */
    var header = doc.querySelector('[data-header]');
    var progressBar = doc.querySelector('[data-scroll-bar]');
    var toTop = doc.querySelector('[data-to-top]');
    var toTopBar = doc.querySelector('[data-to-top-bar]');
    var RING_LENGTH = 119.38; // 2πr，r = 19

    function updateScrollUI() {
        var y = window.pageYOffset || root.scrollTop || 0;
        var max = Math.max(1, root.scrollHeight - window.innerHeight);
        var progress = Math.min(1, Math.max(0, y / max));

        if (header) header.setAttribute('data-scrolled', y > 4 ? 'true' : 'false');
        if (progressBar) progressBar.style.transform = 'scaleX(' + progress.toFixed(4) + ')';
        if (toTop) toTop.classList.toggle('is-visible', y > window.innerHeight * 0.6);
        if (toTopBar) toTopBar.style.strokeDashoffset = (RING_LENGTH * (1 - progress)).toFixed(2);
    }
    var onScroll = rafThrottle(updateScrollUI);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    updateScrollUI();

    if (toTop) {
        toTop.addEventListener('click', function () {
            window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
        });
    }

    /* ---------- 02 移动端菜单 ---------- */
    var nav = doc.querySelector('[data-nav]');
    var navToggle = doc.querySelector('[data-menu-toggle]');
    var navLabel = navToggle && navToggle.querySelector('[data-menu-label]');

    // 菜单项依次入场
    toArray(doc.querySelectorAll('.nav-list > li')).forEach(function (item, index) {
        item.style.setProperty('--i', index);
    });

    function menuIsOpen() {
        return !!nav && nav.getAttribute('data-open') === 'true';
    }
    function moveFocusTo(hash) {
        var target = hash && hash.charAt(0) === '#' ? doc.getElementById(hash.slice(1)) : null;
        if (target && target.focus) {
            try { target.focus({ preventScroll: true }); } catch (error) { target.focus(); }
        }
    }
    function setMenu(open, focusToggle) {
        if (!nav || !navToggle) return;
        if (open) nav.setAttribute('data-open', 'true');
        else nav.removeAttribute('data-open');
        navToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (navLabel) navLabel.textContent = open ? '关闭' : '菜单';
        if (header) {
            if (open) header.setAttribute('data-menu-open', 'true');
            else header.removeAttribute('data-menu-open');
        }
        root.classList.toggle('menu-open', open);
        if (focusToggle) navToggle.focus();
    }
    if (nav && navToggle) {
        navToggle.addEventListener('click', function () {
            setMenu(!menuIsOpen());
        });
        nav.addEventListener('click', function (event) {
            var link = event.target.closest('a[href^="#"]');
            if (!link) return;
            // 先把焦点交给目标分区，再收起菜单：否则正持有焦点的链接被隐藏时，
            // 浏览器会自行把焦点挪到页首并打断锚点滚动
            moveFocusTo(link.getAttribute('href'));
            setMenu(false);
        });
        doc.addEventListener('keydown', function (event) {
            if (event.key === 'Escape' && menuIsOpen()) setMenu(false, true);
        });
        // 焦点移出菜单即收起，避免屏幕上留着一个“看不见”的展开面板
        doc.addEventListener('focusin', function (event) {
            if (menuIsOpen() && !nav.contains(event.target) && event.target !== navToggle) setMenu(false);
        });
        var desktopQuery = window.matchMedia ? window.matchMedia('(min-width: 1024px)') : null;
        if (desktopQuery && desktopQuery.addEventListener) {
            desktopQuery.addEventListener('change', function (event) {
                if (event.matches) setMenu(false);
            });
        }
    }

    /* ---------- 03 滚动高亮与导航指示器 ---------- */
    var navLinks = toArray(doc.querySelectorAll('.nav-list a[href^="#"]'));
    var spyTargets = navLinks.map(function (link) {
        return doc.getElementById((link.getAttribute('href') || '').slice(1));
    });
    var spyReady = navLinks.length > 0 && spyTargets.every(Boolean);
    var indicator = doc.querySelector('.nav-indicator');
    var currentId = null;
    var spyTicking = false;

    // 指示器跟随当前分区对应的导航项（桌面端）
    function moveIndicator(link) {
        if (!indicator) return;
        if (!link || !isDesktop()) {
            indicator.style.opacity = '0';
            return;
        }
        var box = link.querySelector('span') || link;
        // 链接自身是 position:relative，所以 span 的 offsetLeft 相对链接，需再加上链接相对导航的偏移
        var left = link.offsetLeft + (box === link ? 0 : box.offsetLeft);
        indicator.style.width = (box.offsetWidth + 28) + 'px';
        indicator.style.transform = 'translate3d(' + (left - 14) + 'px, 0, 0)';
        indicator.style.opacity = '1';
    }

    function updateSpy() {
        spyTicking = false;
        updateScrollUI();

        var headerHeight = header ? header.offsetHeight : 0;
        var marker = window.pageYOffset + headerHeight + Math.min(window.innerHeight * 0.3, 240);
        var id = null;
        for (var i = 0; i < spyTargets.length; i++) {
            var top = spyTargets[i].getBoundingClientRect().top + window.pageYOffset;
            if (top <= marker) id = spyTargets[i].id;
        }
        // 滚到页面底部仍够不到标记线时，直接认定最后一个分区
        var atBottom = window.innerHeight + window.pageYOffset >= root.scrollHeight - 4;
        if (atBottom) id = spyTargets[spyTargets.length - 1].id;
        if (id === currentId) return;

        currentId = id;
        var activeLink = null;
        navLinks.forEach(function (link) {
            if (link.getAttribute('href') === '#' + id) {
                link.setAttribute('aria-current', 'true');
                activeLink = link;
            } else {
                link.removeAttribute('aria-current');
            }
        });
        moveIndicator(activeLink);
    }
    function requestSpyUpdate() {
        if (spyTicking) return;
        spyTicking = true;
        window.requestAnimationFrame(updateSpy);
    }
    if (spyReady) {
        window.addEventListener('scroll', requestSpyUpdate, { passive: true });
        window.addEventListener('resize', function () {
            // 断点切换后重新量一次指示器位置
            currentId = null;
            requestSpyUpdate();
        });
        updateSpy();
    }

    /* ---------- 04 入场动效 ---------- */
    // 组内元素依次延迟；同一容器下的多个 [data-reveal] 也依次延迟
    toArray(doc.querySelectorAll('[data-reveal-group]')).forEach(function (group) {
        toArray(group.children).forEach(function (child, index) {
            child.style.setProperty('--d', index);
        });
    });
    toArray(doc.querySelectorAll('[data-reveal]')).forEach(function (el) {
        if (el.style.getPropertyValue('--d')) return;
        var siblings = toArray(el.parentNode.children).filter(function (node) {
            return node.hasAttribute && node.hasAttribute('data-reveal');
        });
        var index = siblings.indexOf(el);
        if (index > 0) el.style.setProperty('--d', index);
    });

    var revealTargets = toArray(doc.querySelectorAll('[data-reveal], [data-reveal-group]'));
    if ('IntersectionObserver' in window) {
        // 是否真的动起来由 CSS 的 prefers-reduced-motion 决定，这里只负责加类
        var revealObserver = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
                if (!entry.isIntersecting) return;
                entry.target.classList.add('is-in');
                revealObserver.unobserve(entry.target);
            });
        }, { rootMargin: '0px 0px -8% 0px', threshold: 0.05 });
        revealTargets.forEach(function (el) { revealObserver.observe(el); });
    } else {
        revealTargets.forEach(function (el) { el.classList.add('is-in'); });
    }

    /* ---------- 05 首屏：逐字流光 + 打字机 ---------- */
    var nameEl = doc.querySelector('[data-split]');
    if (nameEl) {
        var nameText = nameEl.textContent;
        nameEl.textContent = '';
        nameEl.setAttribute('aria-label', nameText);
        Array.from(nameText).forEach(function (ch, index) {
            var span = doc.createElement('span');
            span.className = 'hero__char';
            span.style.setProperty('--i', index);
            span.setAttribute('aria-hidden', 'true');
            span.textContent = ch;
            nameEl.appendChild(span);
        });
        nameEl.classList.add('is-split');
    }

    (function initTypewriter() {
        var typeEl = doc.querySelector('[data-type]');
        if (!typeEl || reducedMotion) return;

        var phrases = ['Multi-Agent 系统', '大模型应用工程化落地', '门店运营自动化', 'Text-to-SQL · RAG', '一个人 + AI = 无限可能'];
        var phraseIndex = 0;
        var charIndex = phrases[0].length;
        var deleting = true;
        var timer = null;

        function tick() {
            var current = phrases[phraseIndex];
            charIndex += deleting ? -1 : 1;
            typeEl.textContent = current.slice(0, charIndex);

            var delay = deleting ? 42 : 88;
            if (!deleting && charIndex >= current.length) {
                deleting = true;
                delay = 2000;
            } else if (deleting && charIndex <= 0) {
                deleting = false;
                phraseIndex = (phraseIndex + 1) % phrases.length;
                delay = 320;
            }
            timer = window.setTimeout(tick, delay);
        }

        timer = window.setTimeout(tick, 2600);
        // 标签页切到后台时停表，回来再继续，避免回来后一串乱跳
        doc.addEventListener('visibilitychange', function () {
            if (doc.hidden) {
                window.clearTimeout(timer);
            } else {
                window.clearTimeout(timer);
                timer = window.setTimeout(tick, 600);
            }
        });
    })();

    /* ---------- 06 粒子背景（Canvas） ---------- */
    (function initBackground() {
        var canvas = doc.getElementById('bg-canvas');
        if (!canvas || !canvas.getContext) return;
        var ctx = canvas.getContext('2d');
        var dpr = 1, w = 0, h = 0;
        var particles = [];
        var streaks = [];
        var rafId = 0;
        var nextStreak = 0;
        var pointer = { x: -9999, y: -9999, tx: 0.5, ty: 0.5, cx: 0.5, cy: 0.5, active: false };

        // 预渲染光点精灵：每帧只 drawImage，不使用 shadowBlur（后者在移动端很贵）
        function makeSprite(rgb) {
            var size = 64;
            var sprite = doc.createElement('canvas');
            sprite.width = size;
            sprite.height = size;
            var g = sprite.getContext('2d');
            var grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
            grad.addColorStop(0, 'rgba(' + rgb + ', 1)');
            grad.addColorStop(0.25, 'rgba(' + rgb + ', 0.55)');
            grad.addColorStop(1, 'rgba(' + rgb + ', 0)');
            g.fillStyle = grad;
            g.fillRect(0, 0, size, size);
            return sprite;
        }
        var sprites = ['168,146,255', '95,230,255', '255,194,122', '255,255,255'].map(makeSprite);

        function build() {
            var area = w * h;
            var cap = finePointer ? 150 : 64;
            var count = Math.round(Math.min(cap, Math.max(36, area / 15000)));
            particles = [];
            for (var i = 0; i < count; i++) {
                particles.push({
                    x: Math.random() * w,
                    y: Math.random() * h,
                    vx: (Math.random() - 0.5) * 0.16,
                    vy: -(0.04 + Math.random() * 0.2),
                    r: 1.2 + Math.random() * 3,
                    alpha: 0.25 + Math.random() * 0.6,
                    twinkle: Math.random() * Math.PI * 2,
                    twinkleSpeed: 0.006 + Math.random() * 0.016,
                    depth: 0.2 + Math.random() * 0.8,
                    sprite: sprites[(Math.random() * sprites.length) | 0]
                });
            }
        }

        function resize() {
            dpr = Math.min(window.devicePixelRatio || 1, 2);
            w = window.innerWidth;
            h = window.innerHeight;
            canvas.width = Math.round(w * dpr);
            canvas.height = Math.round(h * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            build();
        }

        function spawnStreak() {
            streaks.push({
                x: Math.random() * w * 0.9,
                y: Math.random() * h * 0.45,
                len: 90 + Math.random() * 150,
                speed: 7 + Math.random() * 6,
                angle: 0.38 + Math.random() * 0.22,
                life: 0,
                maxLife: 70 + Math.random() * 45
            });
        }

        function drawStreaks() {
            for (var i = streaks.length - 1; i >= 0; i--) {
                var s = streaks[i];
                s.life++;
                s.x += Math.cos(s.angle) * s.speed;
                s.y += Math.sin(s.angle) * s.speed;
                var k = s.life / s.maxLife;
                var alpha = k < 0.2 ? k / 0.2 : 1 - (k - 0.2) / 0.8;
                var tailX = s.x - Math.cos(s.angle) * s.len;
                var tailY = s.y - Math.sin(s.angle) * s.len;
                var grad = ctx.createLinearGradient(s.x, s.y, tailX, tailY);
                grad.addColorStop(0, 'rgba(200, 244, 255, ' + (0.85 * alpha).toFixed(3) + ')');
                grad.addColorStop(1, 'rgba(139, 108, 255, 0)');
                ctx.strokeStyle = grad;
                ctx.lineWidth = 1.6;
                ctx.lineCap = 'round';
                ctx.beginPath();
                ctx.moveTo(s.x, s.y);
                ctx.lineTo(tailX, tailY);
                ctx.stroke();
                if (s.life >= s.maxLife) streaks.splice(i, 1);
            }
        }

        function draw() {
            ctx.clearRect(0, 0, w, h);
            var offsetX = (pointer.cx - 0.5) * 38;
            var offsetY = (pointer.cy - 0.5) * 30;

            for (var i = 0; i < particles.length; i++) {
                var p = particles[i];
                p.x += p.vx;
                p.y += p.vy;
                if (p.y < -12) { p.y = h + 12; p.x = Math.random() * w; }
                if (p.x < -12) p.x = w + 12;
                else if (p.x > w + 12) p.x = -12;

                // 指针靠近时把粒子轻轻推开
                if (pointer.active) {
                    var dx = p.x - pointer.x;
                    var dy = p.y - pointer.y;
                    var distSq = dx * dx + dy * dy;
                    if (distSq < 19600 && distSq > 0.01) {
                        var dist = Math.sqrt(distSq);
                        var push = (1 - dist / 140) * 0.9;
                        p.x += (dx / dist) * push;
                        p.y += (dy / dist) * push;
                    }
                }

                p.twinkle += p.twinkleSpeed;
                ctx.globalAlpha = p.alpha * (0.55 + 0.45 * Math.sin(p.twinkle));
                var size = p.r * (1 + p.depth * 0.6);
                var px = p.x + offsetX * p.depth;
                var py = p.y + offsetY * p.depth;
                ctx.drawImage(p.sprite, px - size, py - size, size * 2, size * 2);
            }
            ctx.globalAlpha = 1;
            drawStreaks();
        }

        function frame(now) {
            rafId = window.requestAnimationFrame(frame);
            pointer.cx += (pointer.tx - pointer.cx) * 0.05;
            pointer.cy += (pointer.ty - pointer.cy) * 0.05;
            if (now > nextStreak) {
                spawnStreak();
                nextStreak = now + 3500 + Math.random() * 5500;
            }
            draw();
        }

        resize();

        if (finePointer) {
            window.addEventListener('pointermove', function (event) {
                pointer.x = event.clientX;
                pointer.y = event.clientY;
                pointer.tx = event.clientX / Math.max(1, w);
                pointer.ty = event.clientY / Math.max(1, h);
                pointer.active = true;
            }, { passive: true });
            root.addEventListener('pointerleave', function () { pointer.active = false; });
        }

        if (reducedMotion) {
            // 减少动态效果：只画一帧静态星尘
            draw();
            window.addEventListener('resize', rafThrottle(function () { resize(); draw(); }));
            return;
        }

        nextStreak = window.performance.now() + 2600;
        rafId = window.requestAnimationFrame(frame);

        var onResize = rafThrottle(resize);
        window.addEventListener('resize', onResize);
        // 标签页隐藏时停掉循环，省电
        doc.addEventListener('visibilitychange', function () {
            if (doc.hidden) {
                if (rafId) { window.cancelAnimationFrame(rafId); rafId = 0; }
            } else if (!rafId) {
                rafId = window.requestAnimationFrame(frame);
            }
        });
    })();

    /* ---------- 07 卡片聚光 + 3D 倾斜 + 光标光晕 ---------- */
    if (finePointer) {
        // 聚光：把指针在卡片内的坐标写进 --mx / --my，卡片用径向渐变渲染
        doc.addEventListener('pointermove', function (event) {
            var el = event.target && event.target.closest ? event.target.closest('.spot') : null;
            if (!el) return;
            var rect = el.getBoundingClientRect();
            el.style.setProperty('--mx', (event.clientX - rect.left).toFixed(1) + 'px');
            el.style.setProperty('--my', (event.clientY - rect.top).toFixed(1) + 'px');
        }, { passive: true });

        // 3D 倾斜：只在指针设备且允许动态时启用
        if (!reducedMotion) {
            toArray(doc.querySelectorAll('[data-tilt]')).forEach(function (el) {
                var raf = 0;
                var rotateX = 0;
                var rotateY = 0;

                function apply() {
                    raf = 0;
                    el.style.transform = 'perspective(1100px) rotateX(' + rotateX.toFixed(2) + 'deg) rotateY(' + rotateY.toFixed(2) + 'deg) translate3d(0, 0, 0)';
                }
                el.addEventListener('pointermove', function (event) {
                    var rect = el.getBoundingClientRect();
                    var px = (event.clientX - rect.left) / rect.width - 0.5;
                    var py = (event.clientY - rect.top) / rect.height - 0.5;
                    rotateX = -py * 9;
                    rotateY = px * 11;
                    if (!raf) raf = window.requestAnimationFrame(apply);
                });
                el.addEventListener('pointerenter', function () { el.style.transition = ''; });
                el.addEventListener('pointerleave', function () {
                    // 归位时补一段过渡，结束后还原，避免影响其它属性
                    el.style.transition = 'transform 0.6s cubic-bezier(0.22, 0.8, 0.24, 1), box-shadow 0.5s ease, border-color 0.35s ease';
                    el.style.transform = '';
                    window.setTimeout(function () { el.style.transition = ''; }, 650);
                });
            });
        }
    }

    (function initCursorGlow() {
        var glow = doc.querySelector('.cursor-glow');
        if (!glow) return;
        if (!finePointer || reducedMotion) {
            glow.remove();
            return;
        }
        var targetX = window.innerWidth / 2;
        var targetY = window.innerHeight / 2;
        var currentX = targetX;
        var currentY = targetY;
        var raf = 0;
        var enabled = false;

        function loop() {
            currentX += (targetX - currentX) * 0.14;
            currentY += (targetY - currentY) * 0.14;
            glow.style.transform = 'translate3d(' + currentX.toFixed(1) + 'px, ' + currentY.toFixed(1) + 'px, 0)';
            if (Math.abs(targetX - currentX) > 0.4 || Math.abs(targetY - currentY) > 0.4) {
                raf = window.requestAnimationFrame(loop);
            } else {
                raf = 0;
            }
        }
        window.addEventListener('pointermove', function (event) {
            targetX = event.clientX;
            targetY = event.clientY;
            if (!enabled) {
                enabled = true;
                glow.classList.add('is-on');
            }
            if (!raf) raf = window.requestAnimationFrame(loop);
        }, { passive: true });
        root.addEventListener('pointerleave', function () {
            enabled = false;
            glow.classList.remove('is-on');
        });
    })();

    /* ---------- 08 作品索引：搜索 + 场景筛选 ---------- */
    // 状态只有一份（state），列表、计数、按钮激活态与地址栏都由它渲染。
    var searchForm = doc.querySelector('[data-works-tools]');
    var searchInput = doc.querySelector('[data-works-search]');
    if (searchForm && searchInput) {
        var rows = toArray(doc.querySelectorAll('[data-work]'));
        var chips = toArray(doc.querySelectorAll('[data-scene-btn]'));
        var clearButton = doc.querySelector('[data-search-clear]');
        var statusLine = doc.querySelector('[data-works-status]');
        var emptyBlock = doc.querySelector('[data-works-empty]');
        var emptyHint = doc.querySelector('[data-works-empty-hint]');
        var state = { q: '', scene: '' };
        var composing = false;

        function normalize(text) {
            return (text || '').toLowerCase().replace(/\s+/g, '');
        }
        function sceneOf(button) {
            return button ? (button.getAttribute('data-scene-btn') || '') : '';
        }
        function labelOf(button) {
            var label = button && button.querySelector('.chip__label');
            return label ? label.textContent : '';
        }
        function matchesScene(row, scene) {
            if (!scene) return true;
            if (scene === 'featured') return row.hasAttribute('data-featured');
            return row.getAttribute('data-scene') === scene;
        }

        // 搜索内容直接取自每行的文字（标题、说明、技术标签），不另存一份数据
        rows.forEach(function (row) {
            var source = row.querySelector('[data-work-text]') || row;
            row._haystack = normalize(source.textContent);
        });
        chips.forEach(function (button) {
            var key = sceneOf(button);
            var count = key === '' ? rows.length : rows.filter(function (row) { return matchesScene(row, key); }).length;
            var countEl = button.querySelector('[data-count]');
            if (countEl) countEl.textContent = count;
        });

        function render() {
            var terms = state.q.trim().split(/\s+/).filter(Boolean).map(normalize);
            var shown = 0;
            rows.forEach(function (row) {
                var hit = matchesScene(row, state.scene) && terms.every(function (term) { return row._haystack.indexOf(term) !== -1; });
                if (hit && row.hidden) {
                    // 刚被筛选出来的行补一段入场动画
                    row.hidden = false;
                    var card = row.querySelector('.work-row');
                    if (card && !reducedMotion) {
                        card.classList.remove('is-enter');
                        void card.offsetWidth;
                        card.classList.add('is-enter');
                    }
                } else if (!hit) {
                    row.hidden = true;
                }
                if (hit) shown++;
            });

            chips.forEach(function (button) {
                button.setAttribute('aria-pressed', sceneOf(button) === state.scene ? 'true' : 'false');
            });
            if (searchInput.value !== state.q) searchInput.value = state.q;
            if (clearButton) clearButton.hidden = !state.q;

            var filters = [];
            var activeChip = null;
            chips.forEach(function (button) { if (sceneOf(button) === state.scene) activeChip = button; });
            if (state.scene && activeChip) filters.push('场景「' + labelOf(activeChip) + '」');
            if (terms.length) filters.push('关键词「' + state.q.trim() + '」');
            if (statusLine) {
                statusLine.textContent = shown === rows.length
                    ? '显示全部 ' + rows.length + ' 件作品'
                    : '显示 ' + shown + ' 件作品，共 ' + rows.length + ' 件' + (filters.length ? '（' + filters.join('，') + '）' : '');
            }
            if (emptyBlock) emptyBlock.hidden = shown !== 0;
            if (emptyHint) {
                emptyHint.textContent = '没有作品同时满足' + filters.join('与') + '。可以换一个关键词，或清除筛选查看全部 ' + rows.length + ' 件作品。';
            }

            // 把状态写回地址栏，便于分享与刷新后保持
            try {
                var params = new URLSearchParams();
                if (state.q.trim()) params.set('q', state.q.trim());
                if (state.scene) params.set('scene', state.scene);
                var query = params.toString();
                history.replaceState(null, '', location.pathname + (query ? '?' + query : '') + location.hash);
            } catch (error) { /* 个别嵌入环境禁止改写地址，忽略即可 */ }
        }

        function reset() {
            searchInput.focus();
            state = { q: '', scene: '' };
            render();
        }

        // 搜索框里的回车不提交表单，避免页面刷新
        searchForm.addEventListener('submit', function (event) { event.preventDefault(); });
        searchInput.addEventListener('compositionstart', function () { composing = true; });
        searchInput.addEventListener('compositionend', function () { composing = false; state.q = searchInput.value; render(); });
        searchInput.addEventListener('input', function () {
            if (composing) return;
            state.q = searchInput.value;
            render();
        });
        if (clearButton) {
            clearButton.addEventListener('click', function () {
                searchInput.focus();
                state.q = '';
                render();
            });
        }
        chips.forEach(function (button) {
            button.addEventListener('click', function () {
                state.scene = sceneOf(button);
                render();
            });
        });
        toArray(doc.querySelectorAll('[data-works-reset]')).forEach(function (button) {
            button.addEventListener('click', reset);
        });

        // 首次载入：读取地址栏里已有的筛选状态（无效值忽略）
        var initial = new URLSearchParams(location.search);
        var initialScene = initial.get('scene') || '';
        var knownScene = chips.some(function (button) { return sceneOf(button) === initialScene; });
        state.q = (initial.get('q') || '').slice(0, 100);
        state.scene = knownScene ? initialScene : '';
        render();
    }

    /* ---------- 09 复制微信号 ---------- */
    // 只有剪贴板确实写入成功才提示“已复制”；失败时给出可手动完成的办法
    toArray(doc.querySelectorAll('[data-copy]')).forEach(function (button) {
        var text = button.getAttribute('data-copy') || '';
        var label = button.querySelector('[data-copy-label]');
        var statusRegion = doc.querySelector('[data-copy-status]');
        var resetTimer = null;

        function setStatus(kind, message) {
            button.setAttribute('data-state', kind);
            if (kind === 'busy') button.setAttribute('data-busy', '');
            else button.removeAttribute('data-busy');
            button.disabled = kind === 'busy';
            if (label) label.textContent = kind === 'busy' ? '复制中…' : kind === 'success' ? '已复制' : kind === 'error' ? '复制失败' : '复制微信号';
            if (statusRegion) {
                statusRegion.setAttribute('data-state', kind);
                statusRegion.textContent = message || '';
            }
            if (resetTimer) window.clearTimeout(resetTimer);
            if (kind === 'success') resetTimer = window.setTimeout(function () { setStatus('idle'); }, 2400);
        }
        function fallbackCopy() {
            try {
                var helper = doc.createElement('textarea');
                helper.value = text;
                helper.setAttribute('readonly', '');
                helper.className = 'visually-hidden';
                doc.body.appendChild(helper);
                helper.select();
                var ok = doc.execCommand('copy');
                doc.body.removeChild(helper);
                return ok;
            } catch (error) {
                return false;
            }
        }
        function finish(ok) {
            if (ok) setStatus('success', '微信号 ' + text + ' 已复制到剪贴板。');
            else setStatus('error', '复制失败，请直接选中上方微信号手动复制：' + text + '。');
        }

        button.addEventListener('click', function () {
            setStatus('busy');
            if (navigator.clipboard && window.isSecureContext) {
                navigator.clipboard.writeText(text).then(function () {
                    finish(true);
                }, function () {
                    finish(fallbackCopy());
                });
            } else {
                finish(fallbackCopy());
            }
        });
    });

    /* ---------- 10 作品图片加载失败兜底 / 图标字体兜底 ---------- */
    // 图片加载失败：原位换成一段带图框的说明文字（替代文字 + 提示），图注与署名原样保留
    toArray(doc.querySelectorAll('img.plate--photo')).forEach(function (img) {
        function showFallback() {
            if (!img.parentNode) return;
            var note = doc.createElement('p');
            note.className = 'plate plate--broken';
            note.textContent = (img.alt ? img.alt + '。' : '') + '图像暂时无法加载。';
            img.parentNode.replaceChild(note, img);
        }
        if (img.complete && img.naturalWidth === 0) showFallback();
        img.addEventListener('error', showFallback);
    });

    // Font Awesome 未能加载时隐藏图标位（所有图标都配有文字，不影响使用）。
    // 等页面 load 之后再检查，确保字体样式表已经加载完毕。
    function checkIconFont() {
        if (!doc.fonts || !doc.fonts.load) return;
        doc.fonts.load('16px "FontAwesome"').then(function (faces) {
            if (!faces.length) root.classList.add('no-fa');
        }).catch(function () {
            root.classList.add('no-fa');
        });
    }
    if (doc.readyState === 'complete') checkIconFont();
    else window.addEventListener('load', checkIconFont);
})();
