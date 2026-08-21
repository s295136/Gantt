class GanttApp {
    constructor() {
        const storedGasUrl = localStorage.getItem('gantt_gas_url');
        const defaultGasUrl = 'https://script.google.com/macros/s/AKfycbwVJJvvAnX6768WFY9-QY6vbDeGQnJM2rFFZEEdGr8zVJvpZFM3LBqSBWYNIVPnwp2O/exec';
        
        this.spreadsheetId = localStorage.getItem('gantt_gsheet_id') || '1v6AA-vdRwrecNBIqP5koWKHukYVYREbwuhzN0-F3Y98';
        this.gasWebappUrl = (storedGasUrl && storedGasUrl.startsWith('http')) ? storedGasUrl : defaultGasUrl;

        localStorage.removeItem('gantt_tasks_data');

        this.projStartDateStr = '';
        this.projEndDateStr = '';
        this.userCustomDates = false;

        this.tasks = [];
        this.viewScale = 'day';
        this.cellWidth = 36;
        this.rowHeight = 40;
        this.searchTerm = '';
        this.startDate = new Date();
        this.totalDays = 30;

        this.initDOM();
        this.calculateProjectScope();
        this.bindEvents();
        this.render();

        if (this.gasWebappUrl) {
            this.fetchFromGoogleSheet(true);
        }
    }

    // 嚴格標準化 Parent ID
    parseParentId(val) {
        if (val === null || val === undefined || val === '' || val === 0 || val === '0' || val === 'null' || val === 'undefined') {
            return null;
        }
        const num = parseInt(val, 10);
        return isNaN(num) ? null : num;
    }

    parseRawProgress(val) {
        if (val === null || val === undefined || val === '') return 0;
        let num = parseFloat(val);
        if (isNaN(num)) return 0;
        if (num <= 1 && num > 0) {
            num = num * 100;
        }
        return Math.min(100, Math.max(0, Math.round(num)));
    }

    initDOM() {
        this.dom = {
            leftPane: document.getElementById('left-pane'),
            rightPane: document.getElementById('right-pane'),
            taskTableBody: document.getElementById('task-table-body'),
            timelineMonthHeader: document.getElementById('timeline-month-header'),
            timelineDayHeader: document.getElementById('timeline-day-header'),
            ganttBgGrid: document.getElementById('gantt-bg-grid'),
            ganttBarsContainer: document.getElementById('gantt-bars-container'),
            ganttHeaderContainer: document.getElementById('gantt-header-container'),
            ganttBodyContainer: document.getElementById('gantt-body-container'),
            svgLayer: document.getElementById('gantt-svg-layer'),
            modal: document.getElementById('task-modal'),
            taskForm: document.getElementById('task-form'),
            divider: document.getElementById('drag-divider'),
            kpiTotal: document.getElementById('kpi-total-tasks'),
            kpiProgressBar: document.getElementById('kpi-progress-bar'),
            kpiProgressText: document.getElementById('kpi-progress-text'),
            inputProjStart: document.getElementById('input-proj-start'),
            inputProjEnd: document.getElementById('input-proj-end'),
            gsheetModal: document.getElementById('gsheet-modal'),
            inputGsheetId: document.getElementById('input-gsheet-id'),
            inputGasUrl: document.getElementById('input-gas-url'),
            authModal: document.getElementById('auth-modal'),
            inputVerifyToken: document.getElementById('input-verify-token')
        };

        if (this.dom.inputProjStart) this.dom.inputProjStart.value = this.projStartDateStr;
        if (this.dom.inputProjEnd) this.dom.inputProjEnd.value = this.projEndDateStr;
    }

    calculateProjectScope() {
        let minStart = null;
        let maxEnd = null;

        if (this.tasks && this.tasks.length > 0) {
            this.tasks.forEach(t => {
                if (t.start) {
                    const st = this.parseDate(t.start);
                    if (!isNaN(st.getTime())) {
                        if (!minStart || st < minStart) minStart = st;
                        const dur = parseInt(t.duration) || 1;
                        const end = this.addDays(st, Math.max(1, dur) - 1);
                        if (!maxEnd || end > maxEnd) maxEnd = end;
                    }
                }
            });
        }

        let pStart = minStart;
        let pEnd = maxEnd;

        if (this.userCustomDates && this.projStartDateStr && this.projEndDateStr) {
            const customStart = this.parseDate(this.projStartDateStr);
            const customEnd = this.parseDate(this.projEndDateStr);
            if (!isNaN(customStart.getTime())) pStart = customStart;
            if (!isNaN(customEnd.getTime())) pEnd = customEnd;
        }

        if (!pStart) pStart = new Date();
        if (!pEnd) pEnd = this.addDays(pStart, 30);
        if (pEnd < pStart) pEnd = this.addDays(pStart, 30);

        this.startDate = pStart;
        const diffTime = Math.abs(pEnd - pStart);
        this.totalDays = Math.max(1, Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1);

        if (this.dom.inputProjStart) this.dom.inputProjStart.value = this.formatDateISO(pStart);
        if (this.dom.inputProjEnd) this.dom.inputProjEnd.value = this.formatDateISO(pEnd);
    }

    updateKPIs() {
        if (!this.dom.kpiTotal) return;
        this.dom.kpiTotal.textContent = this.tasks.length;

        let totalProgressSum = 0;
        this.tasks.forEach(t => { totalProgressSum += (parseFloat(t.progress) || 0); });
        const avgProgress = this.tasks.length ? Math.round(totalProgressSum / this.tasks.length) : 0;
        this.dom.kpiProgressBar.style.width = `${avgProgress}%`;
        this.dom.kpiProgressText.textContent = `${avgProgress}%`;
    }

    formatDateISO(date) {
        if (!(date instanceof Date) || isNaN(date)) date = new Date();
        const y = date.getFullYear();
        const m = String(date.getMonth() + 1).padStart(2, '0');
        const d = String(date.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }

    parseDate(dateStr) {
        if (!dateStr) return new Date();
        const str = String(dateStr).replace(/\//g, '-').trim();
        const parts = str.split('-');
        if (parts.length === 3) {
            const y = parseInt(parts[0], 10);
            const m = parseInt(parts[1], 10) - 1;
            const d = parseInt(parts[2], 10);
            const parsed = new Date(y, m, d);
            if (!isNaN(parsed.getTime())) return parsed;
        }
        const d = new Date(dateStr);
        return isNaN(d.getTime()) ? new Date() : d;
    }

    addDays(date, days) {
        const result = new Date(date);
        result.setDate(result.getDate() + parseInt(days, 10));
        return result;
    }

    diffDays(d1, d2) {
        return Math.round((d1.getTime() - d2.getTime()) / (1000 * 3600 * 24));
    }

    // 結構化遞迴獲取有順序的任務樹（父任務緊接著其所屬子任務）
    getStructuredTasks() {
        const result = [];
        const taskMap = new Map();
        this.tasks.forEach(t => taskMap.set(t.id, t));

        // 搜尋過濾
        let filteredTasks = this.tasks;
        if (this.searchTerm) {
            const term = this.searchTerm.toLowerCase();
            filteredTasks = this.tasks.filter(t => 
                (t.name || '').toLowerCase().includes(term) || 
                (t.owner || '').toLowerCase().includes(term)
            );
            return filteredTasks;
        }

        // 抓出最上層父任務
        const rootTasks = this.tasks.filter(t => t.parentId === null);
        
        // 若全部都有 parentId 導致找不到 root，則退回原始列表
        if (rootTasks.length === 0 && this.tasks.length > 0) {
            return this.tasks;
        }

        const appendChildren = (parent) => {
            result.push(parent);
            if (parent.expanded !== false) {
                const children = this.tasks.filter(t => t.parentId === parent.id);
                children.forEach(child => appendChildren(child));
            }
        };

        rootTasks.forEach(root => appendChildren(root));

        // 防漏檢查：如果有些孤兒任務（未對應到正確 parentId），補在最後方
        const visitedIds = new Set(result.map(t => t.id));
        this.tasks.forEach(t => {
            if (!visitedIds.has(t.id)) {
                result.push(t);
            }
        });

        return result;
    }

    render() {
        this.calculateProjectScope();
        this.updateKPIs();
        const visibleTasks = this.getStructuredTasks();
        this.renderTable(visibleTasks);
        this.renderTimelineHeaders();
        this.renderGanttBars(visibleTasks);
        this.renderDependencies(visibleTasks);
    }

    renderTable(tasks) {
        this.dom.taskTableBody.innerHTML = '';
        tasks.forEach(t => {
            const isParent = t.parentId === null;
            const hasChildren = this.tasks.some(c => c.parentId === t.id);
            const endDateStr = this.formatDateISO(this.addDays(this.parseDate(t.start), (t.duration || 1) - 1));
            const progressVal = Math.round(parseFloat(t.progress) || 0);

            const row = document.createElement('div');
            row.className = `flex text-xs h-[40px] items-center hover:bg-slate-50 transition-colors border-b border-slate-200/70 ${isParent ? 'bg-slate-100/80 font-bold text-slate-900' : 'text-slate-700'}`;
            row.dataset.id = t.id;

            row.innerHTML = `
                <div class="w-10 text-center shrink-0 border-r border-slate-200 text-slate-500 font-mono text-[11px]">${t.id}</div>
                <div class="flex-1 min-w-[140px] px-2 border-r border-slate-200 flex items-center space-x-1 overflow-hidden ${!isParent ? 'pl-6' : ''}">
                    ${hasChildren ? `
                        <button class="btn-toggle-expand w-4 h-4 text-slate-500 hover:text-slate-800 shrink-0" data-id="${t.id}">
                            <i class="fa-solid fa-chevron-${t.expanded !== false ? 'down' : 'right'}"></i>
                        </button>
                    ` : '<span class="w-4 shrink-0"></span>'}
                    <span class="truncate cursor-pointer hover:text-brand-600 font-medium btn-locate-task" data-id="${t.id}">${t.name}</span>
                </div>
                <div class="w-20 px-1 border-r border-slate-200 text-center truncate text-slate-600">${t.owner || '-'}</div>
                <div class="w-24 px-1 border-r border-slate-200 text-center">
                    <input type="date" value="${t.start}" data-field="start" data-id="${t.id}" class="tbl-input w-full text-center bg-transparent focus:bg-white border-0 focus:ring-1 focus:ring-brand-500 rounded text-xs px-0 py-0.5">
                </div>
                <div class="w-16 px-1 border-r border-slate-200 text-center">
                    <input type="number" min="0" value="${t.duration}" data-field="duration" data-id="${t.id}" class="tbl-input w-full text-center bg-transparent focus:bg-white border-0 focus:ring-1 focus:ring-brand-500 rounded text-xs px-0 py-0.5 font-mono">
                </div>
                <div class="w-24 px-1 border-r border-slate-200 text-center text-slate-500 text-[11px] font-mono">${endDateStr}</div>
                <div class="w-16 px-1 border-r border-slate-200 text-center flex items-center justify-center">
                   <input type="number" min="0" max="100" value="${progressVal}" data-field="progress" data-id="${t.id}" class="tbl-input w-9 text-right bg-transparent focus:bg-white border-0 focus:ring-1 focus:ring-brand-500 rounded text-xs px-0 py-0.5 font-mono font-semibold text-slate-700">
                   <span class="text-xs text-slate-400 font-semibold ml-0.5">%</span>
                </div>
                <div class="w-14 px-1 text-center flex items-center justify-center space-x-1">
                    <button class="btn-edit-modal text-slate-400 hover:text-brand-600 p-1" data-id="${t.id}" title="編輯細節">
                        <i class="fa-solid fa-pen"></i>
                    </button>
                </div>
            `;
            this.dom.taskTableBody.appendChild(row);
        });
        this.bindInlineTableEvents();
    }

    bindInlineTableEvents() {
        this.dom.taskTableBody.querySelectorAll('.tbl-input').forEach(input => {
            input.onchange = (e) => {
                const id = parseInt(e.target.dataset.id, 10);
                const field = e.target.dataset.field;
                let val = e.target.value;
                if (field === 'duration' || field === 'progress') {
                    val = this.parseRawProgress(val);
                }
                this.updateTaskField(id, field, val);
            };
        });

        this.dom.taskTableBody.querySelectorAll('.btn-edit-modal').forEach(btn => {
            btn.onclick = () => this.openEditModal(parseInt(btn.dataset.id, 10));
        });

        this.dom.taskTableBody.querySelectorAll('.btn-locate-task').forEach(span => {
            span.onclick = () => {
                const id = parseInt(span.dataset.id, 10);
                const task = this.tasks.find(t => t.id === id);
                if (task && task.start) {
                    const st = this.parseDate(task.start);
                    const diffDays = this.diffDays(st, this.startDate);
                    if (diffDays >= 0) {
                        this.dom.ganttBodyContainer.scrollLeft = Math.max(0, (diffDays - 1) * this.cellWidth);
                        this.showToast(`已定位至任務：${task.name}`);
                    }
                }
            };
        });
    }

    renderTimelineHeaders() {
        this.dom.timelineMonthHeader.innerHTML = '';
        this.dom.timelineDayHeader.innerHTML = '';

        const totalWidth = this.totalDays * this.cellWidth;
        this.dom.timelineMonthHeader.style.width = `${totalWidth}px`;
        this.dom.timelineDayHeader.style.width = `${totalWidth}px`;
        this.dom.ganttBgGrid.style.width = `${totalWidth}px`;

        const todayStr = this.formatDateISO(new Date());
        let currentMonth = '';
        let currentMonthWidth = 0;
        let currentMonthDiv = null;

        for (let i = 0; i < this.totalDays; i++) {
            const d = this.addDays(this.startDate, i);
            const monthStr = `${d.getFullYear()}年${d.getMonth() + 1}月`;
            const dayNum = d.getDate();
            const isWeekend = d.getDay() === 0 || d.getDay() === 6;
            const isToday = this.formatDateISO(d) === todayStr;

            if (monthStr !== currentMonth) {
                currentMonth = monthStr;
                currentMonthDiv = document.createElement('div');
                currentMonthDiv.className = 'border-r border-slate-300 px-2 flex items-center font-bold text-slate-700 truncate';
                currentMonthDiv.textContent = monthStr;
                this.dom.timelineMonthHeader.appendChild(currentMonthDiv);
                currentMonthWidth = 0;
            }
            currentMonthWidth += this.cellWidth;
            currentMonthDiv.style.width = `${currentMonthWidth}px`;

            const dayCell = document.createElement('div');
            dayCell.style.width = `${this.cellWidth}px`;
            dayCell.className = `shrink-0 text-center border-r border-slate-200 flex items-center justify-center font-semibold text-[10px] ${
                isToday ? 'bg-amber-200 text-amber-900 font-bold' : isWeekend ? 'bg-slate-200/80 text-slate-500' : 'text-slate-600'
            }`;
            dayCell.textContent = dayNum;
            this.dom.timelineDayHeader.appendChild(dayCell);
        }

        this.dom.ganttBgGrid.innerHTML = '';
        for (let i = 0; i < this.totalDays; i++) {
            const d = this.addDays(this.startDate, i);
            const isWeekend = d.getDay() === 0 || d.getDay() === 6;
            const isToday = this.formatDateISO(d) === todayStr;
            const gridCol = document.createElement('div');
            gridCol.style.left = `${i * this.cellWidth}px`;
            gridCol.style.width = `${this.cellWidth}px`;
            gridCol.className = `absolute top-0 bottom-0 border-r border-slate-200/60 ${isToday ? 'gantt-today' : isWeekend ? 'gantt-weekend' : ''}`;
            this.dom.ganttBgGrid.appendChild(gridCol);
        }
    }

    renderGanttBars(tasks) {
        this.dom.ganttBarsContainer.innerHTML = '';
        const totalHeight = Math.max(tasks.length * this.rowHeight, 400);
        this.dom.ganttBarsContainer.style.height = `${totalHeight}px`;
        this.dom.ganttBgGrid.style.height = `${totalHeight}px`;
        this.dom.svgLayer.style.height = `${totalHeight}px`;

        tasks.forEach(t => {
            const row = document.createElement('div');
            row.className = 'relative flex items-center h-[40px] border-b border-slate-200/60';
            row.style.width = `${this.totalDays * this.cellWidth}px`;

            const st = this.parseDate(t.start);
            const offsetDays = this.diffDays(st, this.startDate);
            const leftPx = offsetDays * this.cellWidth;
            const widthPx = Math.max(12, (t.duration || 0) * this.cellWidth);
            const progressVal = Math.round(parseFloat(t.progress) || 0);

            if (t.isMilestone || t.duration === 0) {
                const diamond = document.createElement('div');
                diamond.className = 'absolute transform rotate-45 bg-amber-500 border-2 border-amber-600 w-4 h-4 shadow cursor-pointer transition-transform hover:scale-125 z-20';
                diamond.style.left = `${leftPx + (this.cellWidth / 2) - 8}px`;
                diamond.title = `${t.name} (里程碑: ${t.start})`;
                diamond.onclick = () => this.openEditModal(t.id);
                row.appendChild(diamond);
            } else {
                const bar = document.createElement('div');
                const isParent = t.parentId === null;
                let colorClass = 'gantt-bar-normal';
                if (isParent) colorClass = 'gantt-bar-parent';
                else if (t.color === 'red' || t.color === 'rose') colorClass = 'gantt-bar-red';
                else if (t.color === 'emerald') colorClass = 'gantt-bar-emerald';
                else if (t.color === 'purple') colorClass = 'gantt-bar-purple';
                else if (t.color === 'amber') colorClass = 'gantt-bar-amber';

                bar.className = `absolute h-6 rounded-md shadow-sm ${colorClass} text-white text-[10px] flex items-center overflow-hidden cursor-pointer group transition-shadow hover:shadow-md z-10`;
                bar.style.left = `${leftPx}px`;
                bar.style.width = `${widthPx}px`;
                bar.dataset.id = t.id;

                const progressFill = document.createElement('div');
                progressFill.className = 'h-full bg-black/25 transition-all duration-300';
                progressFill.style.width = `${progressVal}%`;
                bar.appendChild(progressFill);

                const label = document.createElement('span');
                label.className = 'absolute left-2 font-medium truncate pointer-events-none drop-shadow-sm pr-2';
                label.textContent = `${t.name} (${progressVal}%)`;
                bar.appendChild(label);

                bar.onclick = () => this.openEditModal(t.id);
                row.appendChild(bar);
            }
            this.dom.ganttBarsContainer.appendChild(row);
        });
    }

    renderDependencies(tasks) {
        this.dom.svgLayer.innerHTML = '<defs><marker id="arrow" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#64748b" /></marker></defs>';
        tasks.forEach((t, targetIdx) => {
            if (!t.predecessor) return;
            const predIds = String(t.predecessor).split(',').map(s => parseInt(s.trim(), 10));
            predIds.forEach(predId => {
                const predTask = tasks.find(p => p.id === predId);
                if (!predTask) return;
                const predIdx = tasks.findIndex(p => p.id === predId);
                if (predIdx === -1) return;

                const pStart = this.parseDate(predTask.start);
                const pOffset = this.diffDays(pStart, this.startDate);
                const x1 = (pOffset + (predTask.duration || 1)) * this.cellWidth;
                const y1 = (predIdx * this.rowHeight) + (this.rowHeight / 2);

                const tStart = this.parseDate(t.start);
                const tOffset = this.diffDays(tStart, this.startDate);
                const x2 = tOffset * this.cellWidth;
                const y2 = (targetIdx * this.rowHeight) + (this.rowHeight / 2);

                const midX = x1 + 10;
                const pathD = `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2} ${y2}`;

                const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                path.setAttribute('d', pathD);
                path.setAttribute('stroke', '#64748b');
                path.setAttribute('stroke-width', '1.5');
                path.setAttribute('fill', 'none');
                path.setAttribute('marker-end', 'url(#arrow)');
                path.setAttribute('stroke-dasharray', '3,3');

                this.dom.svgLayer.appendChild(path);
            });
        });
    }

    fetchFromGoogleSheet(isInitial = false) {
        const gasUrl = this.dom.inputGasUrl ? this.dom.inputGasUrl.value.trim() : this.gasWebappUrl;
        if (gasUrl) {
            const callbackName = 'ganttGasCallback_' + Date.now();
            const oldScript = document.getElementById('gas-jsonp-script');
            if (oldScript) oldScript.remove();

            window[callbackName] = (resData) => {
                delete window[callbackName];
                const scriptElem = document.getElementById('gas-jsonp-script');
                if (scriptElem) scriptElem.remove();

                if (Array.isArray(resData) && resData.length > 0) {
                    // 自動修復重複 ID 與型別轉正
                    const usedIds = new Set();
                    let fallbackId = 1;

                    this.tasks = resData.map((t, idx) => {
                        let validId = parseInt(t.id, 10);
                        if (isNaN(validId) || usedIds.has(validId)) {
                            while (usedIds.has(fallbackId)) fallbackId++;
                            validId = fallbackId;
                        }
                        usedIds.add(validId);

                        return {
                            ...t,
                            id: validId,
                            parentId: this.parseParentId(t.parentId),
                            start: this.formatDateISO(this.parseDate(t.start)),
                            duration: parseInt(t.duration, 10) || 0,
                            progress: this.parseRawProgress(t.progress),
                            expanded: t.expanded !== false
                        };
                    });

                    this.userCustomDates = false;
                    this.projStartDateStr = '';
                    this.projEndDateStr = '';
                    this.saveState();
                    this.render();
                    this.showToast(`成功載入 ${resData.length} 筆專案任務！`);
                } else if (!isInitial) {
                    this.showToast("試算表目前無任務資料", "info");
                }
            };

            const script = document.createElement('script');
            script.id = 'gas-jsonp-script';
            script.src = `${gasUrl}?callback=${callbackName}`;
            document.body.appendChild(script);
        }
    }

    async pushToGoogleSheet(token) {
        const gasUrl = this.dom.inputGasUrl.value.trim() || this.gasWebappUrl;
        
        if (this.dom.authModal) this.dom.authModal.classList.add('hidden');
        if (this.dom.gsheetModal) this.dom.gsheetModal.classList.add('hidden');

        const loadingModal = document.getElementById('sync-loading-modal');
        const progressBar = document.getElementById('sync-progress-bar');
        const progressPercent = document.getElementById('sync-progress-percent');
        const statusText = document.getElementById('sync-status-text');

        let progress = 15;
        if (loadingModal) {
            loadingModal.style.display = 'flex';
            if (progressBar) progressBar.style.width = '15%';
            if (progressPercent) progressPercent.textContent = '15%';
            if (statusText) statusText.textContent = '正在封裝資料並進行金鑰驗證...';
        }

        const progressInterval = setInterval(() => {
            if (progress < 85) {
                progress += Math.floor(Math.random() * 8) + 4;
                if (progress > 85) progress = 85;
                if (progressBar) progressBar.style.width = `${progress}%`;
                if (progressPercent) progressPercent.textContent = `${progress}%`;
            }
        }, 120);

        try {
            const payload = {
                token: token,
                tasks: this.tasks
            };

            await fetch(gasUrl, {
                method: 'POST',
                mode: 'no-cors',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            clearInterval(progressInterval);
            if (progressBar) progressBar.style.width = '100%';
            if (progressPercent) progressPercent.textContent = '100%';
            if (statusText) statusText.textContent = '寫入完成！資料已同步。';

            setTimeout(() => {
                if (loadingModal) loadingModal.style.display = 'none';
                this.showToast("已成功將甘特圖任務寫入同步至 Google Sheet！");
            }, 600);

        } catch (err) {
            clearInterval(progressInterval);
            if (loadingModal) loadingModal.style.display = 'none';
            this.showToast("寫入失敗：" + err.message, "error");
        }
    }

    saveState() {
        localStorage.setItem('gantt_tasks_data', JSON.stringify(this.tasks));
    }

    bindEvents() {
        this.dom.taskTableBody.addEventListener('scroll', () => {
            this.dom.ganttBodyContainer.scrollTop = this.dom.taskTableBody.scrollTop;
        });
        this.dom.ganttBodyContainer.addEventListener('scroll', () => {
            this.dom.taskTableBody.scrollTop = this.dom.ganttBodyContainer.scrollTop;
            this.dom.ganttHeaderContainer.scrollLeft = this.dom.ganttBodyContainer.scrollLeft;
        });

        if (this.dom.inputProjStart) {
            this.dom.inputProjStart.onchange = (e) => {
                if (e.target.value) {
                    this.projStartDateStr = e.target.value;
                    this.userCustomDates = true;
                    this.render();
                }
            };
        }

        if (this.dom.inputProjEnd) {
            this.dom.inputProjEnd.onchange = (e) => {
                if (e.target.value) {
                    this.projEndDateStr = e.target.value;
                    this.userCustomDates = true;
                    this.render();
                }
            };
        }

        const btnAutofit = document.getElementById('btn-autofit-dates');
        if (btnAutofit) {
            btnAutofit.onclick = () => {
                this.userCustomDates = false;
                this.projStartDateStr = '';
                this.projEndDateStr = '';
                this.render();
                this.showToast("已自動抓取任務起止日！");
            };
        }

        this.dom.taskTableBody.addEventListener('click', (e) => {
            const btn = e.target.closest('.btn-toggle-expand');
            if (btn) {
                const id = parseInt(btn.dataset.id, 10);
                const task = this.tasks.find(t => t.id === id);
                if (task) {
                    task.expanded = !task.expanded;
                    this.saveState();
                    this.render();
                }
            }
        });

        document.getElementById('btn-add-task').onclick = () => this.openCreateModal(false);
        document.getElementById('btn-add-milestone').onclick = () => this.openCreateModal(true);
        
        document.getElementById('btn-expand-all').onclick = () => {
            this.tasks.forEach(t => t.expanded = true);
            this.saveState();
            this.render();
        };
        
        document.getElementById('btn-collapse-all').onclick = () => {
            this.tasks.forEach(t => t.expanded = false);
            this.saveState();
            this.render();
        };

        document.getElementById('btn-today').onclick = () => {
            const today = new Date();
            const diffDays = this.diffDays(today, this.startDate);
            this.dom.ganttBodyContainer.scrollLeft = Math.max(0, (diffDays - 3) * this.cellWidth);
        };

        document.getElementById('input-search').oninput = (e) => {
            this.searchTerm = e.target.value;
            this.render();
        };

        document.querySelectorAll('.view-scale-btn').forEach(btn => {
            btn.onclick = (e) => {
                document.querySelectorAll('.view-scale-btn').forEach(b => b.classList.remove('active', 'bg-brand-600', 'text-white'));
                e.target.classList.add('active', 'bg-brand-600', 'text-white');
                this.viewScale = e.target.dataset.scale;
                this.cellWidth = this.viewScale === 'day' ? 36 : this.viewScale === 'week' ? 24 : 14;
                this.render();
            };
        });

        document.getElementById('btn-export-json').onclick = () => {
            const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(this.tasks, null, 2));
            const downloadAnchor = document.createElement('a');
            downloadAnchor.setAttribute("href", dataStr);
            downloadAnchor.setAttribute("download", `gantt_project_${this.formatDateISO(new Date())}.json`);
            document.body.appendChild(downloadAnchor);
            downloadAnchor.click();
            downloadAnchor.remove();
            this.showToast("已成功匯出 JSON 專案資料！");
        };

        document.getElementById('file-import').onchange = (e) => {
            const file = e.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = (evt) => {
                try {
                    const imported = JSON.parse(evt.target.result);
                    if (Array.isArray(imported)) {
                        this.tasks = imported.map(t => ({
                            ...t,
                            id: parseInt(t.id, 10),
                            parentId: this.parseParentId(t.parentId),
                            progress: this.parseRawProgress(t.progress)
                        }));
                        this.saveState();
                        this.render();
                        this.showToast("專案 JSON 匯入成功！");
                    }
                } catch (err) {
                    this.showToast("匯入失敗：格式不正確", "error");
                }
            };
            reader.readAsText(file);
        };

        document.getElementById('btn-reset-demo').onclick = () => {
            this.tasks = [];
            this.saveState();
            this.render();
            this.showToast("已清空列表");
        };

        document.getElementById('btn-print').onclick = () => window.print();

        document.getElementById('btn-gsheet-sync').onclick = () => {
            this.dom.inputGsheetId.value = this.spreadsheetId;
            this.dom.inputGasUrl.value = this.gasWebappUrl;
            this.dom.gsheetModal.classList.remove('hidden');
        };

        document.getElementById('gsheet-modal-close').onclick = () => {
            this.dom.gsheetModal.classList.add('hidden');
        };

        document.getElementById('btn-fetch-gsheet').onclick = () => {
            this.spreadsheetId = this.dom.inputGsheetId.value.trim();
            this.gasWebappUrl = this.dom.inputGasUrl.value.trim();
            localStorage.setItem('gantt_gsheet_id', this.spreadsheetId);
            localStorage.setItem('gantt_gas_url', this.gasWebappUrl);
            this.fetchFromGoogleSheet();
        };

        document.getElementById('btn-trigger-token-prompt').onclick = () => {
            this.dom.inputVerifyToken.value = '';
            this.dom.authModal.classList.remove('hidden');
        };

        document.getElementById('auth-modal-close').onclick = () => {
            this.dom.authModal.classList.add('hidden');
        };
        document.getElementById('btn-auth-cancel').onclick = () => {
            this.dom.authModal.classList.add('hidden');
        };

        document.getElementById('btn-auth-confirm').onclick = () => {
            const token = this.dom.inputVerifyToken.value.trim();
            if (!token) {
                this.showToast("請輸入授權密鑰！", "error");
                return;
            }
            this.pushToGoogleSheet(token);
        };

        document.getElementById('modal-close').onclick = () => this.closeModal();
        document.getElementById('modal-cancel-btn').onclick = () => this.closeModal();
        this.dom.taskForm.onsubmit = (e) => {
            e.preventDefault();
            this.saveModalForm();
        };

        document.getElementById('modal-delete-btn').onclick = () => {
            const id = parseInt(document.getElementById('modal-task-id').value, 10);
            if (id) {
                this.deleteTask(id);
                this.closeModal();
            }
        };

        let isDraggingDivider = false;
        this.dom.divider.onmousedown = () => { isDraggingDivider = true; };
        document.onmousemove = (e) => {
            if (!isDraggingDivider) return;
            const containerRect = document.getElementById('gantt-workspace').getBoundingClientRect();
            const newLeftWidth = e.clientX - containerRect.left;
            if (newLeftWidth > 250 && newLeftWidth < 700) {
                this.dom.leftPane.style.width = `${newLeftWidth}px`;
            }
        };
        document.onmouseup = () => { isDraggingDivider = false; };
    }

    updateTaskField(id, field, value) {
        const task = this.tasks.find(t => t.id === id);
        if (task) {
            task[field] = value;
            this.saveState();
            this.render();
            this.showToast(`已更新 Task #${id}`);
        }
    }

    openCreateModal(isMilestone = false) {
        document.getElementById('modal-title').innerHTML = isMilestone ? '<i class="fa-solid fa-gem text-amber-400"></i> 新增里程碑' : '<i class="fa-solid fa-plus text-brand-400"></i> 新增任務';
        document.getElementById('modal-task-id').value = '';
        document.getElementById('modal-task-name').value = '';
        document.getElementById('modal-task-owner').value = '';
        document.getElementById('modal-task-start').value = this.dom.inputProjStart ? this.dom.inputProjStart.value : this.formatDateISO(new Date());
        document.getElementById('modal-task-duration').value = isMilestone ? 0 : 5;
        document.getElementById('modal-task-progress').value = 0;
        document.getElementById('modal-task-predecessor').value = '';
        document.getElementById('modal-task-remark').value = '';
        document.getElementById('modal-task-is-milestone').checked = isMilestone;
        document.getElementById('modal-delete-btn').classList.add('hidden');

        this.populateParentSelect();
        this.dom.modal.classList.remove('hidden');
    }

    openEditModal(id) {
        const task = this.tasks.find(t => t.id === id);
        if (!task) return;

        document.getElementById('modal-title').innerHTML = '<i class="fa-solid fa-pen-to-square text-brand-400"></i> 編輯任務細節';
        document.getElementById('modal-task-id').value = task.id;
        document.getElementById('modal-task-name').value = task.name;
        document.getElementById('modal-task-owner').value = task.owner || '';
        document.getElementById('modal-task-start').value = task.start;
        document.getElementById('modal-task-duration').value = task.duration;
        document.getElementById('modal-task-progress').value = task.progress;
        document.getElementById('modal-task-predecessor').value = task.predecessor || '';
        document.getElementById('modal-task-color').value = task.color || 'blue';
        document.getElementById('modal-task-remark').value = task.remark || '';
        document.getElementById('modal-task-is-milestone').checked = !!task.isMilestone;
        document.getElementById('modal-delete-btn').classList.remove('hidden');

        this.populateParentSelect(task.parentId, task.id);
        this.dom.modal.classList.remove('hidden');
    }

    populateParentSelect(currentParentId = null, currentTaskId = null) {
        const select = document.getElementById('modal-task-parent');
        select.innerHTML = '<option value="">無 (最上層父任務)</option>';
        this.tasks.filter(t => t.parentId === null && t.id !== currentTaskId).forEach(p => {
            const opt = document.createElement('option');
            opt.value = p.id;
            opt.textContent = p.name;
            if (p.id === currentParentId) opt.selected = true;
            select.appendChild(opt);
        });
    }

    saveModalForm() {
        const idVal = document.getElementById('modal-task-id').value;
        const parentVal = document.getElementById('modal-task-parent').value;

        const taskData = {
            name: document.getElementById('modal-task-name').value,
            owner: document.getElementById('modal-task-owner').value,
            start: document.getElementById('modal-task-start').value,
            duration: parseInt(document.getElementById('modal-task-duration').value, 10) || 0,
            progress: this.parseRawProgress(document.getElementById('modal-task-progress').value),
            predecessor: document.getElementById('modal-task-predecessor').value,
            color: document.getElementById('modal-task-color').value,
            remark: document.getElementById('modal-task-remark').value,
            isMilestone: document.getElementById('modal-task-is-milestone').checked,
            parentId: this.parseParentId(parentVal),
            expanded: true
        };

        if (idVal) {
            const id = parseInt(idVal, 10);
            const idx = this.tasks.findIndex(t => t.id === id);
            if (idx !== -1) {
                this.tasks[idx] = { ...this.tasks[idx], ...taskData };
                this.showToast(`已更新任務: ${taskData.name}`);
            }
        } else {
            const newId = this.tasks.length ? Math.max(...this.tasks.map(t => t.id)) + 1 : 1;
            this.tasks.push({ id: newId, ...taskData });
            this.showToast(`已新增任務: ${taskData.name}`);
        }

        this.saveState();
        this.render();
        this.closeModal();
    }

    deleteTask(id) {
        this.tasks = this.tasks.filter(t => t.id !== id && t.parentId !== id);
        this.saveState();
        this.render();
        this.showToast(`已刪除任務 #${id}`);
    }

    closeModal() {
        this.dom.modal.classList.add('hidden');
    }

    showToast(message, type = 'success') {
        const container = document.getElementById('toast-container');
        const toast = document.createElement('div');
        toast.className = `px-4 py-2.5 rounded-lg shadow-xl text-xs font-semibold text-white flex items-center gap-2 transform transition-all duration-300 translate-y-2 opacity-0 pointer-events-auto ${
            type === 'error' ? 'bg-rose-600' : 'bg-slate-800 border border-slate-700'
        }`;
        toast.innerHTML = `<i class="fa-solid ${type === 'error' ? 'fa-circle-exclamation text-rose-300' : 'fa-circle-check text-emerald-400'}"></i> ${message}`;
        container.appendChild(toast);

        setTimeout(() => toast.classList.remove('translate-y-2', 'opacity-0'), 10);
        setTimeout(() => {
            toast.classList.add('opacity-0', 'translate-y-2');
            setTimeout(() => toast.remove(), 300);
        }, 3000);
    }
}

let app;
window.onload = () => { 
    app = new GanttApp(); 
};