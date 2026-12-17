/* ==========================================================================
   李俊颖 · 个人主页 —— 交互脚本
   目录
     00 工具
     01 回到顶部
     02 移动端菜单
     03 当前分区高亮
     04 入场动效
     05 全部项目：搜索 + 场景筛选
     06 复制微信号
     07 项目图片加载失败兜底
   所有动效都遵循系统的「减少动态效果」设置；关闭 JS 时页面仍可完整阅读。
   ========================================================================== */
(function () {
    'use strict';

    var doc = document;
    var root = doc.documentElement;

    /* ---------- 00 工具 ---------- */
    var motionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    var reducedMotion = !!motionQuery && motionQuery.matches;

    // 把高频事件（scroll / resize）压到每帧一次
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

    /* ---------- 01 回到顶部 ---------- */
    var toTop = doc.querySelector('[data-to-top]');
    function updateScrollUI() {
        var y = window.pageYOffset || root.scrollTop || 0;
        if (toTop) toTop.classList.toggle('is-visible', y > window.innerHeight * 0.6);
    }
    window.addEventListener('scroll', rafThrottle(updateScrollUI), { passive: true });
    window.addEventListener('resize', updateScrollUI);
    updateScrollUI();

    if (toTop) {
        toTop.addEventListener('click', function () {
            window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
        });
    }

    /* ---------- 02 移动端菜单 ---------- */
    var header = doc.querySelector('[data-header]');
    var nav = doc.querySelector('[data-nav]');
    var navToggle = doc.querySelector('[data-menu-toggle]');
    var navLabel = navToggle && navToggle.querySelector('[data-menu-label]');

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
        // 焦点移出菜单即收起，避免屏幕上留着一个"看不见"的展开面板
        doc.addEventListener('focusin', function (event) {
            if (menuIsOpen() && !nav.contains(event.target) && event.target !== navToggle) setMenu(false);
        });
        var desktopQuery = window.matchMedia ? window.matchMedia('(min-width: 860px)') : null;
        if (desktopQuery && desktopQuery.addEventListener) {
            desktopQuery.addEventListener('change', function (event) {
                if (event.matches) setMenu(false);
            });
        }
    }

    /* ---------- 03 当前分区高亮 ---------- */
    var navLinks = toArray(doc.querySelectorAll('.nav__list a[href^="#"]'));
    var spyTargets = navLinks.map(function (link) {
        return doc.getElementById((link.getAttribute('href') || '').slice(1));
    });
    var currentId = null;

    function updateSpy() {
        if (!navLinks.length || !spyTargets.every(Boolean)) return;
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
        navLinks.forEach(function (link) {
            if (link.getAttribute('href') === '#' + id) link.setAttribute('aria-current', 'true');
            else link.removeAttribute('aria-current');
        });
    }
    window.addEventListener('scroll', rafThrottle(updateSpy), { passive: true });
    window.addEventListener('resize', updateSpy);
    updateSpy();

    /* ---------- 04 入场动效 ---------- */
    // 是否真的动起来由 CSS 的 prefers-reduced-motion 决定，这里只负责加类
    var revealTargets = toArray(doc.querySelectorAll('[data-reveal]'));
    if ('IntersectionObserver' in window) {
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

    /* ---------- 05 全部项目：搜索 + 场景筛选 ---------- */
    // 状态只有一份（state），列表、计数、按钮激活态与地址栏都由它渲染。
    var searchForm = doc.querySelector('[data-works-tools]');
    var searchInput = doc.querySelector('[data-works-search]');
    if (searchForm && searchInput) {
        var rows = toArray(doc.querySelectorAll('[data-work]'));
        var filters = toArray(doc.querySelectorAll('[data-scene-btn]'));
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
            var label = button && button.querySelector('.filter__label');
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
        filters.forEach(function (button) {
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
                    if (!reducedMotion) {
                        row.classList.remove('is-enter');
                        void row.offsetWidth;
                        row.classList.add('is-enter');
                    }
                } else if (!hit) {
                    row.hidden = true;
                }
                if (hit) shown++;
            });

            filters.forEach(function (button) {
                button.setAttribute('aria-pressed', sceneOf(button) === state.scene ? 'true' : 'false');
            });
            if (searchInput.value !== state.q) searchInput.value = state.q;
            if (clearButton) clearButton.hidden = !state.q;

            var conditions = [];
            var activeFilter = null;
            filters.forEach(function (button) { if (sceneOf(button) === state.scene) activeFilter = button; });
            if (state.scene && activeFilter) conditions.push('场景「' + labelOf(activeFilter) + '」');
            if (terms.length) conditions.push('关键词「' + state.q.trim() + '」');
            if (statusLine) {
                statusLine.textContent = shown === rows.length
                    ? '共 ' + rows.length + ' 个项目'
                    : '显示 ' + shown + ' 个项目，共 ' + rows.length + ' 个' + (conditions.length ? '（' + conditions.join('，') + '）' : '');
            }
            if (emptyBlock) emptyBlock.hidden = shown !== 0;
            if (emptyHint) {
                emptyHint.textContent = '没有项目同时满足' + conditions.join('与') + '。可以换一个关键词，或清除筛选查看全部 ' + rows.length + ' 个项目。';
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
        filters.forEach(function (button) {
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
        var knownScene = filters.some(function (button) { return sceneOf(button) === initialScene; });
        state.q = (initial.get('q') || '').slice(0, 100);
        state.scene = knownScene ? initialScene : '';
        render();
    }

    /* ---------- 06 复制微信号 ---------- */
    // 只有剪贴板确实写入成功才提示"已复制"；失败时给出可手动完成的办法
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

    /* ---------- 07 项目图片加载失败兜底 ---------- */
    // 把 <img class="fig__img"> 换成一段带图框的替代文字，图注保持不变
    toArray(doc.querySelectorAll('img.fig__img')).forEach(function (img) {
        function showFallback() {
            if (!img.parentNode) return;
            var note = doc.createElement('p');
            note.className = 'fig__img fig__img--broken';
            note.textContent = (img.alt ? img.alt + '。' : '') + '图像暂时无法加载。';
            img.parentNode.replaceChild(note, img);
        }
        if (img.complete && img.naturalWidth === 0) showFallback();
        img.addEventListener('error', showFallback);
    });
})();
