/* ==========================================================================
   李俊颖 · 个人主页 —— 交互脚本
   目录
     00 环境探测与工具
     01 顶栏 / 滚动进度 / 回到顶部
     02 移动端菜单
     03 滚动高亮与导航指示器
     04 入场动效
     05 首屏：逐字流光 + 轮播短语
     06 卡片柔光 + 3D 倾斜
     07 关键词跑马灯
     08 全部项目：搜索 + 场景筛选
     09 复制微信号
     10 GSAP 增强：数字滚动 + SVG 描线（GSAP 缺失时自动跳过）
     11 图标字体兜底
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

    /* ---------- 05 首屏：逐字流光 + 轮播短语 ---------- */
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

    (function initPhraseRotator() {
        var typeEl = doc.querySelector('[data-type]');
        if (!typeEl || reducedMotion) return;

        var phrases = ['Multi-Agent 系统', '大模型应用工程化', '门店运营自动化', 'Text-to-SQL · RAG', '模型部署与量化'];
        var index = 0;
        var timer = null;

        function next() {
            index = (index + 1) % phrases.length;
            typeEl.textContent = phrases[index];
            // 重新触发一次淡入上移动画
            typeEl.classList.remove('is-in');
            void typeEl.offsetWidth;
            typeEl.classList.add('is-in');
            timer = window.setTimeout(next, 2800);
        }
        timer = window.setTimeout(next, 2800);

        // 标签页切到后台时停表，回来再继续
        doc.addEventListener('visibilitychange', function () {
            if (doc.hidden) {
                window.clearTimeout(timer);
            } else {
                window.clearTimeout(timer);
                timer = window.setTimeout(next, 900);
            }
        });
    })();

    /* ---------- 06 卡片柔光 + 3D 倾斜 ---------- */
    if (finePointer) {
        // 柔光：把指针在卡片内的坐标写进 --mx / --my，卡片用径向渐变渲染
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
                    rotateX = -py * 8;
                    rotateY = px * 10;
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

    /* ---------- 07 关键词跑马灯 ---------- */
    // 复制一份标签列表拼成两段，CSS 把整条轨道平移 50% 实现无缝循环；
    // 复制的那份对读屏隐藏。没有 JS 时关键词就是一行普通的换行标签。
    (function initMarquee() {
        var marquee = doc.querySelector('[data-marquee]');
        if (!marquee || reducedMotion) return;
        var track = marquee.querySelector('.marquee__track');
        var list = track && track.querySelector('.tags');
        if (!track || !list) return;
        var clone = list.cloneNode(true);
        clone.setAttribute('aria-hidden', 'true');
        track.appendChild(clone);
        marquee.classList.add('is-ready');
    })();

    /* ---------- 08 全部项目：搜索 + 场景筛选 ---------- */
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
                    ? '显示全部 ' + rows.length + ' 个项目'
                    : '显示 ' + shown + ' 个项目，共 ' + rows.length + ' 个' + (filters.length ? '（' + filters.join('，') + '）' : '');
            }
            if (emptyBlock) emptyBlock.hidden = shown !== 0;
            if (emptyHint) {
                emptyHint.textContent = '没有项目同时满足' + filters.join('与') + '。可以换一个关键词，或清除筛选查看全部 ' + rows.length + ' 个项目。';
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

    /* ---------- 10 GSAP 增强：数字滚动 + SVG 描线 ---------- */
    // 这两项是「锦上添花」：GSAP 没加载成功或用户关闭了动态效果时，页面内容本身已经是完整可读的，
    // 这里直接跳过即可（HTML 里写的本来就是最终数值，SVG 路径本来也是完整描边）。
    (function initGsapEnhancements() {
        var gsap = window.gsap;
        var ScrollTrigger = window.ScrollTrigger;
        if (!gsap || !ScrollTrigger || reducedMotion) return;

        gsap.registerPlugin(ScrollTrigger);

        // 数字滚动：从 0 数到目标值；小数位数由 data-decimals 指定
        toArray(doc.querySelectorAll('[data-count]')).forEach(function (el) {
            var target = parseFloat(el.getAttribute('data-count'));
            if (!isFinite(target)) return;
            var decimals = parseInt(el.getAttribute('data-decimals') || '0', 10) || 0;
            var state = { value: 0 };
            gsap.to(state, {
                value: target,
                duration: 1.6,
                ease: 'power2.out',
                scrollTrigger: { trigger: el, start: 'top 90%', once: true },
                onUpdate: function () { el.textContent = state.value.toFixed(decimals); }
            });
        });

        // SVG 描线：把路径按自身长度设为虚线，再把偏移从满长度推到 0
        // .art__edge-loop 自带流动虚线动画，不能覆盖它的 dasharray
        toArray(doc.querySelectorAll('.dir__art svg path:not(.art__edge-loop), .twin__line')).forEach(function (path) {
            if (!path.getTotalLength) return;
            var length = path.getTotalLength();
            if (!length || length < 12) return;
            path.style.strokeDasharray = length + ' ' + length;
            path.style.strokeDashoffset = length;
            gsap.to(path, {
                strokeDashoffset: 0,
                duration: 1.5,
                ease: 'power2.out',
                scrollTrigger: { trigger: path, start: 'top 88%', once: true }
            });
        });
    })();

    /* ---------- 11 图标字体兜底 ---------- */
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
